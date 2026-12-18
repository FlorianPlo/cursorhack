"""The voice agent: joins a room, runs one call with Percept-1, and always hangs up.

python -m lumpi.worker start | dev
"""

import asyncio
import contextlib
import json
import logging
import sys
import time
from collections.abc import AsyncIterator, Callable
from typing import Any, Literal

from livekit import rtc
from livekit.agents import (
    AgentServer,
    AgentSession,
    AgentStateChangedEvent,
    AutoSubscribe,
    ErrorEvent,
    JobContext,
    UserStateChangedEvent,
    cli,
    room_io,
)
from livekit.plugins import mazed
from livekit.plugins.mazed._tools import run_tool

from . import health
from .coach import KEYTERMS, Lumpi
from .config import AGENT_NAME, env, load_env, max_call_minutes, missing_keys
from .deals import Deal, from_metadata

logger = logging.getLogger("lumpi.worker")

EVENT_TOPIC = "lumpi.event"
CALLER_TIMEOUT = 30.0  # the caller joins before the agent is dispatched, or never
GOODBYE_LEAD = 30.0
GREETING_TRIES = 3
GREETING_PAUSE = 2.0  # Percept-1 may answer a noise by itself: don't talk over it
REPEAT_PAUSE = 10.0  # on a network this bad, repeating more often only makes Lumpi stutter
EVENT_GRACE = 1.0  # lets the last event arrive before the room disappears
# A stuck step must not keep the room, and with it the bill, alive.
SEND_TIMEOUT = 5.0
CLOSE_TIMEOUT = 10.0
DELETE_TIMEOUT = 10.0

Outcome = Literal["caller_left", "voice_unavailable", "time_limit"]


class Percept(mazed.realtime.RealtimeModel):
    """Percept-1, running tools the moment it asks for them.

    The plugin queues a tool call behind the speech that is playing, and the AgentSession drops
    the queue when the user talks. A "great!" while Lumpi says "let me seal that" would lose
    the deal. Lumpi's tools need nothing from the AgentSession, so they can skip the queue.

    It also reports speech that the network cut off. LiveKit drops the rest of a stream after one
    lost chunk, and Percept-1 doesn't know that nobody heard it.
    """

    on_cut_off: Callable[[], None] | None = None

    def _route(self, method: str, arg: Any) -> None:
        if method == "_on_audio":
            arg = Speech(arg, self._cut_off)
        super()._route(method, arg)

    def _cut_off(self) -> None:
        if self.on_cut_off:
            self.on_cut_off()

    async def _on_tool(self, call: dict[str, Any]) -> dict[str, Any]:
        if self._active is None:
            return await super()._on_tool(call)
        return await run_tool(list(self._active.tools.function_tools.values()), call)


class Speech:
    """A Percept-1 audio stream that ends early, instead of failing, when a chunk is lost."""

    def __init__(self, reader: rtc.ByteStreamReader, on_cut_off: Callable[[], None]) -> None:
        self.info = reader.info
        self._reader = reader
        self._on_cut_off = on_cut_off

    async def __aiter__(self) -> AsyncIterator[bytes]:
        try:
            async for chunk in self._reader:
                yield chunk
        except rtc.StreamError as error:
            logger.warning("the network cut Lumpi off: %s", error)
            self._on_cut_off()


async def entrypoint(ctx: JobContext) -> None:
    try:
        # Percept-1 listens to the caller itself, so this process needs none of their media.
        await ctx.connect(auto_subscribe=AutoSubscribe.SUBSCRIBE_NONE)
        try:
            caller = await asyncio.wait_for(ctx.wait_for_participant(), CALLER_TIMEOUT)
        except TimeoutError:
            logger.info("the caller never joined")
            return
        if is_expired(ctx.job.metadata):
            logger.info("refused a call with an expired token")
            return
        outcome = await run_call(ctx, caller)
        logger.info("call ended: %s", outcome)
    finally:
        await hang_up(ctx)


async def hang_up(ctx: JobContext) -> None:
    """Deleting the room also removes Percept-1 and the caller, so nothing keeps billing."""
    try:
        await asyncio.wait_for(ctx.delete_room(ctx.job.room.name), DELETE_TIMEOUT)
    except TimeoutError:
        logger.warning("deleting the room timed out")
    finally:
        ctx.shutdown("call ended")


async def run_call(ctx: JobContext, caller: rtc.RemoteParticipant) -> Outcome:
    loop = asyncio.get_running_loop()
    deadline = loop.time() + max_call_minutes() * 60
    ended: asyncio.Future[Outcome] = loop.create_future()

    def end(outcome: Outcome) -> None:
        if not ended.done():
            ended.set_result(outcome)

    def on_participant_left(participant: rtc.RemoteParticipant) -> None:
        if participant.identity == caller.identity:
            end("caller_left")

    async def send_event(event: dict[str, Any]) -> None:
        async with asyncio.timeout(SEND_TIMEOUT):
            await ctx.room.local_participant.send_text(
                json.dumps(event), topic=EVENT_TOPIC, destination_identities=[caller.identity]
            )

    ctx.room.on("participant_disconnected", on_participant_left)
    ctx.room.on("disconnected", lambda *_: end("caller_left"))
    if caller.identity not in ctx.room.remote_participants:  # left before we were listening
        return "caller_left"

    percept = Percept(
        voice=env("MAZED_VOICE", "sophie"),
        keyterms=KEYTERMS,
        participant_identity=caller.identity,
        room=ctx.room,
    )
    session = AgentSession(llm=percept)
    repeat_after = 0.0

    def say_again() -> None:
        nonlocal repeat_after
        if ended.done() or not ctx.room.isconnected() or loop.time() < repeat_after:
            return
        repeat_after = loop.time() + REPEAT_PAUSE
        with contextlib.suppress(RuntimeError):  # the session is closing
            session.generate_reply(
                instructions="The connection cut off your last sentence. Say only that one again."
            )

    percept.on_cut_off = say_again

    @session.on("error")
    def on_error(event: ErrorEvent) -> None:
        if not event.error.recoverable:
            end("voice_unavailable")

    greeting: asyncio.Task[None] | None = None
    try:
        agent = Lumpi(health.load(), past_deals(ctx.job.metadata), send_event)
        await session.start(
            agent,
            room=ctx.room,
            room_options=room_io.RoomOptions(
                participant_identity=caller.identity, audio_input=False, text_input=False
            ),
            # Keeps health talk out of LiveKit's recordings, whatever the project setting is.
            record=False,
            session_host=False,
        )
        greeting = asyncio.create_task(greet(session, agent))
        greeting.add_done_callback(
            lambda t: t.cancelled() or (t.exception() and end("voice_unavailable"))
        )
        outcome = await wait_until(ended, deadline - GOODBYE_LEAD)
        if outcome is None:
            outcome = await say_goodbye(session, agent, ended, deadline)
    except Exception:
        logger.exception("the call failed")
        outcome = "voice_unavailable"
    finally:
        if greeting:
            greeting.cancel()

    if outcome != "caller_left":
        event = (
            {"type": "ended", "reason": "time_limit"}
            if outcome == "time_limit"
            else {"type": "error", "code": "voice_unavailable"}
        )
        try:
            await send_event(event)
            await asyncio.sleep(EVENT_GRACE)
        except Exception:
            logger.warning("could not tell the caller how the call ended", exc_info=True)
    try:
        await asyncio.wait_for(session.aclose(), CLOSE_TIMEOUT)
    except TimeoutError:
        logger.warning("closing the session timed out")
    return outcome


async def greet(session: AgentSession, agent: Lumpi) -> None:
    """Says the first words, again if need be. Raises when Lumpi can't be made to speak.

    Any sound from the user, even a cough, cancels a greeting that is still being prepared.
    """
    spoke, quiet = asyncio.Event(), asyncio.Event()
    quiet.set()

    @session.on("agent_state_changed")
    def on_agent_state(event: AgentStateChangedEvent) -> None:
        if event.new_state == "speaking":
            spoke.set()

    @session.on("user_state_changed")
    def on_user_state(event: UserStateChangedEvent) -> None:
        if event.new_state == "speaking":
            quiet.clear()
        else:
            quiet.set()

    for _ in range(GREETING_TRIES):
        opening = session.generate_reply(instructions=agent.opening())
        await opening.wait_for_playout()
        # The plugin reports only its own errors. A network failure on the way to Mazed
        # shows up nowhere but here, as a first reply that never starts.
        if error := opening.exception():
            raise error
        await quiet.wait()
        with contextlib.suppress(TimeoutError):
            await asyncio.wait_for(spoke.wait(), GREETING_PAUSE)
            return
    raise mazed.PerceptError("Percept-1 never spoke")


async def wait_until(ended: asyncio.Future[Outcome], when: float) -> Outcome | None:
    timeout = max(0.0, when - asyncio.get_running_loop().time())
    await asyncio.wait([ended], timeout=timeout)
    return ended.result() if ended.done() else None


async def say_goodbye(
    session: AgentSession, agent: Lumpi, ended: asyncio.Future[Outcome], deadline: float
) -> Outcome:
    goodbye = session.generate_reply(instructions=agent.goodbye())
    spoken = asyncio.ensure_future(goodbye.wait_for_playout())
    timeout = max(0.0, deadline - asyncio.get_running_loop().time())
    await asyncio.wait([ended, spoken], timeout=timeout, return_when=asyncio.FIRST_COMPLETED)
    spoken.cancel()
    if goodbye.interrupted:  # the caller had something to add: they get the rest of the time
        await wait_until(ended, deadline)
    return ended.result() if ended.done() else "time_limit"


def is_expired(metadata: str) -> bool:
    """LiveKit hands callers fresh tokens, so an old one could start call after call."""
    try:
        return json.loads(metadata)["expires_at"] < time.time()
    except (KeyError, TypeError, ValueError):
        return False  # dispatched by hand, for example from LiveKit's Agent Console


def past_deals(metadata: str) -> list[Deal]:
    try:
        return from_metadata(metadata)
    except (AttributeError, ValueError):
        logger.warning("ignoring invalid job metadata")
        return []


def main() -> None:
    load_env()
    if missing := missing_keys():
        sys.exit(f"The voice agent needs {', '.join(missing)}. See .env.example.")
    max_call_minutes()  # a bad value should stop the start, not the first call
    server = AgentServer(
        # LiveKit's load check lets this many calls start at the same moment.
        num_idle_processes=2,
        # Together these fit in the 60 s grace period of compose.yaml, so a redeploy
        # still deletes the rooms of running calls.
        drain_timeout=15,
        shutdown_process_timeout=30,
    )
    server.rtc_session(entrypoint, agent_name=AGENT_NAME)
    cli.run_app(server)


if __name__ == "__main__":
    main()

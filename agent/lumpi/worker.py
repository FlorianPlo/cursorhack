"""The voice agent: joins a room, runs one call with Percept-1, and always hangs up.

python -m lumpi.worker start | dev
"""

import asyncio
import contextlib
import json
import logging
import re
import sys
import time
from collections.abc import AsyncIterator, Callable
from typing import Any, Literal

from google.protobuf.duration_pb2 import Duration
from livekit import api, rtc
from livekit.agents import (
    AgentServer,
    AgentSession,
    AgentStateChangedEvent,
    AutoSubscribe,
    ConversationItemAddedEvent,
    ErrorEvent,
    JobContext,
    UserStateChangedEvent,
    cli,
    room_io,
)
from livekit.plugins import mazed
from livekit.plugins.mazed._tools import run_tool

from . import health, store
from .coach import KEYTERMS, CallInfo, Lumpi, Memory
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

# Percept-1 stops for any voice, also a "mhm". Its speech arrives faster than it plays, so the rest
# of the sentence is here already and goes on unless the user says more than that.
YIELD_AFTER = 2.5  # seconds without a word that is more than a nod; texts lag by up to 1.6 s
NODS = frozenset(
    [
        "ah",
        "aha",
        "alright",
        "exactly",
        "good",
        "hm",
        "hmm",
        "huh",
        "mhm",
        "mm",
        "mmm",
        "mm-hmm",
        "oh",
        "ok",
        "okay",
        "right",
        "sure",
        "uh",
        "uh-huh",
        "uhm",
        "um",
        "yeah",
        "yep",
        "yes",
        "yup",
    ]
)
PHONE = "caller-phone"
RING_SECONDS = 30
LAST_WORDS = 8.0  # for the goodbye after Lumpi decided to hang up
SILENCE = 1.2

Outcome = Literal["caller_left", "voice_unavailable", "time_limit", "finished", "no_answer"]


class Percept(mazed.realtime.RealtimeModel):
    """Percept-1, running tools the moment it asks for them.

    The plugin queues a tool call behind the speech that is playing, and the AgentSession drops
    the queue when the user talks. A "great!" while Lumpi says "let me seal that" would lose
    the deal. Lumpi's tools need nothing from the AgentSession, so they can skip the queue.

    It also reports speech that the network cut off. LiveKit drops the rest of a stream after one
    lost chunk, and Percept-1 doesn't know that nobody heard it.

    And it decides what counts as an interruption. By default the AgentSession falls silent on
    every sound the model hears. Here only Percept-1 may end its turn, and not for a mere nod.
    """

    on_cut_off: Callable[[], None] | None = None

    def __init__(self, **options: Any) -> None:
        super().__init__(**options)
        self._yielding: tuple[int, asyncio.TimerHandle] | None = None

    def _route(self, method: str, arg: Any) -> None:
        if method == "_on_audio":
            arg = Speech(arg, self._cut_off)
        elif method == "_on_event" and arg.get("type") == "user_speech_started":
            return  # only a sound so far: "_on_clear" says when Percept-1 wants to stop
        elif method == "_on_clear":
            if self._yielding is None:
                timer = asyncio.get_running_loop().call_later(YIELD_AFTER, self._give_way)
                self._yielding = (arg, timer)
            return
        elif method == "_on_event" and arg.get("type") == "user_transcript" and self._yielding:
            if not is_nod(arg.get("text", "")):
                self._give_way()
            elif arg.get("final"):
                self._keep_talking()
        super()._route(method, arg)

    def _give_way(self) -> None:
        if self._yielding is None:
            return
        segment = self._yielding[0]
        self._keep_talking()
        super()._route("_on_clear", segment)  # this interrupts the AgentSession, too

    def _keep_talking(self) -> None:
        if self._yielding:
            self._yielding[1].cancel()
            self._yielding = None

    def _cut_off(self) -> None:
        if self.on_cut_off:
            self.on_cut_off()

    async def _on_tool(self, call: dict[str, Any]) -> dict[str, Any]:
        if self._active is None:
            return await super()._on_tool(call)
        return await run_tool(list(self._active.tools.function_tools.values()), call)


def is_nod(text: str) -> bool:
    words = [word.strip(".,!?…") for word in text.lower().split()]
    return len(words) <= 3 and all(word in NODS or not word for word in words)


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
    info = call_info(ctx.job.metadata)
    outcome: Outcome | None = None
    try:
        # Percept-1 listens to the caller itself, so this process needs none of their media.
        await ctx.connect(auto_subscribe=AutoSubscribe.SUBSCRIBE_NONE)
        if is_expired(ctx.job.metadata):
            logger.info("refused a call with an expired token")
            return
        if info.channel == "phone":
            identity = PHONE
        else:
            try:
                caller = await asyncio.wait_for(ctx.wait_for_participant(), CALLER_TIMEOUT)
            except TimeoutError:
                logger.info("the caller never joined")
                return
            identity = caller.identity
        outcome = await run_call(ctx, info, identity)
        logger.info("call ended: %s", outcome)
    finally:
        if info.channel == "phone" and outcome is None:
            remember(store.finish_call, info.call_id, "failed")
        await hang_up(ctx)


async def hang_up(ctx: JobContext) -> None:
    """Deleting the room also removes Percept-1 and the caller, so nothing keeps billing."""
    try:
        await asyncio.wait_for(ctx.delete_room(ctx.job.room.name), DELETE_TIMEOUT)
    except TimeoutError:
        logger.warning("deleting the room timed out")
    finally:
        ctx.shutdown("call ended")


async def dial(ctx: JobContext) -> bool:
    """Rings the owner, the only number this server knows. False when nobody picks up."""
    try:
        await ctx.api.sip.create_sip_participant(
            api.CreateSIPParticipantRequest(
                trunk=api.SIPOutboundConfig(
                    hostname=env("SIP_ADDRESS", ""),
                    auth_username=env("SIP_USERNAME", ""),
                    auth_password=env("SIP_PASSWORD", ""),
                ),
                sip_number=env("SIP_FROM", ""),
                sip_call_to=env("LUMPI_PHONE_NUMBER", ""),
                room_name=ctx.room.name,
                participant_identity=PHONE,
                participant_name="Phone",
                hide_phone_number=True,
                krisp_enabled=True,  # takes out noise, which Percept-1 could mistake for speech
                ringing_timeout=Duration(seconds=RING_SECONDS),
                max_call_duration=Duration(seconds=int(max_call_minutes() * 60) + 30),
                wait_until_answered=True,
            ),
            timeout=RING_SECONDS + 15,
        )
    except (api.ServerError, TimeoutError) as error:
        reason = getattr(error, "message", "") or "nobody picked up"
        # The reason can contain phone numbers, which have no place in a log.
        logger.warning("the phone call did not connect: %s", re.sub(r"\d{5,}", "…", reason))
        return False
    return True


async def run_call(ctx: JobContext, info: CallInfo, identity: str) -> Outcome:
    loop = asyncio.get_running_loop()
    deadline = loop.time() + max_call_minutes() * 60
    ended: asyncio.Future[Outcome] = loop.create_future()
    on_phone = info.channel == "phone"

    def end(outcome: Outcome) -> None:
        if not ended.done():
            ended.set_result(outcome)

    def on_participant_left(participant: rtc.RemoteParticipant) -> None:
        if participant.identity == identity:
            end("caller_left")

    async def send_event(event: dict[str, Any]) -> None:
        if on_phone:  # there is no dashboard at the other end
            return
        async with asyncio.timeout(SEND_TIMEOUT):
            await ctx.room.local_participant.send_text(
                json.dumps(event), topic=EVENT_TOPIC, destination_identities=[identity]
            )

    ctx.room.on("participant_disconnected", on_participant_left)
    ctx.room.on("disconnected", lambda *_: end("caller_left"))
    if not on_phone and identity not in ctx.room.remote_participants:
        return "caller_left"  # they were gone before we were listening

    percept = Percept(
        voice=env("MAZED_VOICE", "sophie"),
        keyterms=KEYTERMS,
        participant_identity=identity,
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

    transcript: list[dict[str, str]] = []

    @session.on("conversation_item_added")
    def on_item(event: ConversationItemAddedEvent) -> None:
        text = getattr(event.item, "text_content", None)
        if text and event.item.role in ("user", "assistant"):
            transcript.append({"who": event.item.role, "text": text})

    if info.person and not on_phone:  # a phone call is on record since it was placed
        remember(store.start_call, info.person, info.channel, info.reason, info.call_id)

    tasks: list[asyncio.Task[None]] = []
    agent: Lumpi | None = None
    try:
        agent = Lumpi(
            health.load(),
            known_deals(ctx.job.metadata, info),
            send_event,
            info=info,
            memory=load_memory(info),
        )
        if on_phone and not await dial(ctx):
            end("no_answer")
            return "no_answer"
        await session.start(
            agent,
            room=ctx.room,
            room_options=room_io.RoomOptions(
                participant_identity=identity, audio_input=False, text_input=False
            ),
            # Keeps health talk out of LiveKit's recordings, whatever the project setting is.
            record=False,
            session_host=False,
        )
        tasks = [
            asyncio.create_task(greet(session, agent)),
            asyncio.create_task(finish(session, agent, lambda: end("finished"))),
        ]
        tasks[0].add_done_callback(
            lambda t: t.cancelled() or (t.exception() and end("voice_unavailable"))
        )
        outcome = await wait_until(ended, deadline - GOODBYE_LEAD)
        if outcome is None:
            outcome = await say_goodbye(session, agent, ended, deadline)
    except Exception:
        logger.exception("the call failed")
        outcome = "voice_unavailable"
    finally:
        for task in tasks:
            task.cancel()
        if info.person and info.call_id:
            talked = ended.done() and ended.result() not in ("no_answer", "voice_unavailable")
            result = (
                "no_answer"
                if ended.done() and ended.result() == "no_answer"
                else "done"
                if talked or transcript
                else "failed"
            )
            summary = agent and (agent.summary or agent.outcome_in_words())
            remember(store.finish_call, info.call_id, result, summary, transcript)

    if outcome != "caller_left":
        event = (
            {"type": "error", "code": "voice_unavailable"}
            if outcome == "voice_unavailable"
            else {"type": "ended", "reason": outcome}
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


async def finish(session: AgentSession, agent: Lumpi, hang_up: Callable[[], None]) -> None:
    """Hangs up after Lumpi asked to, once its last words are out."""
    await agent.finished.wait()
    loop = asyncio.get_running_loop()
    latest, quiet_since = loop.time() + LAST_WORDS, loop.time()
    while loop.time() < latest and loop.time() - quiet_since < SILENCE:
        await asyncio.sleep(0.1)
        if session.agent_state in ("speaking", "thinking"):
            quiet_since = loop.time()
    hang_up()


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


def call_info(metadata: str) -> CallInfo:
    """Our own api wrote this; a call dispatched by hand has none of it."""
    try:
        data = json.loads(metadata or "{}")
        return CallInfo(
            call_id=data.get("call_id") or "",
            person=data.get("person"),
            channel="phone" if data.get("channel") == "phone" else "web",
            reason=data.get("reason") or "user",
            plan_id=data.get("plan_id"),
        )
    except (AttributeError, ValueError):
        return CallInfo()


def known_deals(metadata: str, info: CallInfo) -> list[Deal]:
    """What the browser sent and what earlier calls stored, the newest per metric and day."""
    try:
        sent = from_metadata(metadata)
    except (AttributeError, ValueError):
        logger.warning("ignoring invalid job metadata")
        sent = []
    stored = (remember(store.deals, info.person) or []) if info.person else []
    newest = {(d.metric, d.day): d for d in sorted([*stored, *sent], key=lambda d: d.created_at)}
    return list(newest.values())


def load_memory(info: CallInfo) -> Memory:
    if not info.person:
        return Memory()
    return Memory(
        open_plans=remember(store.open_plans, info.person) or [],
        calls=remember(store.recent_calls, info.person) or [],
    )


def remember(action: Callable[..., Any], *args: Any) -> Any:
    """Memory is a bonus: when the database fails the call goes on without it."""
    try:
        return action(*args)
    except Exception:
        logger.exception("the memory is not working")
        return None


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

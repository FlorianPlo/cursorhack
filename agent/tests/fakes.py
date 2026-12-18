"""A LiveKit room without a server, and a Percept-1 that speaks the plugin's protocol in it.

Everything in between is the real thing: lumpi, AgentSession, RoomIO and the Mazed plugin.
"""

import asyncio
import json
from types import SimpleNamespace

from livekit import rtc
from livekit.plugins.mazed._connection import PerceptConnection

CALLER = "caller-1"


class Stream:
    """Reader of one incoming text or byte stream."""

    def __init__(self, chunks, attributes=None, error=None):
        self.chunks, self.error = chunks, error
        self.info = SimpleNamespace(attributes=attributes or {})

    async def read_all(self):
        return "".join(self.chunks)

    async def __aiter__(self):
        for chunk in self.chunks:
            yield chunk
        if self.error:
            raise self.error


class Writer:
    """Records an outgoing text stream."""

    def __init__(self, sender, attributes):
        self.sender, self.attributes = sender, dict(attributes)
        self.chunks, self.closing = [], None

    async def write(self, text):
        self.chunks.append(text)

    async def aclose(self, *, attributes=None):
        self.closing = attributes or {}


class LocalParticipant:
    identity, sid, name, metadata, attributes = "agent-1", "PA_agent", "", "", {}
    kind = rtc.ParticipantKind.PARTICIPANT_KIND_AGENT

    def __init__(self, room):
        self.room = room
        self.track_publications = {}
        self.rpc_methods = {}
        self.sent = []  # (topic, payload, destinations)
        self.transcripts = []
        self.states = []
        self.rpcs = []
        self.on_control = None
        self.fail_topics = set()

    async def send_text(self, text, *, topic="", destination_identities=None, **_):
        if topic in self.fail_topics:
            raise ConnectionError("data channel closed")
        self.sent.append((topic, json.loads(text), destination_identities))
        if topic == "percept.control" and self.on_control:
            self.on_control(json.loads(text))

    async def stream_text(self, *, topic, sender_identity=None, attributes=None, **_):
        assert topic == "lk.transcription"
        self.transcripts.append(Writer(sender_identity, attributes))
        return self.transcripts[-1]

    async def set_attributes(self, attributes):
        self.states.append(attributes["lk.agent.state"])

    async def publish_track(self, track, options):
        async def subscribed():
            pass

        publication = SimpleNamespace(
            sid="TR_agent", source=options.source, track=track, wait_for_subscription=subscribed
        )
        self.track_publications[publication.sid] = publication
        self.room.emit("local_track_published", publication, track)
        return publication

    async def perform_rpc(self, *, method, payload, **_):
        self.rpcs.append((method, json.loads(payload)))

    def register_rpc_method(self, name, handler):
        self.rpc_methods[name] = handler


class Room(rtc.EventEmitter):
    name = "lumpi-test"

    def __init__(self):
        super().__init__()
        self.local_participant = LocalParticipant(self)
        self.remote_participants = {}
        self.streams = {}
        self.connected = True

    def isconnected(self):
        return self.connected

    def register_text_stream_handler(self, topic, handler):
        self.streams[topic] = handler

    register_byte_stream_handler = register_text_stream_handler

    def join(self, identity, kind=rtc.ParticipantKind.PARTICIPANT_KIND_STANDARD):
        participant = SimpleNamespace(
            identity=identity,
            sid=f"PA_{identity}",
            name="",
            metadata="",
            kind=kind,
            attributes={},
            track_publications={},
            disconnect_reason=rtc.DisconnectReason.CLIENT_INITIATED,
            _info=SimpleNamespace(client_protocol=100),
        )
        self.remote_participants[identity] = participant
        self.emit("participant_connected", participant)
        return participant

    def leave(self, identity):
        self.emit("participant_disconnected", self.remote_participants.pop(identity))


class JobContext:
    def __init__(self, room, metadata="", caller=True):
        self.room = room
        self.job = SimpleNamespace(metadata=metadata, room=SimpleNamespace(name=room.name))
        self.caller = room.join(CALLER) if caller else None
        self.deleted, self.shut_down = [], []
        self.dialled, self.pick_up = [], True
        self.api = SimpleNamespace(sip=SimpleNamespace(create_sip_participant=self._dial))

    async def _dial(self, request, **_):
        self.dialled.append(request)
        if not self.pick_up:
            raise TimeoutError
        self.room.join(request.participant_identity)

    async def connect(self, **_):
        pass

    async def wait_for_participant(self):
        return self.caller or await asyncio.Event().wait()

    def delete_room(self, name):
        self.deleted.append(name)
        future = asyncio.get_running_loop().create_future()
        future.set_result(None)
        return future

    def shutdown(self, reason):
        self.shut_down.append(reason)

    @property
    def events(self):
        """What the browser gets on lumpi.event."""
        sent = [s for s in self.room.local_participant.sent if s[0] == "lumpi.event"]
        assert all(destinations == [CALLER] for _, _, destinations in sent)
        return [event for _, event, _ in sent]


class Percept:
    """Joins when the plugin asks for a session, then says `speech` for every reply request."""

    def __init__(self, room, monkeypatch, speech=("Hey, ", "you slept ", "badly."), seconds=0.3):
        self.room, self.speech, self.seconds = room, speech, seconds
        self.identity = None
        self.config = None
        self.requests = []
        self.segments = self.tool_calls = 0
        self.replied = asyncio.Event()
        room.local_participant.on_control = self._on_control

        async def create_session(connection, worker):
            self.identity = connection.identity
            asyncio.get_running_loop().call_soon(
                room.join, connection.identity, rtc.ParticipantKind.PARTICIPANT_KIND_AGENT
            )
            return "ps_test"

        monkeypatch.setattr(PerceptConnection, "_create_session", create_session)

    def _on_control(self, message):
        if message["type"] == "config":
            self.config = message
            self.event(type="ready")
        elif message["type"] == "generate_reply":
            self.requests.append(message)
            self.say(*self.speech, request_id=message["request_id"])
            self.replied.set()

    def event(self, **event):
        self.room.streams["percept.event"](Stream([json.dumps(event)]), self.identity)

    def say(self, *text, request_id=None, error=None):
        self.segments += 1
        attributes = {"seg": str(self.segments), "sample_rate": "24000", "num_channels": "1"}
        if request_id:
            attributes["request_id"] = request_id
        audio = [b"\0\0" * 480] * int(self.seconds * 50)
        self.room.streams["percept.audio"](Stream(audio, attributes, error), self.identity)
        self.room.streams["percept.text"](Stream(text, attributes), self.identity)

    async def yield_floor(self):
        """Percept-1 stops because it heard somebody."""
        data = SimpleNamespace(
            caller_identity=self.identity, payload=json.dumps({"seg": self.segments})
        )
        self.room.local_participant.rpc_methods["percept.clear"](data)

    @property
    def played(self):
        rpcs = self.room.local_participant.rpcs
        return [payload for method, payload in rpcs if method == "percept.playback_finished"]

    async def call_tool(self, name, **arguments):
        self.tool_calls += 1
        data = SimpleNamespace(
            caller_identity=self.identity,
            payload=json.dumps(
                {"call_id": f"c{self.tool_calls}", "name": name, "arguments": json.dumps(arguments)}
            ),
        )
        handler = self.room.local_participant.rpc_methods["percept.tool"]
        return json.loads(await handler(data))

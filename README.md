# Lumpi Health — the AI health companion you can bargain with

**[Grok Build Hackathon Vienna](https://luma.com/spacexai-vienna) · Mazed Challenge**

Your watch says you slept 4.1 hours. What do you do with the rest of the day? **Lumpi gives your body a voice.** Powered by [Mazed Percept-1](https://percept.mazed.ai), it calls up the relevant chart as you talk, proposes one thing to do next, and remembers what you agree on.

**[Open the live demo](https://health.lumostech.org)** · Enter **`demo`** in **Garmin API key** → **Connect** → **Talk to Lumpi** → **Talk now**. Allow the microphone. No account or watch needed. The week is synthetic; don’t enter a real key.

## Try bargaining with Lumpi

1. **“Show me how I slept compared with the rest of the week.”** Watch the dashboard highlight Sleep as Lumpi explains the numbers.
2. **“Can I sleep in on Saturday if I walk 2,000 steps today?”** On this week’s readings, the deal validator rejects anything below 4,400 steps.
3. **“Okay, I agree to 6,000 steps today for a lie-in on Saturday.”** Look for **Your deals**: 1,040 of 6,000 steps so far.

The model handles the conversation. [Python sets the limits](agent/lumpi/deals.py). For something a watch can’t verify, like taking a break, Lumpi can save a plan and ask about it on the next call. Optional phone follow-ups are restricted to a configured owner.

**[Nine agent tools](SPECS.md#3-nine-agent-tools) · [325 passing tests](SPECS.md#5-verification) · [Run locally](#run-it)**

Calls use LiveKit and Mazed. The camera starts off. The app stores call transcripts, summaries and agreements for follow-up. Use sample details and see [memory and deletion](SPECS.md#12-memory-and-phone-calls) before calling.

<p align="center">
  <img src=".github/screenshots/dashboard.png" alt="Lumpi Health dashboard with pet and health cards" width="860">
</p>

<p align="center"><em>The dashboard — pet mood, health score, and every signal from your week in one dark, calm layout.</em></p>

---

## The pet that wears your health

Not a sticker. Not a random mascot.

A little creature whose face is a **deterministic read** of how you’re doing — sleep, activity, heart, stress rolled into one mood:

| Mood | What it means |
|------|----------------|
| **Happy** | You’re recovered and moving |
| **Okay** | Holding steady |
| **Tired** | The week is catching up |
| **Sick** | Something’s off — notice it |
| **Asleep** | Quiet hours |

When the score drops, Lumpi looks unwell. When you bounce back, so does it. Cute on purpose. Honest by design.

---

## A dashboard that finally shows the whole week

### Connect → compile → clarity

<p align="center">
  <img src=".github/screenshots/connect.png" alt="Connect your watch card next to a dormant pet" width="860">
</p>

<p align="center"><em>Enter <code>demo</code> to wake Lumpi with a week of sample readings.</em></p>

No accounts. No passwords. No “verify your email to continue.”  
Open the site, connect, and you’re looking at:

- **Sleep** — hours and the story across days  
- **Steps** — goal progress and sedentary nudges  
- **Heart & HRV** — resting rate and recovery signal  
- **Stress & body battery** — how drained you really are  
- **Workouts** — runs, rides, and that last squat set’s heart-rate curve  

Seven days of sample data. The full picture. No range toggle gymnastics.

---

## Squad, spots, and a little competition

Health doesn’t have to be lonely.

<p align="center">
  <img src=".github/screenshots/squad.png" alt="Squad challenge, leaderboard, and spot hunt map" width="860">
</p>

<p align="center"><em>Squad challenge + spot hunt — mock social layer for shared goals, nearby places, and badges.</em></p>

- **Squad challenge** — weekly / monthly goals with a leaderboard  
- **Spot hunt** — walk to places, check in, collect badges  
- **Teaser on the home grid** — so the social layer is always one click away  

---

## Talk to your pet

Tap once and Lumpi picks up. It runs on [Mazed Percept-1](https://percept.mazed.ai), which hears and sees you in real time: interrupt it, or turn on the camera and show it your lunch.

Ask why you’re tired and it looks up your numbers. Then it bargains: *walk 6,000 steps today and you can sleep in on Saturday*. Agree, and the deal lands on your dashboard. The model does the talking; code decides which deals are allowed.

```
browser ── /api/talk/session ──► api (mints a room token)
   └── WebRTC ──► LiveKit room ◄── agent worker (instructions, health tools, deals)
                              ◄── Percept-1 by Mazed (hears, sees, speaks)
```

---

## Why people stick

| | |
|---|---|
| **Instant** | You’re in the product in one breath — no signup wall |
| **Honest** | Pet mood comes from a real composite score, not vibes |
| **Complete** | Every domain in the sample shows up as a card |
| **Private** | No login, no accounts, nothing to “manage” |
| **Playful** | Serious data that still feels like a game |

---

## Try it live

<p align="center">
  <a href="https://health.lumostech.org"><img src="https://img.shields.io/badge/▶_Launch_the_demo-health.lumostech.org-C8F25A?style=for-the-badge&labelColor=0E1116" alt="Launch the demo"></a>
</p>

1. Open **[health.lumostech.org](https://health.lumostech.org)** and enter **`demo`** → **Connect**.
2. In **Talk to Lumpi**, select **Talk now** and allow microphone access.
3. Ask to see your sleep history, then negotiate a goal. [Follow the demo walkthrough](SPECS.md#2-demo-walkthrough).

Built for people whose wrist tracks everything — and whose brain tracks nothing.

---

## Run it

The dashboard needs no keys:

```bash
cd frontend && npm install && npm run dev
```

Open http://127.0.0.1:4791 and connect with the key `demo`.

For the voice coach you need a Mazed API key and a [LiveKit Cloud](https://cloud.livekit.io) project. LiveKit on localhost does not work, because Percept-1 joins the room from outside. Copy the example file and fill in the four keys:

```bash
cp .env.example .env
```

Then run these next to the dashboard, each in its own terminal:

```bash
cd agent && uv run python -m lumpi.api
```

```bash
cd agent && uv run python -m lumpi.worker dev
```

### Deploy

```bash
docker compose up -d --build
```

Without `.env` this starts only the dashboard. With it, `COMPOSE_PROFILES=voice` also starts `api` and `agent`. The site must be on https, or browsers won’t allow the microphone. `MAX_CALLS_PER_IP` (12 per hour) counts everyone on the same wifi as one visitor, so raise it before a live demo.

### Tests

```bash
cd agent && uv run pytest
```

```bash
cd frontend && npm test
```

Both suites read `shared/parity.json`, so the pet you see and the pet you talk to use the same score.

---

<p align="center">
  <sub>Hackathon-born. Spec-driven. Pet-approved.</sub><br>
  <a href="https://health.lumostech.org">Launch demo</a> · <a href="SPECS.md">Read the SPECS</a><br>
  <sub>Ship with Docker: <code>docker compose up -d --build</code> — Node builds the SPA inside the image; nginx serves it. No npm on the host.</sub>
</p>

# Lumpi Health — an AI health companion that negotiates and follows up

**[Grok Build Hackathon Vienna](https://luma.com/spacexai-vienna) · Mazed Challenge · Product and engineering specification**

Lumpi gives wearable data a voice and a face. Ask why the pet looks drained and the **Mazed Percept-1** agent can bring the sleep chart into view, compare last night with your usual sleep, and negotiate one achievable action. When you agree, the conversation leaves something on the dashboard: a measurable deal or a plan to revisit.

**[Open the demo](https://health.lumostech.org)** → **Start demo** → **Talk to Lumpi** → **Talk now**. Allow microphone access. Use fictional details. The watch connection is simulated; the configured voice experience uses LiveKit and Mazed.

[Demo walkthrough](#2-demo-walkthrough) · [Nine tools](#3-nine-agent-tools) · [325 automated tests](#5-verification) · [Run locally](#6-run-locally) · [Privacy and phone calls](#12-memory-and-phone-calls)

## 1. The product decision

Someone who slept four hours can already see that number on a watch. The harder question is what to do next. Lumpi speaks in the first person as the user’s body, proposes a specific action and time, and adjusts when the user pushes back. The target is one short conversation and one decision. Declining a plan is also a valid outcome.

We distinguish two kinds of agreement because a watch can’t answer every question:

| Agreement | Example | How it gets resolved |
|---|---|---|
| **Deal** | “6,000 steps today for a lie-in on Saturday.” | Code checks the target against watch readings. The dashboard shows progress and the reward. |
| **Plan** | “Take a screen break and check back in ten minutes.” | Lumpi asks whether it happened on the next call after it’s due. The user can also answer on the dashboard. |

The pet makes the same readings visible between calls. Its face reflects today’s score. Its form reflects accumulated progress, so a difficult day doesn’t undo a good week.

## 2. Demo walkthrough

Start in a fresh browser session with no saved agreements. The example uses the [synthetic week](frontend/public/sampledata.json) ending **18 December 2026 at 14:30**. Speech varies; the tool limits, measurements and expected dashboard state below are reproducible.

| Step | What to do | What to look for |
|---|---|---|
| 1. Connect | Select **Start demo**. **Connect** on Garmin, Apple Health or COROS still shows **Real API is not yet implemented**. | The pet wakes up with **34/100 · Sick**. Sleep is **4.1 h**, body battery **17**, steps **1,040**. The header reads **Source: Demo · data until 14:30**. |
| 2. Start a call | In **Talk to Lumpi**, select **Talk now**. Allow the mic; leave the camera off. | With no due plan, Lumpi opens with a fact from the readings and proposes an action. The transcript appears as you talk. |
| 3. Ask for evidence | “Show me my sleep compared with the rest of the week.” | The sleep lookup highlights the Sleep card. Last night was **4.1 h** versus about **5.9 h** across the other six nights. |
| 4. Counteroffer | “Can I sleep in on Saturday if I walk 2,000 steps today?” | No such deal can be sealed. The sample’s lower bound is **4,400** steps. Expect a counteroffer, not necessarily disclosure of the limit. |
| 5. Agree | “I agree to 6,000 steps today for a lie-in on Saturday.” | A successful seal adds **Your deals** with the target, reward and **1,040 / 6,000** progress. Refresh in the same browser to check persistence. |
| 6. Test memory separately | On a new call, agree to a short break with a check-in in five minutes. | Inspect **What we agreed**. Mark it **We did it** or **We didn't**, or leave it open and call again when due. Lumpi should ask about it first. |

**No microphone or service credentials?** The dashboard and evolution replay work independently. [The call integration test](agent/tests/test_call.py) exercises the greeting, chart focus, rejected offer, valid deal and duplicate refusal using simulated services.

**What the demo proves:** a spoken agreement changes application state. The sample doesn’t advance with the clock, so a new steps deal won’t complete by itself. A plan uses real check-in time and can be resolved without new watch data. Public visitors do not need a phone number.

![Lumpi Health dashboard showing the companion, score breakdown and weekly charts](.github/screenshots/dashboard.png)

## 3. Nine agent tools

The [coach](agent/lumpi/coach.py) gives Percept-1 nine callable functions. The model chooses how to respond. Tools retrieve evidence, enforce numeric constraints and send changes to the app.

| Tool | Purpose | Observable effect |
|---|---|---|
| `get_overview` | Read today’s measurements, baselines, score and past deals. | The agent can compare today with this person’s history and identify missing measurements. |
| `get_metric` | Retrieve a time series and trend for a specific metric. | The related chart scrolls into view if needed and lights up. |
| `get_workouts` | Retrieve sessions and the last squat heart-rate trace. | The Workouts card comes into focus. |
| `show_card` | Point to a particular health card without another lookup. | The user can follow the conversation visually. |
| `get_deal_range` | Compute the opening request and allowed range from the readings. | The agent can negotiate differently on low-energy days. |
| `seal_deal` | Validate a measurable target, date and reward. | A valid deal appears on the dashboard; a refusal gives the agent a reason to renegotiate. |
| `make_plan` | Record an action and a check-in 5 minutes to 2 days away. | An open plan appears under **What we agreed**. |
| `settle_plan` | Record whether a previously agreed action happened. | The plan leaves the open list. |
| `end_call` | Supply a short summary and request hang-up. | The worker can close the conversation after the last words and save the outcome. |

## 4. What runs where

```text
Browser (React + TypeScript) ── HTTPS ── nginx ── /api/talk/* ── Python API
  │                                        │                       │
  │ WebRTC                          SPA + sample JSON         SQLite memory
  ▼                                                                │
LiveKit room ◄──── Mazed Percept-1 ────► Python agent worker ────────┘
  │                                        │
  └── audio, transcript, dashboard events   └── health tools + deal rules
```

- **Browser:** [Dashboard](frontend/src/pages/Dashboard.tsx) coordinates the pet, charts, call controls, plans and deals. The [call state machine](frontend/src/talk/call.ts) handles microphone access, joining, cancellation, live audio, optional camera and teardown.
- **API:** [aiohttp](agent/lumpi/api.py) validates input, limits usage, issues a short-lived room token and serves memory. It also runs the optional [owner-only caller](agent/lumpi/caller.py).
- **Worker:** [LiveKit Agents](agent/lumpi/worker.py) starts a session with Mazed’s real-time model. Percept-1 handles speech and optional vision. The worker loads health data and memory, runs tools and cleans up the room.
- **Shared evidence:** the browser fetches `/sampledata.json`; the worker reads the corresponding file. [Python](agent/lumpi/health.py) and [TypeScript](frontend/src/score.ts) use [shared fixtures](shared/parity.json) to check agreement on pet state, score and deal outcomes.

## 5. Verification

**325 tests passed on revision `1a272f8`: 231 Python tests and 94 frontend tests.** These suites use test doubles for external calls. They verify application behavior, not live audio quality, provider availability or the exact words a model will choose.

Run from the repository root with `uv`, Node 22.18+ and npm. No provider keys are needed for these checks.

```sh
(cd agent && uv run --locked pytest -q)
(cd frontend && npm ci && npm test)
```

For a focused check of the negotiation in §2:

```sh
(cd agent && uv run --locked pytest -q tests/test_call.py::test_call_from_greeting_to_sealed_deal)
```

| Question | Evidence |
|---|---|
| Does the call survive interruptions, lost speech and provider errors? | [Worker scenarios](agent/tests/test_call.py) and [browser lifecycle](frontend/src/talk/call.test.ts) |
| Can the model exceed a limit or create a duplicate? | [Deal validation](agent/tests/test_deals.py) and [browser deal rules](frontend/src/deals.test.ts) |
| Can a user revisit and resolve an agreement? | [SQLite storage](agent/tests/test_store.py), [memory handling](frontend/src/talk/memory.test.ts) and [browser identity](frontend/src/person.test.ts) |
| When may the agent initiate a phone call? | [Scheduling tests](agent/tests/test_caller.py) and [API permissions](agent/tests/test_api.py) |

For live acceptance, run §2 over HTTPS or localhost. `GET /api/talk/status` reports configuration only. A successful live check requires hearing the greeting, seeing the correct card highlighted and receiving a saved agreement.

## 6. Run locally

**Dashboard only:** start Vite at [127.0.0.1:4791](http://127.0.0.1:4791). Without a voice backend, the Talk card offers **Check again** while the rest of the app works.

```sh
cd frontend
npm ci
npm run dev
```

Alternatively, `docker compose -f compose.local.yaml up -d --build` serves the dashboard at [127.0.0.1:4780](http://127.0.0.1:4780). This Compose file is for the dashboard only.

**Full web agent:** keep Vite running. From the repository root, copy [`.env.example`](.env.example) to `.env` if you don’t already have one. Set `MAZED_API_KEY`, `LIVEKIT_URL`, `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET`. Use an externally reachable LiveKit project because Percept-1 joins from outside. Run each command in its own terminal from the root:

```sh
cd agent && uv run --locked python -m lumpi.api
```

```sh
cd agent && uv run --locked python -m lumpi.worker dev
```

[Vite](frontend/vite.config.ts) proxies `/api` to port 8080. Live calls use provider credits. SIP credentials are **not** required for web calls.

**Deployment:** [production Compose](compose.yaml) expects an external `pangolin` network. `COMPOSE_PROFILES=voice` enables the API and worker alongside nginx. `docker compose up -d --build` builds the [frontend image](Dockerfile) and, when enabled, the [Python services](agent/Dockerfile). The services share a persistent SQLite volume. Serve over HTTPS for microphone access.

## 7. Dashboard and data contract

The [demo adapter](frontend/src/api.ts) starts the sample week from **Start demo**. **Connect** on Garmin, Apple Health or COROS produces **Real API is not yet implemented** and allows retry. A simulated sync loads the public sample, caches it in memory and saves connection metadata in `sessionStorage`. **Disconnect** returns to the dormant pet; it does not erase conversation history.

The [health payload](frontend/src/types.ts) contains `today`, seven chronological `days`, `workouts` and `squat_hr` pairs of `[second, bpm]`. “Today” for metrics and deals is the sample date, not the browser date.

| [Dashboard cards](frontend/src/components/HealthCards.tsx) | Sample checks |
|---|---|
| Sleep and steps | 4.1 h against a 7 h chart reference; 1,040 of 8,820 steps; 6 h without movement. |
| Heart and HRV | 59 bpm resting versus 53.5 usual; 34 ms HRV versus about 49.8 usual. |
| Stress and body battery | Stress 46, labeled Low; battery 17, high 31, low 9. |
| Workouts and last squat set | Three runs and an indoor ride; 75 heart-rate samples over 74 seconds, peaking at 120 bpm. |

## 8. Pet score and evolution

Each component is clamped to 0–100. The weighted sum is rounded once. Baselines are means of the other six dates, so the historical replay is retrospective.

| Signal | Weight | Before clamping |
|---|---:|---|
| Sleep | 35% | `20 × (sleep_hours − 3)` |
| Activity | 25% | `100 × steps / step_goal` |
| Heart | 20% | `100 − 8 × max(0, resting_hr − mean_resting_hr)` |
| Stress | 15% | `2 × (75 − stress_avg)` |
| HRV | 5% | `100 × hrv / mean_hrv` |

The sample gives **34/100**. The four displayed bars are Sleep **22**, Activity **12**, Heart **56** and Stress **58**. HRV contributes separately. The sleep chart marks 7 hours; the score reaches full sleep credit at 8.

**Happy** ≥ 85 · **Okay** 70–84 · **Tired** 50–69 · **Sick** below 50. **Asleep** overrides the expression, not the points, when the sample time falls in the sleep window. These are game states, not diagnoses.

Select the pet → **Replay the week** in [Evolution](frontend/src/components/Evolution.tsx). The [SVG renderer](frontend/src/lumpi.js) adds each day’s score to the running total. The seven totals are **90, 153, 250, 320, 376, 444, 478**. Thresholds: Lump 0 → Lumpi 200 → Lumpador 380 → Lumperator 900. On Thursday, 12,260 steps and only 4.6 hours of sleep produce a tired expression and enough points to evolve. Friday’s low score doesn’t take that away.

## 9. Build process and scope

| Iteration | Decision and repository evidence |
|---|---|
| Make the week easy to try | Removed login (`92e998a`), matched the UI to seven days (`3cebd53`) and replaced the Garmin key form with a Connections card plus **Start demo**. |
| Give the readings a face | Added cumulative growth and replay (`cc5606c`), then put the evolved pet in the main card (`faba96a`). |
| Give the companion a voice | Connected Mazed Percept-1 to the dashboard, health tools and deal validation (`a86f76b`). |
| Make the next conversation useful | Added first-person proposals, stored plans, follow-ups and optional outbound phone calls (`926cae2`). |

The [Garmin exporter](garmin_pull.py), [Bluetooth heart-rate reader](live_hr.js) and [standalone pet](lumpi.html) are separate experiments. The hosted dashboard does not sync a visitor’s watch. [Squad and spots](frontend/src/pages/Squad.tsx) is a mock social preview with selectable goals and map pins, not a live social network.

## 10. Agent contracts

### 10.1 Conversation and safety

The coach is instructed to speak briefly in English, cite readings from the opening context or tools, acknowledge missing measurements and avoid diagnosis or medication advice. Its emergency instructions prioritize emergency services over bargaining. These are model instructions, not clinical safeguards. Deal validation is enforced separately in code.

### 10.2 Negotiation limits

[Deal rules](agent/lumpi/deals.py) compute the acceptable range before saving. Body battery below 25 or sleep below 5 hours activates the reduced-effort rules.

| Metric | Opening proposal | Bounds |
|---|---|---|
| Steps | Rounded step goal | Minimum 60% of goal, or 50% with low battery. Today also requires at least 1,000 additional steps. Maximum 150% of goal, reduced to the goal when run down. |
| Sleep duration | 8 h | Minimum is mean sleep plus 0.5 h, limited to 6–7 h. Maximum 10 h. |
| Bedtime | 90 minutes before average bedtime | Latest is 30 minutes before average; earliest normally 21:00. Times compare across midnight using noon as the origin. |
| Workout | 30 min | 10–60 min; when run down, propose 15 min and allow 10–20 min at easy effort. |

Steps round to hundreds and bedtime to five minutes. Bounds adjust to accommodate the opening. No same-day steps deal after the goal is met or at/after 21:00 in the readings. The sample gives **4,400–8,800 steps** for today. An out-of-range tool call returns an error rather than saving a deal.

### 10.3 Agreement lifecycle

A [deal](frontend/src/deals.ts) contains `id`, `metric`, `target`, `day`, `reward` and `created_at`. Steps and workout minutes apply today or tomorrow. Sleep and bedtime apply to tonight, recorded on tomorrow’s row. A new deal replaces an existing one for the same metric and day; the agent rejects a duplicate seal within a call.

Status is computed: **kept** when the target is met, **missed** when the day has passed or the night’s row arrives below target, otherwise **open**. Workout minutes sum sessions starting on the target date. The browser keeps up to ten deals locally and passes them into later calls.

### 10.4 Session API

`GET /api/talk/status` returns `available` and `max_minutes`. `POST /api/talk/session` accepts optional `person` and up to ten `deals`, returning `201` with `server_url`, `participant_token`, `room_name` and `max_minutes`. The two-minute token grants entry to one random room, allowing microphone and camera publication but not data publication. The worker checks dispatch expiry.

The API distinguishes invalid requests (400), oversized bodies (413), rate or capacity limits (429), LiveKit errors (502) and missing configuration (503). Defaults: 12 sessions per IP per hour, 60 total per hour, five concurrent calls and five minutes per call. Venue Wi-Fi may share one IP.

### 10.5 Dashboard events

The browser consumes [typed events](frontend/src/talk/events.ts) on `lumpi.event`: `focus` highlights a chart, `deal` updates **Your deals**, `plan` updates memory, and `ended` or `error` terminates the call. Transcription uses `lk.transcription`. The [spotlight](frontend/src/talk/spotlight.ts) scrolls without moving keyboard focus. A floating bar keeps mute and hang-up accessible away from the call card.

## 11. Reliability and fallback behavior

- If voice is unavailable, the charts, score and pet still load. The [Talk card](frontend/src/components/TalkCard.tsx) lets the user check again.
- The worker retries a missing greeting, handles interruptions and requests repetition after a dropped audio stream, at most once per ten seconds. It attempts room cleanup on exit.
- If a deal event cannot be sent, the coach reports failure instead of confirming the seal. If memory is unavailable, the conversation can continue without reliable cross-call persistence.
- The browser lets the user mute, opt into camera preview, cancel connection or end the call. The agent can also finish the call after agreeing on an action.

## 12. Memory and phone calls

### 12.1 Identity and consent

No login is required. A [random browser identifier](frontend/src/person.ts) in `localStorage` associates calls with a person. Possession grants access to that memory: keep it private, especially on shared devices. LiveKit and Mazed process call audio, optional video and health context. Camera starts off. Use fictional information for the demo.

### 12.2 Storage and deletion

The worker disables LiveKit session recording but stores **text transcripts**, call outcomes, summaries, plans and deals in [SQLite](agent/lumpi/store.py). The shared Docker volume is `lumpi-state`; local runs default to `lumpi.db`. Cleanup uses a 30-day cutoff for calls, plans and dated deals. **What we agreed** lets the user review recent calls, resolve plans and request deletion of memory. Disconnecting the simulated watch is a separate action.

### 12.3 Memory API

[Memory requests](frontend/src/talk/memory.ts) use `X-Lumpi-Person`. `GET /api/talk/memory` returns `calls`, `plans`, `deals` and `can_phone`. `POST /api/talk/plans/{id}` accepts `done` or `missed`. `DELETE /api/talk/memory` clears the person’s stored history. `POST /api/talk/phone` requests an immediate owner call; visitors cannot supply a destination number.

### 12.4 Proactive follow-ups

The [scheduler](agent/lumpi/caller.py) checks once a minute when phone service is configured. Due plans take priority. For fresh readings, short sleep, battery below 25 or score below 50 can trigger a health call. Automatic calls are limited to daytime (09:00–21:00, Europe/Vienna by default), with cooldowns, at most four attempts per day and one retry after an unanswered call. A stale sample does not trigger a new health alert.

### 12.5 Optional owner phone setup

Outbound calls require a private `LUMPI_OWNER_ID`, a fixed `LUMPI_PHONE_NUMBER` and LiveKit SIP settings listed in [`.env.example`](.env.example). The API dispatches a room and the worker dials the configured owner. Use only a consenting owner’s number. This can incur telephony charges and is separate from the public web demo. [Phone tests](agent/tests/test_caller.py) exercise scheduling without dialing a real person.

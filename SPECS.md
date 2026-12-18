# Project SPECS — Lumpi Health

> Product: **Lumpi Health** — health review dashboard + tamagotchi pet that calls you
> Status: **working spec — MVP version**
> Deploy model: multi-stage Docker image (Node builds the Vite SPA → nginx serves it). nginx also proxies `/api` to the voice backend. Live: https://health.lumostech.org.

---

## 1. Product in one sentence

**Lumpi Health** is a plug-and-play health review service: open the dashboard and it just works — including a **tamagotchi (Lumpi) that visually reflects your current health state** — plus an AI health-review agent (a voice coach on Mazed's Percept-1) shows you what your watch data actually means.

**Target user:** people who own a health-tracking watch, get data they never interpret, and want a service that "just works" with zero setup.

> **MVP note:** in this version the user **must type an API key** into the connect card. If the key is exactly `demo`, the app serves the bundled sample data and behaves as if a watch were really connected. Any other key shows an error saying the real API is not yet implemented. A tooltip on the field hints that it should be `demo` (see §9).

> ## ⚠️ NO LOGIN. EVER.
>
> There is **no login of any kind**. No login page, no sign-up, no email, no password,
> no accounts, no authentication, no authorization — nothing. The one API key field in
> the UI is a **demo gate, not a credential** (see §9): typing exactly `demo` unlocks
> the bundled sample data; anything else errors. No real key is ever accepted or
> transmitted. A visitor lands anonymously and unlocks the demo in one step.
>
> This is a **hard requirement**, not a preference. Any design, component, or copy that
> implies a real login (password fields, sign-in buttons, session tokens, "logged in as …")
> is out of scope and wrong.

---

## 2. Goals / Non-goals

### Goals
- Static SPA: Vite/React built inside Docker, served by nginx (no Node/npm on the host). The dashboard needs no backend: if the voice service is down or not configured, only the talk card changes.
- **Voice coach**: talk to your pet. It reads the same health data as the dashboard, explains it, and **bargains** with you until you agree on a deal (§10).
- Frontend dashboard that presents **everything** the health dataset provides, in a box/card layout, responsive (desktop fully visible, mobile stacks + hamburger).
- A **tamagotchi** whose appearance is **deterministic** from the health data: the daily score sets its **mood**, the points collected over all days set its **evolution form** (§8). Its voice comes from §10.
- Demo flow (MVP): user types the API key `demo` in the connect card → brief compiling screen → full dashboard served from `/sampledata.json`, exactly as if a watch were connected.
- Any API key other than `demo` → error message that the real API is not yet implemented.
- The API key field is a normal editable input with a **tooltip** indicating that the key should be `demo`.
- Clean seams for future work: real Garmin API, accounts.

### Non-goals (out of current cut)
- **Any form of login or authentication whatsoever** (no pages, fields, tokens, sessions, OAuth, accounts — see banner above).
- Real Garmin API / OAuth2.
- Account creation / multi-user.
- Server-side auth or accounts. What calls produced is kept per anonymous browser id (§12).
- Text chat, languages other than English (Percept-1 is English-only in beta).

---

## 3. What ships

| # | Feature | In |
|---|---------|----|
| 1 | No login — dashboard opens immediately | ✅ |
| 2 | Connect card: type key `demo` → compiling screen → dashboard | ✅ |
| 2b | Any other key → "real API is not yet implemented" error; tooltip hints `demo` | ✅ |
| 3 | Single-page dashboard: cards for every dataset domain | ✅ |
| 4 | Charts over the 7 days of sample data (no range toggle — 7d is everything) | ✅ |
| 5 | Tamagotchi: deterministic mood from composite score | ✅ |
| 5b | Tamagotchi evolution (Lumpi, four forms) | ✅ in the pet card; click the pet for the evolution pop-up |
| 6 | Docker multi-stage deploy: Node build → nginx + `/sampledata.json` | ✅ |
| 7 | Voice coach on Mazed Percept-1: explains data, sees the camera, strikes deals | ✅ |
| 8 | Real Garmin / accounts | ❌ (later) |

---

## 4. Architecture (current)

```
Browser (React SPA) ── GET / , /sampledata.json ──► nginx (static files)
   │                 ── /api/talk/* ──────────────► nginx ──► api     (Python: mints room tokens)
   │
   └── WebRTC: mic, camera, voice, transcripts ───► LiveKit Cloud room
                                                      ▲          ▲
                              agent worker (Python) ──┘          └── Percept-1 (Mazed)
                              instructions, health tools, deals      hears, sees, speaks
```

`api` and `agent` are the same image (`agent/`) with two commands. Both read the same `sampledata.json` the dashboard shows. LiveKit must be reachable from the internet, because Percept-1 joins the room itself: LiveKit Cloud, not localhost.

**Prod host never installs Node/npm.** `docker compose up -d --build` runs the build stage inside Docker, then starts nginx with the baked-in `site/dist` output. The voice containers get `frontend/public` mounted, so they read the same `sampledata.json`.

### Data flow
1. Dashboard opens on the Connect card while connection status is `idle`: an editable API key input (with a tooltip hinting `demo`) and a connect button.
2. User submits a key. Exactly `demo` → proceed; anything else → error "Real API is not yet implemented", the key field stays and the user can retry.
3. For `demo`: compiling screen (~2 s) → `GET /sampledata.json` (cached in memory) → status `connected`. The key is never sent anywhere.
4. Pet score computed in the browser from that payload. The dataset is exactly 7 days and is always shown in full (client-side, no refetch, no 30d mode).
5. **Disconnect** clears the connection flag and returns to the Connect card.

---

## 5. Tech stack

| Layer | Choice |
|-------|--------|
| Frontend | **React 18** SPA, **Vite**, TypeScript |
| Charts | Chart.js via `react-chartjs-2` |
| Styling | Plain CSS (dark theme) |
| Data | Static `sampledata.json` (same shape as `lumpi_demo.json`) |
| Voice model | **Mazed Percept-1** (`livekit-plugins-mazed`), full duplex audio + vision |
| Voice transport | LiveKit Cloud, `livekit-client` in the browser |
| Voice backend | Python 3.12, `livekit-agents`, `aiohttp`, managed with `uv` |
| Hosting | Docker: Node build stage + nginx runtime, plus two Python containers for the voice (e.g. https://health.lumostech.org) |

### Repo layout

```
lumpi-health/   # repo may still be named cursorhack on the host
├── SPECS.md
├── README.md
├── Dockerfile               # multi-stage: npm build → nginx
├── compose.yaml             # prod: site image + api + agent, joins Pangolin network
├── compose.local.yaml       # optional local smoke test on :4780
├── config/default.conf      # baked into the image: static files, /api proxy
├── uploadToProd.sh          # git pull && docker compose up -d --build
├── lumpi.html               # standalone Lumpi demo page
├── live_hr.html / live_hr.js
├── garmin_pull.py
├── .env.example             # MAZED_API_KEY, LIVEKIT_*
├── shared/parity.json       # score + deal cases, tested in both languages
├── agent/                   # voice backend (Python)
├── lumpi_demo.json
└── frontend/                # Vite/React source (only place you edit the app)
    ├── public/sampledata.json
    └── src/
        ├── api.ts
        ├── score.ts
        ├── lumpi.js         # Lumpi: points, evolution forms, SVG drawing
        ├── pages/
        └── components/
```

`site/dist/` is **not** committed. It appears only as a local/Docker build artifact.

---

## 6. Data shape (`/sampledata.json`)

```json
{
  "source": "synthetic",
  "generated_at": "…",
  "today": { "date", "sleep_hours", "bedtime", "wake_time", "steps", "step_goal",
             "resting_hr", "max_hr", "stress_avg", "body_battery", "body_battery_high",
             "body_battery_low", "hrv", "minutes_since_moved", "data_until", … },
  "days": [ /* same fields per day */ ],
  "workouts": [ { "name", "type", "start", "minutes", "distance_km", "calories", "avg_hr", "max_hr" } ],
  "squat_hr": [ [second, bpm], … ]
}
```

---

## 7. Frontend “API” (browser-only)

| Call | Behaviour |
|------|-----------|
| `getConnections()` / `connectGarmin(key)` / `disconnect()` | connection status in sessionStorage; `connectGarmin(key)` accepts the key string: if it is exactly `demo` it waits ~2 s then loads sample data and saves the connection; any other value rejects with the error "Real API is not yet implemented" |
| `getData()` | `fetch('/sampledata.json')` once, memory-cached |
| `getHealth()` | return cached `days` (7 days — the full dataset; no range parameter) |
| `getTamagotchi()` | `computeTamagotchi(getData())` |

Header badge after connect: **Source: Garmin · data until HH:MM** (from `today.data_until`).

---

## 8. Tamagotchi rules

Same composite score as before (weights: Sleep 35%, Activity 25%, Heart 20%, Stress 15%, Other 5%). States: asleep / happy (≥85) / okay (70–84) / tired (50–69) / sick (&lt;50). Computed in `src/score.ts`.

The pet card shows Lumpi in its current form with today's mood (`components/Evolution.tsx`). Clicking it opens a pop-up with the current form, progress to the next one, all four forms, and a replay of the week.

### Evolution (Lumpi)

**Evolution (deterministic, from all days so far):** each day adds its score to a running points total.

| Form | From points |
|------|-------------|
| Lump | 0 |
| Lumpi | 200 |
| Lumpador | 380 |
| Lumperator | 900 |

- Points only go up, so the pet never de-evolves. A bad day shows in the mood, not the form.
- Between two forms the pet grows slightly with progress to the next one.
- Thresholds are tuned so the 7-day demo dataset shows two evolutions (2026-12-14 and 2026-12-17). Raise them for real use.
- The total is recomputed from the days in the JSON; nothing is stored. Once real data uses a rolling window, the total has to be persisted or the pet could shrink.
- All forms share the dashboard pet's look: no outlines, one body colour per mood (same values as `petLook.ts`), ink face, antenna. Lump is that pet, only smaller. Later forms add feet and arms, then a tail and belly, then a ruff, big fists and a heart.
- When the form changes, the outline flickers between old and new, then the new form pops in. Skipped for users who prefer reduced motion.
- **Usage:** `drawLumpi({ stage, mood, growth })` returns an SVG string; `grow(days)` returns score, points, form and mood per day; `evolve(el, from, to)` plays the transition.
- The dashboard passes `computeTamagotchi` to `grow`, so points and mood match the health score on screen. Only the standalone `lumpi.html` uses the scorer inside `lumpi.js`.

No death, no decay.

---

## 9. Demo access (MVP)

- **No login, no accounts, no real credentials.** The site has no login page, no auth of any kind, and never will (see banner in §1). The dashboard is fully anonymous.
- **The API key field is required and editable.** The user must type a key into the connect card before the dashboard unlocks. The key is a demo gate, not a credential: it is never sent anywhere and no real key is accepted.
- **Exactly `demo` unlocks the demo:** the compiling screen plays and the bundled sample data is served as if a watch were connected — identical to the implemented demo flow.
- **Any other key** (including whitespace, wrong case, longer strings) → error message: **"Real API is not yet implemented"**. The user stays on the Connect card and can retry.
- **Tooltip:** the API key input must carry a tooltip indicating that the key should be `demo` (e.g. on hover/focus of the field, "Use the demo key: `demo`"). This is the only hint — no copy elsewhere in the UI should reveal or instruct the key.

---

## 10. Voice coach (Mazed Percept-1)

The pet is the agent's body: you talk to **Lumpi**, it knows your data, and it negotiates. "I'll let you sleep in on Saturday if you walk 6,000 steps today."

### 10.1 Behaviour
- Percept-1 runs as `mazed.realtime.RealtimeModel` inside a LiveKit `AgentSession`. No STT, TTS, VAD or turn detector. Full duplex, so there is no push-to-talk: one tap starts the call, one tap ends it.
- **Lumpi is you, not a character.** It speaks as the user's own body: "I'm drained, I only got 4.1 hours. Let's lie down for 20 minutes at two." No pet talk, no role play, no jokes about toes or wobbling. "I" is the state of the body, "we" is what to do about it.
- **Proactive and concrete.** It leads: what is wrong, one action, a time. It does not ask "how are you feeling?" or "what would you like to do?".
- **Short.** One or two sentences per turn, a whole call in about a minute. Once a plan is agreed it repeats the plan in one sentence and hangs up itself (`end_call`).
- **Noise does not stop it.** A cough, "mhm" or a door never cuts a sentence. Percept-1 alone decides when somebody really wants the floor.
- **Vision:** the user can turn the camera on in the browser. Off by default.
- **Never invents numbers.** Every figure comes from a tool or from the opening fact.
- **Not a doctor:** no diagnosis, no medication advice. Chest pain, fainting, trouble breathing or thoughts of self-harm end everything else: it tells the user to call emergency services (112 in Europe) now.

### 10.2 Bargaining
The model does the talking; code owns the limits. For each metric the data gives an **opening** ask, a **floor** Lumpi will not go below and a **cap** it will not go above, so it can be talked down but never into something useless or unhealthy.

| Metric | Opening | Floor | Cap |
|--------|---------|-------|-----|
| `steps` | step goal | 60% of goal (50% if body battery < 25), and at least 1,000 more than now if the deal is for today | 150% of goal, 100% when run down |
| `sleep_hours` | 8 | average of the days + 0.5, kept within 6 to 7 | 10 |
| `bedtime` | average bedtime − 90 min | average − 30 min (latest accepted) | 21:00 (earliest accepted) |
| `workout_minutes` | 30 | 10 | 60 |

No steps deal for today once the goal is met or the data has reached 21:00: Lumpi offers tomorrow instead.

Run-down rule: with body battery < 25 or under 5 h of sleep, the `steps` cap drops to the goal and `workout_minutes` becomes opening 15, floor 10, cap 20, easy effort only. Steps round to 100, bedtimes to 5 min. If a floor would pass its opening, the opening moves up to the floor; a cap is never easier than the opening. Without the data a range is built on (step goal, sleep, bedtime), Lumpi declines that deal.

### 10.3 Deal
```ts
interface Deal {
  id: string                // 1 to 64 of A-Z a-z 0-9 _ -
  metric: 'steps' | 'sleep_hours' | 'bedtime' | 'workout_minutes'
  target: number | string   // "HH:MM" for bedtime
  day: string               // YYYY-MM-DD, the row in `days` that settles it
  reward: string            // what the user gets, 1 to 120 characters
  created_at: string        // ISO 8601
}
```
- `steps` / `workout_minutes`: today or tomorrow. `sleep_hours` / `bedtime`: always tonight, which is **tomorrow's** row (a row holds the night that ended that morning). "Today" is `today.date` in the data.
- Status is computed, never stored: `kept` when the row meets the target, `missed` when the day is over (or the night's row exists) and it does not, else `open`. `steps` and `workout_minutes` are `open` on the current day until met. A past day with no row is `missed`.
- Bedtimes compare on a clock that starts at noon, so 23:30 is earlier than 00:30.
- Workout minutes: sum of `workouts` starting that day, whether or not `days` has that row.
- Accepted from storage: steps 1 to 100,000, sleep 1 to 16 h, workout 1 to 600 min, rewards as plain text on one line. Both sides drop or refuse anything else.
- One deal per metric and day: a new one replaces the old one.
- The browser keeps the last 10 deals in `localStorage` and sends them when a call starts, so Lumpi can praise or tease about old ones.

### 10.4 HTTP (`api`, behind nginx at `/api`)
| Call | Response |
|------|----------|
| `GET /api/talk/status` | `200 {"available": bool, "max_minutes": number}` |
| `POST /api/talk/session` with `{"deals": Deal[]}` (0 to 10, optional) | `201 {"server_url", "participant_token", "room_name", "max_minutes"}` |

Errors are `{"error": code, "message": text for the user}`: `400 invalid_request`, `413 too_large`, `429 rate_limited`, `429 busy` (call cap reached), `502 livekit_unavailable`, `503 not_configured`. The token is valid for one random room, may publish microphone and camera only, may not publish data, and dispatches the `lumpi` agent with the validated deals and an expiry time as metadata. The agent refuses to start after that time, so a token can't be reused for more calls.

### 10.5 In the room
- Agent → browser events: LiveKit text stream, topic `lumpi.event`, one JSON object each:
  - `{"type": "deal", "deal": Deal}`: a sealed deal
  - `{"type": "focus", "section": id}`: Lumpi is talking about this card. `id` is one of `sleep`, `steps`, `heart`, `hrv`, `stress`, `body-battery`, `workouts`, `squat`
  - `{"type": "error", "code": "voice_unavailable"}`: Percept-1 could not start or dropped out, or the health data can't be read
  - `{"type": "ended", "reason": "time_limit"}`
- A network dropout loses the rest of the sentence Percept-1 is saying. The agent then asks for that sentence again, at most once every 10 s.
- Transcripts: standard `lk.transcription` text streams. Agent state: `lk.agent.state` attribute; it says `listening` before Percept-1 has joined, so the call counts as live only once Lumpi first speaks. Percept-1's own participant (`lk.publish_on_behalf`) carries listening sounds: play its audio, don't list it as a person.

### 10.6 Cost and privacy
- The site is public, so calls are limited: 12 calls per hour per IP (`MAX_CALLS_PER_IP`) and 60 in total, a cap on simultaneous calls (`MAX_ACTIVE_CALLS`, default 5, counting unused tokens), and a hard call length (`MAX_CALL_MINUTES`, default 5; the goodbye starts 30 s earlier).
- Keys stay in `.env` on the server. The talk card says, before the call, that audio, camera (if on) and the health data go to LiveKit and Mazed.


---

## 12. Memory, follow-ups and phone calls

Lumpi remembers what came out of a call, checks whether it happened, and calls first when the body needs it.

### 12.1 Who is "you"
No login (§1). The browser makes a random **person id** (`[A-Za-z0-9_-]{16,64}`, 128 bits) once and keeps it in `localStorage` (`lumpiPerson`). Whoever has the id can read that person's calls, so it is sent only in the `X-Lumpi-Person` header or a JSON body, never in a URL that reaches the server, and never logged.

One person is the **owner**: the id in `LUMPI_OWNER_ID` on the server. Only the owner can be phoned, on the number in `LUMPI_PHONE_NUMBER`. The site is public, so it never accepts a phone number from a visitor. The owner opens `https://…/#me=<LUMPI_OWNER_ID>` once; the browser stores the id and removes it from the address bar.

### 12.2 Store
SQLite at `LUMPI_DB` (default `<repo>/lumpi.db`, in Docker `/state/lumpi.db` on the volume `lumpi-state`, shared by `api` and `agent`). Calls and their plans are deleted after 30 days.

- **Call**: `id, person, channel (web|phone), reason, started_at, ended_at, outcome, summary, transcript`
  - `reason`: `user` (they pressed the button), `follow_up`, `short_sleep`, `drained`, `bad_day`
  - `outcome`: `running`, `done`, `no_answer`, `failed`
- **Plan**: something to do that the watch can't check, like a nap. `id, person, call_id, what, check_at, status (open|done|missed), created_at, attempts`
- **Deal**: as in §10.3, one per person, metric and day.

### 12.3 HTTP
| Call | Response |
|------|----------|
| `POST /api/talk/session` `{"deals", "person"?}` | as §10.4; with a person the call is remembered |
| `GET /api/talk/memory` | `200 {"calls": Call[], "plans": Plan[], "deals": Deal[], "can_phone": bool}` |
| `POST /api/talk/plans/{id}` `{"status": "done"\|"missed"}` | `200` the plan, `404 not_found` |
| `POST /api/talk/phone` | `202 {"call_id"}`: rings the owner now. `403 not_owner`, `503 phone_not_configured`, `429 busy` while a call to them is running, `502 livekit_unavailable` |
| `DELETE /api/talk/memory` | `204`, forgets everything about this person |

All but the first need `X-Lumpi-Person`, else `400 invalid_request`. A broken database answers `503 memory_unavailable`. In JSON a call is `{"id", "channel", "reason", "started_at", "ended_at", "outcome", "summary"}` (newest first, at most 20, `running` ones older than 30 minutes shown as `failed`) and a plan `{"id", "what", "check_at", "status", "created_at"}` (open ones first by `check_at`, then the newest 10 others). Times are ISO 8601 with offset.

### 12.4 When Lumpi calls by itself
The `api` process checks once a minute. Only the owner, only if the phone is configured.

| Reason | When |
|--------|------|
| `follow_up` | an open plan is past its `check_at` |
| `short_sleep` | slept under 5 h, or 1.5 h less than usual; from 45 min after waking up |
| `drained` | body battery under 25 |
| `bad_day` | score under 50 |

- **A fitting time:** 09:00 to 21:00 in `LUMPI_TIMEZONE` (default `Europe/Vienna`), not while the watch says asleep, not while another call is running.
- **Not a nuisance:** at most 4 calls a day that Lumpi starts. There is one health call a day, about the first reason in the table, only for data from today, and at least 3 h after the last answered call. A follow-up waits only 5 min after the last call.
- **Nobody picks up:** one more try after 20 min. After that a plan stays open for the next conversation, and a health reason is dropped for the day.

### 12.5 The phone call
`api` creates an agent dispatch for a new `lumpi-…` room; the agent dials through LiveKit SIP and starts talking once somebody answers. Job metadata: `{"deals", "expires_at", "person", "call_id", "channel", "reason", "plan_id"?}`.

Any SIP provider works (Twilio, Telnyx): `SIP_ADDRESS`, `SIP_USERNAME`, `SIP_PASSWORD`, `SIP_FROM` (the number shown to the owner), `LUMPI_PHONE_NUMBER`, all numbers in E.164 (`+43…`).

### 12.6 Agent tools for memory
- `make_plan(what, check_in_minutes)`: something the watch can't check, with the moment Lumpi asks about it (5 min to 2 days)
- `settle_plan(plan_id, done)`: the answer to "did we do it?"
- `end_call(summary)`: stores one sentence on what came out, then hangs up after the last words

Room events (§10.5) gain `{"type": "plan", "plan": Plan}` when a plan is made or settled, and `{"type": "ended", "reason": "finished"}` when Lumpi hangs up.

---

## 11. Acceptance criteria

1. `docker compose up -d --build` produces an image that serves the SPA under nginx at the live URL (no Node on the host).
2. **On load, the dashboard shows the Connect card** with an editable API key input whose tooltip hints `demo`. Typing `demo` → compiling screen → full dashboard from `/sampledata.json`. Typing anything else → error "Real API is not yet implemented" with the ability to retry.
3. Disconnect returns to the Connect card.
4. Every domain in the sample has a card; all 7 days are shown without refetching (no 30d mode exists).
5. Pet state matches `computeTamagotchi` on the sample data.
6. The dashboard works with no `/api` at all; the talk card then says voice is unavailable.
7. With keys set: one tap starts a call, Lumpi greets with a true fact from the data, and a sealed deal appears on the dashboard.
8. The agent refuses deals outside §10.2, whatever the user says.
9. Score, state and deal status match `shared/parity.json` in both Python and TypeScript.
10. A cough or "mhm" while Lumpi speaks does not cut the sentence.
11. A plan made in one call is asked about in the next, by phone for the owner once it is due.
12. No visitor can make the server ring a phone, and nobody can read another person's memory without their id.

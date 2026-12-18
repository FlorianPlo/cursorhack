# Lumpi Health — hackathon product specification

Product: **Lumpi Health** — health review dashboard + tamagotchi pet
Status: **working spec — MVP version**

**A rough day changes your pet’s expression without erasing a good week.** Lumpi Health turns seven days of watch readings into an animated companion. Its face tells you how today looks, its body shows how far you’ve come, and the charts let you check why.

[Open the demo](https://health.lumostech.org) · Enter **`demo`** in **Garmin API key** → **Connect** · [Run locally](#7-run-locally) · [Verify the math](#10-executable-acceptance-check)

**Submission scope:** A working browser app with a synthetic week, a simulated watch connection and an interactive social preview. No account, watch, real credentials or paid service required. The dashboard calculates the score, draws the pet and replays its growth locally.

## 1. The user and the product decision

For someone who wears a tracker but rarely opens the charts, “How am I doing?” is a harder question than “How many steps did I take?” We give the user three ways into the same readings:

- **Glance:** read the pet’s expression, a short line of dialogue and a score out of 100.
- **Investigate:** compare the four visible score components, then inspect individual measurements against goals and personal averages.
- **Look back:** replay the week. Even a tired day can be the day the pet evolves.

That last point is visible on Thursday in the demo. After **12,260 steps and only 4.6 hours of sleep**, Lumpi looks tired but earns enough points to become **Lumpador**. The design rewards accumulated effort without pretending the user feels great. Mood names are game feedback, not medical diagnoses.

![Lumpi Health dashboard with the pet, score breakdown and weekly health charts](.github/screenshots/dashboard.png)

## 2. Demo walkthrough and acceptance criteria

Start at `/` in a fresh tab with no saved demo connection. These checks use the [bundled sample](frontend/public/sampledata.json), so the expected results do not depend on the reviewer’s clock.

| ID | Action | Observable result |
|---|---|---|
| D1 | Open the [dashboard](https://health.lumostech.org/). Hover or focus the **?** beside the key label. | A dormant pet, **Connect your watch** and six locked metric cards appear. The hint says **Use the demo key: demo**. |
| D2 | Submit `DEMO` or an empty field. | **Real API is not yet implemented** appears inline. The field remains editable. No health data is requested. |
| D3 | Enter `demo` and select **Connect**. | Three progress steps lead to the dashboard. The header reads **Source: Garmin · data until 14:30**. The simulated connection accepts surrounding whitespace but is case-sensitive. |
| D4 | Inspect **Your pet**. | **34/100 · Sick**. Sleep **22**, Activity **12**, Heart **56**, Stress **58**. Compare the low Sleep and Activity bars with the readings below. |
| D5 | Select the pet → **Replay the week**. | The Evolution dialog plays seven days at 2.2 seconds per day, with two changes of form. **Stop** returns to today: **Lumpador**, 34 points added, 422 more until Lumperator. |
| D6 | Close the dialog, open **Squad**, then return to the dashboard and refresh. | The connected dashboard returns without another key prompt. |
| D7 | Select **Disconnect** in the header or mobile menu. | The dormant pet and connect form return. A refresh stays disconnected. |

Visual references: [before connecting](.github/screenshots/connect.png) · [dashboard](.github/screenshots/dashboard.png) · [Squad and spots](.github/screenshots/squad.png)

## 3. What the dashboard explains

The sample runs **12–18 December 2026**. “Today” means the final snapshot, not the current date. Six charts show the full week; two more cards zoom in on individual activities. There is no range selector or implied month of health history.

| Card | What to look for in the sample |
|---|---|
| Sleep | 4.1 h last night, bedtime and wake time, nightly bars against a 7 h reference line. |
| Steps | 1,040 of 8,820 steps and **No movement for 6 h**. The alert appears after more than 60 inactive minutes. |
| Heart rate | 59 bpm resting, 112 bpm maximum. Resting rate is above the other six days’ average of 53.5 bpm. |
| HRV | 34 ms overnight versus a 49.8 ms average for the other six days. |
| Stress | 46/100, labeled **Low**, with a trend and a comparison to the other days. |
| Body battery | 17 remaining, high 31, low 9, with a meter and weekly line chart. |
| Workouts | Three runs and an indoor ride, each with duration, distance, calories and average/maximum heart rate. |
| Last squat set | 75 samples over 74 seconds: 70 bpm at the start, 120 peak, 96 at the end. |

[Health cards](frontend/src/components/HealthCards.tsx) pair the charts with text and numbers. The [responsive layout](frontend/src/index.css) switches to a compact navigation menu on small screens. The [pet button and native dialog](frontend/src/components/Evolution.tsx) support keyboard use; reduced-motion preferences skip the animated form transition.

## 4. Evolution: a week in seven frames

Each day contributes its rounded score to a running total. The [SVG renderer](frontend/src/lumpi.js) changes expression and color with mood, scales the pet between thresholds and adds features as it evolves. The replay starts with the first day and ends at the same pet shown on the dashboard.

| Day | Score | Mood | Total points | Form |
|---|---:|---|---:|---|
| Sat 12 | 90 | Happy | 90 | Lump |
| Sun 13 | 63 | Tired | 153 | Lump |
| Mon 14 | 97 | Happy | 250 | **Lumpi** |
| Tue 15 | 70 | Okay | 320 | Lumpi |
| Wed 16 | 56 | Tired | 376 | Lumpi |
| Thu 17 | 68 | Tired | 444 | **Lumpador** |
| Fri 18 | 34 | Sick | 478 | Lumpador |

Thresholds are **Lump 0 → Lumpi 200 → Lumpador 380 → Lumperator 900**. The fourth form is visible but locked: even seven perfect days would yield only 700 points. Progress never decreases within a replay. The app reconstructs it from the supplied days; a rolling history would need persistent points to preserve growth across weeks.

## 5. Social preview and product boundaries

[Squad and spots](https://health.lumostech.org/squad) is available before or after connecting. The page labels its [data](frontend/src/mock/social.ts) as mock. The dashboard teaser uses the same values.

- Switch **Weekly → Monthly** to change the squad goal from **31,400/50,000 steps (63%)** to **41/80 nights (51%)**. The four-person steps leaderboard stays fixed.
- Select **Stadtpark** in the list or activate a map pin with Enter or Space. The [map and list](frontend/src/pages/Squad.tsx) highlight the same spot. Three of twelve badges are shown as collected.
- Invites, sharing, location check-ins and earning new badges are not connected to services. **Hold to talk** is disabled; the proposed Mazed voice coach is not part of the scoring or demo.

## 6. How we built it

The commit history records how the spec and product changed together:

| Decision | Implementation evidence | Effect on the demo |
|---|---|---|
| Simplify delivery | Initial full-stack proposal `e7f7f9c` → static delivery spec `efdac7c` → login removed `92e998a` | Reviewers can try the product without account setup or a running application server. |
| Match the interface to the data | Seven-day spec `348f162` → dashboard `3cebd53`; demo key spec `0be22e7` → form and hint `24a1e20` | One complete week, with a repeatable success path and a testable error path. |
| Give the pet one home | Evolution card `cc5606c` → evolved pet and replay dialog `faba96a` | The pet the user sees first is the one they grew. History is one click away. |
| Build from source | Multi-stage Docker build `bbb3400` | Deployment builds the checked-in frontend instead of relying on a separately committed bundle. |

## 7. Run locally

From the repository root, choose either path. Neither requires Garmin credentials or an environment file.

**Docker Compose** — builds the app and serves it with nginx at [127.0.0.1:4780](http://127.0.0.1:4780):

```sh
docker compose -f compose.local.yaml up -d --build
# After review:
docker compose -f compose.local.yaml down
```

**Node 22.18+ and npm** — install from the lockfile, lint, type-check, build and start [Vite on port 4791](http://127.0.0.1:4791):

```sh
cd frontend
npm ci
npm run lint
npm run build
npm run dev
```

The [Dockerfile](Dockerfile) builds `site/dist` with Node 22 and copies it into nginx. The [nginx fallback](config/default.conf) serves the SPA on direct visits to `/squad`. Use [local Compose](compose.local.yaml) for review; [production Compose](compose.yaml) expects an external `pangolin` network.

## 8. Architecture and data boundaries

- **UI:** [React 18 and TypeScript](frontend/package.json), [React Router](frontend/src/App.tsx), plain CSS, [Chart.js](frontend/src/components/MetricChart.tsx) and custom SVG. The [dashboard](frontend/src/pages/Dashboard.tsx) handles loading, connection, error and ready states.
- **Data:** [The browser adapter](frontend/src/api.ts) checks the key locally. It simulates a two-second sync, then requests `GET /sampledata.json` from the same origin. The last progress step waits for the data and score. Concurrent readers share the request and reuse the payload in memory.
- **Contract:** [HealthPayload](frontend/src/types.ts) contains `today`, chronological `days` ending with today, `workouts` and `squat_hr` pairs of `[second, bpm]`. The header uses the sample’s timestamp. The Garmin label represents the simulated provider; the JSON declares `source: "synthetic"`.
- **Storage:** `sessionStorage.demoConnection` holds provider, status and timestamp. The app neither transmits nor persists the entered key. Disconnect removes the record and clears cached data. The JSON is public; the form is a demo interaction, not access control. **Use only `demo`, never a real secret.**
- **Separate experiments:** [Garmin export](garmin_pull.py), [Web Bluetooth heart rate](live_hr.js) and the [standalone pet](lumpi.html) explore acquisition and rendering outside the SPA. The deployed dashboard does not run them or require Python, Bluetooth, a database or an `/api` server.

## 9. Scoring contract

[computeTamagotchi](frontend/src/score.ts) clamps each component to 0–100, applies the weights below and rounds the sum once. For each scored day, the baseline is the mean of the **other six dates** in the sample. During replay this includes later dates: the comparison is retrospective.

| Component | Weight | Before clamping |
|---|---:|---|
| Sleep | 35% | `20 × (sleep_hours − 3)` |
| Activity | 25% | `100 × steps / step_goal` |
| Heart | 20% | `100 − 8 × max(0, resting_hr − mean_resting_hr)` |
| Stress | 15% | `2 × (75 − stress_avg)` |
| HRV | 5% | `100 × hrv / mean_hrv` |

The pet card rounds the first four bars separately. HRV contributes to the total and has its own chart. Sleep earns full points at **8 h**; the chart’s **7 h** line is a separate visual reference. Body battery, workouts and the squat trace provide context without adding points.

**Happy** ≥ 85 · **Okay** 70–84 · **Tired** 50–69 · **Sick** < 50. If the time in `today.data_until` falls between bedtime (inclusive) and waking (exclusive), **Asleep** overrides the mood without changing the score. This also handles sleep across midnight.

The dashboard passes this scorer into `grow()` for every replay day and uses today’s displayed mood for the last frame. Calling `grow(days)` without that callback uses the standalone prototype’s different scoring rules.

## 10. Executable acceptance check

Run from the **repository root** with Node 22.18+; no package install, browser or network required. This checks the actual app modules against the sample, then changes only sleep duration to show that the result responds to the input.

```sh
node --experimental-strip-types --input-type=module <<'JS'
import assert from 'node:assert/strict'
import data from './frontend/public/sampledata.json' with { type: 'json' }
import { computeTamagotchi } from './frontend/src/score.ts'
import { grow, STAGES } from './frontend/src/lumpi.js'

const score = today => computeTamagotchi({ ...data, today })
const pet = score(data.today)
assert.deepEqual([pet.score, pet.state], [34, 'sick'])
assert.deepEqual(pet.sub_scores, { sleep: 22, activity: 12, heart: 56, stress: 58 })
const log = grow(data.days, day => score(day).score)
assert.deepEqual(log.map(d => d.points), [90, 153, 250, 320, 376, 444, 478])
assert.deepEqual(log.map(d => d.stage), [0, 0, 1, 1, 1, 2, 2])
assert.equal(STAGES[log.at(-1).stage].name, 'Lumpador')
const rested = score({ ...data.today, sleep_hours: 8 })
assert.deepEqual([rested.score, rested.state], [61, 'tired'])
console.log('PASS: daily score, seven-day growth, two evolutions and sleep response')
JS
```

---

## 11. Voice coach (Mazed Percept-1)

The pet is the agent's body: you talk to **Lumpi**, it knows your data, and it negotiates. "I'll let you sleep in on Saturday if you walk 6,000 steps today."

### 11.1 Behaviour
- Percept-1 runs as `mazed.realtime.RealtimeModel` inside a LiveKit `AgentSession`. No STT, TTS, VAD or turn detector. Full duplex, so there is no push-to-talk: one tap starts the call, one tap ends it.
- **Lumpi is you, not a character.** It speaks as the user's own body: "I'm drained, I only got 4.1 hours. Let's lie down for 20 minutes at two." No pet talk, no role play, no jokes about toes or wobbling. "I" is the state of the body, "we" is what to do about it.
- **Proactive and concrete.** It leads: what is wrong, one action, a time. It does not ask "how are you feeling?" or "what would you like to do?".
- **Short.** One or two sentences per turn, a whole call in about a minute. Once a plan is agreed it repeats the plan in one sentence and hangs up itself (`end_call`).
- **Noise does not stop it.** A cough, "mhm" or a door never cuts a sentence. Percept-1 alone decides when somebody really wants the floor.
- **Vision:** the user can turn the camera on in the browser. Off by default.
- **Never invents numbers.** Every figure comes from a tool or from the opening fact.
- **Not a doctor:** no diagnosis, no medication advice. Chest pain, fainting, trouble breathing or thoughts of self-harm end everything else: it tells the user to call emergency services (112 in Europe) now.

### 11.2 Bargaining
The model does the talking; code owns the limits. For each metric the data gives an **opening** ask, a **floor** Lumpi will not go below and a **cap** it will not go above, so it can be talked down but never into something useless or unhealthy.

| Metric | Opening | Floor | Cap |
|--------|---------|-------|-----|
| `steps` | step goal | 60% of goal (50% if body battery < 25), and at least 1,000 more than now if the deal is for today | 150% of goal, 100% when run down |
| `sleep_hours` | 8 | average of the days + 0.5, kept within 6 to 7 | 10 |
| `bedtime` | average bedtime − 90 min | average − 30 min (latest accepted) | 21:00 (earliest accepted) |
| `workout_minutes` | 30 | 10 | 60 |

No steps deal for today once the goal is met or the data has reached 21:00: Lumpi offers tomorrow instead.

Run-down rule: with body battery < 25 or under 5 h of sleep, the `steps` cap drops to the goal and `workout_minutes` becomes opening 15, floor 10, cap 20, easy effort only. Steps round to 100, bedtimes to 5 min. If a floor would pass its opening, the opening moves up to the floor; a cap is never easier than the opening. Without the data a range is built on (step goal, sleep, bedtime), Lumpi declines that deal.

### 11.3 Deal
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

### 11.4 HTTP (`api`, behind nginx at `/api`)
| Call | Response |
|------|----------|
| `GET /api/talk/status` | `200 {"available": bool, "max_minutes": number}` |
| `POST /api/talk/session` with `{"deals": Deal[]}` (0 to 10, optional) | `201 {"server_url", "participant_token", "room_name", "max_minutes"}` |

Errors are `{"error": code, "message": text for the user}`: `400 invalid_request`, `413 too_large`, `429 rate_limited`, `429 busy` (call cap reached), `502 livekit_unavailable`, `503 not_configured`. The token is valid for one random room, may publish microphone and camera only, may not publish data, and dispatches the `lumpi` agent with the validated deals and an expiry time as metadata. The agent refuses to start after that time, so a token can't be reused for more calls.

### 11.5 In the room
- Agent → browser events: LiveKit text stream, topic `lumpi.event`, one JSON object each:
  - `{"type": "deal", "deal": Deal}`: a sealed deal
  - `{"type": "focus", "section": id}`: Lumpi is talking about this card. `id` is one of `sleep`, `steps`, `heart`, `hrv`, `stress`, `body-battery`, `workouts`, `squat`
  - `{"type": "error", "code": "voice_unavailable"}`: Percept-1 could not start or dropped out, or the health data can't be read
  - `{"type": "ended", "reason": "time_limit"}`
- A network dropout loses the rest of the sentence Percept-1 is saying. The agent then asks for that sentence again, at most once every 10 s.
- Transcripts: standard `lk.transcription` text streams. Agent state: `lk.agent.state` attribute; it says `listening` before Percept-1 has joined, so the call counts as live only once Lumpi first speaks. Percept-1's own participant (`lk.publish_on_behalf`) carries listening sounds: play its audio, don't list it as a person.

### 11.6 Cost and privacy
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
- **Deal**: as in §11.3, one per person, metric and day.

### 12.3 HTTP
| Call | Response |
|------|----------|
| `POST /api/talk/session` `{"deals", "person"?}` | as §11.4; with a person the call is remembered |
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

Room events (§11.5) gain `{"type": "plan", "plan": Plan}` when a plan is made or settled, and `{"type": "ended", "reason": "finished"}` when Lumpi hangs up.

---

## 13. Acceptance criteria (voice coach)

1. `docker compose up -d --build` produces an image that serves the SPA under nginx at the live URL (no Node on the host).
2. **On load, the dashboard shows the Connect card** with an editable API key input whose tooltip hints `demo`. Typing `demo` → compiling screen → full dashboard from `/sampledata.json`. Typing anything else → error "Real API is not yet implemented" with the ability to retry.
3. Disconnect returns to the Connect card.
4. Every domain in the sample has a card; all 7 days are shown without refetching (no 30d mode exists).
5. Pet state matches `computeTamagotchi` on the sample data.
6. The dashboard works with no `/api` at all; the talk card then says voice is unavailable.
7. With keys set: one tap starts a call, Lumpi greets with a true fact from the data, and a sealed deal appears on the dashboard.
8. The agent refuses deals outside §11.2, whatever the user says.
9. Score, state and deal status match `shared/parity.json` in both Python and TypeScript.
10. A cough or "mhm" while Lumpi speaks does not cut the sentence.
11. A plan made in one call is asked about in the next, by phone for the owner once it is due.
12. No visitor can make the server ring a phone, and nobody can read another person's memory without their id.

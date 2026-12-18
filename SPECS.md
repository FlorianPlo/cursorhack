# Project SPECS — Lumpi Health

> Product: **Lumpi Health** — health review dashboard + tamagotchi pet  
> Status: **working spec — MVP version** (branch `dev`)  
> Deploy model: multi-stage Docker image (Node builds the Vite SPA → nginx serves it). Live: https://health.lumostech.org.

---

## 1. Product in one sentence

**Lumpi Health** is a plug-and-play health review service: open the dashboard and it just works — including a **tamagotchi (Lumpi) that visually reflects your current health state** — plus an AI health-review agent (planned, via Mazed) shows you what your watch data actually means.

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
- Static SPA: Vite/React built inside Docker, served by nginx (no Node/npm on the host, no FastAPI in the live deploy).
- Frontend dashboard that presents **everything** the health dataset provides, in a box/card layout, responsive (desktop fully visible, mobile stacks + hamburger).
- A **tamagotchi** whose appearance is **deterministic** from the health data: the daily score sets its **mood**, the points collected over all days set its **evolution form** (§8). No chat, no sound.
- Demo flow (MVP): user types the API key `demo` in the connect card → brief compiling screen → full dashboard served from `/sampledata.json`, exactly as if a watch were connected.
- Any API key other than `demo` → error message that the real API is not yet implemented.
- The API key field is a normal editable input with a **tooltip** indicating that the key should be `demo`.
- Clean seams for future work: real Garmin API, accounts, Mazed AI agent, a real backend.

### Non-goals (out of current cut)
- **Any form of login or authentication whatsoever** (no pages, fields, tokens, sessions, OAuth, accounts — see banner above).
- Real Garmin API / OAuth2.
- Account creation / multi-user.
- Mazed AI agent (planned).
- Server-side auth, SQLite, or any `/api` on the live site.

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
| 7 | Real Garmin / accounts / Mazed | ❌ (later) |

---

## 4. Architecture (current)

```
┌──────── docker image (multi-stage) ────────┐
│  build:  node  →  npm ci && npm run build   │
│  runtime: nginx → /var/www/dist (SPA+JSON) │
└────────────────────────────────────────────┘
        ▲
        │ same-origin fetch (after connect)
┌───────┴────────┐
│ Browser         │  React SPA
│ sessionStorage  │  connection status
│ computeTamagotchi│ in src/score.ts
└────────────────┘
```

**Prod host never installs Node/npm.** `docker compose up -d --build` runs the build stage inside Docker, then starts nginx with the baked-in `site/dist` output.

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
| Hosting | Docker: Node build stage + nginx runtime (e.g. https://health.lumostech.org) |

### Repo layout

```
lumpi-health/   # repo may still be named cursorhack on the host
├── SPECS.md
├── README.md
├── Dockerfile               # multi-stage: npm build → nginx
├── compose.yaml             # prod: build image, join Pangolin network
├── compose.local.yaml       # optional local smoke test on :4780
├── config/default.conf      # baked into the image
├── uploadToProd.sh          # git pull && docker compose up -d --build
├── lumpi.html               # standalone Lumpi demo page
├── live_hr.html / live_hr.js
├── garmin_pull.py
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

## 10. Planned — Mazed AI (not built)

Health-review agent via Mazed; chat/voice next to the pet. Data contract remains the health payload the dashboard already uses.

---

## 11. Acceptance criteria

1. `docker compose up -d --build` produces an image that serves the SPA under nginx at the live URL (no Node on the host).
2. **On load, the dashboard shows the Connect card** with an editable API key input whose tooltip hints `demo`. Typing `demo` → compiling screen → full dashboard from `/sampledata.json`. Typing anything else → error "Real API is not yet implemented" with the ability to retry.
3. Disconnect returns to the Connect card.
4. Every domain in the sample has a card; all 7 days are shown without refetching (no 30d mode exists).
5. Pet state matches `computeTamagotchi` on the sample data.
6. No `/api` dependency on the live site.

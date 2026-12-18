# Project SPECS — Health Review Agent + Smartwatch Dashboard

> Status: **working spec** (branch `dev`)
> Hackathon: started 12:00, submission 18:00 (same day). 4 developers. One of them owns server hosting.
> Deploy model: public git repo → clone on server → `docker build` → `docker run` → live demo URL.

---

## 1. Product in one sentence

A plug-and-play health review service: paste your smartwatch API key, and a dashboard — including a **tamagotchi that visually reflects your current health state** — plus an AI health-review agent (planned, via Mazed) shows you what your watch data actually means.

**Target user:** people who own a health-tracking watch, get data they never interpret, and want a service that "just works" once you connect the API key.

**Judging context (informal):** "used Mazed" + "built a cool thing". No formal criteria. The demo must look like a real product even though the MVP runs on local data (see §9, §13).

---

## 2. Goals / Non-goals

### Goals
- Full-stack, Dockerized product: one image, buildable from the public repo, running on a single server.
- Frontend dashboard that presents **everything** the health dataset provides, in a box/card layout, responsive (desktop fully visible, mobile stacks + hamburger).
- A **tamagotchi** whose appearance is **deterministic** from the user's current health (composite score). No evolution, no chat, no sound.
- An honest architecture: data is **fetched once** through a health-provider abstraction (simulated API call with loading state), then persisted to SQLite. Nothing hard-coded into the UI.
- A single **demo user** with public login data, pre-seeded with de-personalized data derived from a real Garmin API export.
- Clean, clearly-marked seams for the future work: real Garmin API, account creation, Mazed AI agent.

### Non-goals (out of MVP)
- Real Garmin API integration (OAuth2). Final scope, not in the 18:00 build.
- Account creation / signup. Demo user only.
- Mazed AI agent integration (bargaining health agent, voice/audio). Planned, not in the 18:00 build.
- Multi-user data, real-time updates, mid-session tamagotchi changes, mobile push, i18n, theming beyond one minimal theme.

---

## 3. MVP cut — what ships by 18:00

| # | Feature | In MVP |
|---|---------|--------|
| 1 | Login page, single pre-seeded demo user, public credentials | ✅ |
| 2 | "Connect your watch" box with API-key field → simulated fetch (loading screen) → data lands in SQLite | ✅ |
| 3 | Single-page dashboard: boxes/cards presenting every dataset domain | ✅ |
| 4 | Charts (hover tooltips) + range toggle (e.g. 7d / 30d, if dataset supports) | ✅ |
| 5 | Tamagotchi: deterministic state from composite health score | ✅ |
| 6 | Docker: one image, multi-stage build (Vite/React build → FastAPI serve), SQLite in a volume | ✅ |
| 7 | Deploy: clone repo on server → build → run → live URL | ✅ |
| 8 | Real Garmin OAuth integration | ❌ (final scope) |
| 9 | Account creation / multiple users | ❌ (final scope) |
| 10 | Mazed AI agent (bargaining health coach, voice) | ❌ (planned) |

---

## 4. Architecture

```
┌────────────────────────────── Docker container (1) ──────────────────────────────┐
│                                                                                  │
│  ┌──────────────┐        static files (built by Vite/React, multi-stage)         │
│  │ FastAPI      │ ◄──────────────────────────────────────────                     │
│  │  (uvicorn)   │                                                                   │
│  │              │ ──► GET /api/* (JSON)                                             │
│  └──────┬───────┘                                                                   │
│         │ sqlite3 (file in /data volume)                                          │
│         ▼                                                                         │
│  ┌──────────────────────────┐                                                      │
│  │ SQLite                   │  users / sessions / connections / health data       │
│  └──────────────────────────┘                                                      │
│         ▲                                                                          │
│         │ fetch-once (simulated latency, normalized)                              │
│  ┌──────┴───────────────────────────────────────┐                                │
│  │ HealthProvider (abstraction)                  │                                │
│  │  ├─ LocalGarminProvider   (MVP: reads the     │                                │
│  │  │   de-personalized export, pretends to      │                                │
│  │  │   call the Garmin API)                     │                                │
│  │  └─ GarminApiProvider     (final scope: real  │                                │
│  │      OAuth2 + Health API; not built yet)      │                                │
│  └──────────────────────────────────────────────┘                                │
└──────────────────────────────────────────────────────────────────────────────────┘
        ▲
        │ HTTP (login, connect, dashboard JSON)
┌───────┴────────┐
│ Browser         │  React SPA (Vite static build: charts, tamagotchi, connect
│ (React app)    │  flow, fetch calls) — served by FastAPI itself from /
└────────────────┘
```

### 4.1 Components

1. **FastAPI backend** — auth, connections, health data, tamagotchi score. Serves the built React static files at `/` and the API under `/api`.
2. **SQLite** — single file, in a named Docker volume (e.g. `/data/health.db`). Stores users, sessions, API-key connections, and the fetched health data.
3. **HealthProvider abstraction** — the seam that makes the demo honest. Interface: `connect(api_key) → fetch() → normalized records`. MVP implementation `LocalGarminProvider` reads the de-personalized export from disk, applies a small artificial delay (so the frontend's loading state is real), normalizes into the internal schema, and writes to SQLite. `GarminApiProvider` is the final-scope implementation behind the same interface.
4. **React SPA frontend** — Vite build → static files. Two client-side routes: `/login` and `/` (dashboard, single page). All data via `fetch` to `/api`; component state drives the non-deterministic UI (loading/compiling, connect flow, range toggles).
5. **Tamagotchi widget** — frontend component; state comes from `GET /api/tamagotchi` (computed backend-side from stored data, so the rule is in one place).

### 4.2 Data flow (MVP)

1. Demo user logs in → session cookie (httpOnly) set.
2. Dashboard loads → `GET /api/connections` → status `idle` → UI shows "Connect your watch" box with API-key field.
3. User pastes key → `POST /api/connections/garmin` → backend runs `LocalGarminProvider.fetch()` (simulated latency) → normalized data written to SQLite → status `connected`.
4. Frontend shows a **loading/compiling screen** during step 3, then requests `GET /api/health?range=…` and `GET /api/tamagotchi` → renders dashboard + tamagotchi.
5. Data is fetched **once**; afterwards the dashboard reads from SQLite. No polling, no refresh loop.

---

## 5. Tech stack

| Layer | Choice |
|-------|--------|
| Backend | Python 3.12, **FastAPI**, uvicorn |
| DB | **SQLite** (stdlib `sqlite3` or SQLAlchemy — builder's choice), file in `/data` volume |
| Frontend | **React 18** SPA built with **Vite** (static output, client-side routing) |
| Charts | Chart.js (via `react-chartjs-2` or plain canvas) — *assumption, see §16* |
| Styling | Minimal plain CSS (grid boxes). Theme: minimal, easy to reskin later |
| Container | One Dockerfile, multi-stage: `node:20-alpine` builds React (Vite) → `python:3.12-slim` runs uvicorn serving API + static |
| Deploy | Public repo → clone on server → `docker build -t cursorhack .` → `docker run -p 8080:8080 -v cursorhack-data:/data` |

### Repo layout (proposed)

```
cursorhack/
├── SPECS.md
├── README.md            # incl. demo login + one-paragraph deploy instructions
├── Dockerfile
├── .dockerignore
├── data/
│   └── garmin_export_sample.json   # de-personalized, derived from a real Garmin export
├── backend/
│   ├── app/
│   │   ├── main.py          # FastAPI app, mounts static, routers
│   │   ├── db.py            # sqlite init + seed (idempotent)
│   │   ├── auth.py
│   │   ├── connections.py
│   │   ├── health.py        # /api/health, /api/tamagotchi
│   │   └── providers/
│   │       ├── base.py      # HealthProvider interface + normalization
│   │       └── local_garmin.py
│   └── requirements.txt
└── frontend/               # Vite + React project
    ├── package.json
    ├── vite.config.ts
    └── src/
        ├── main.tsx
        ├── pages/ (Login.tsx, Dashboard.tsx)
        └── components/ (Tamagotchi.tsx, HealthBox.tsx, MetricChart.tsx, ConnectBox.tsx)
```

---

## 6. Data model (SQLite)

Fixed core tables:

```sql
users(id INTEGER PK, username TEXT UNIQUE, password_hash TEXT, is_demo INTEGER, created_at TEXT)
sessions(token TEXT PK, user_id INTEGER FK, created_at TEXT, expires_at TEXT)
connections(id INTEGER PK, user_id INTEGER FK, provider TEXT,          -- 'garmin'
            api_key TEXT,                 -- stored plaintext (acknowledged: hackathon)
            status TEXT,                  -- 'idle' | 'fetching' | 'connected'
            last_fetched_at TEXT)
```

Health data — normalized long format so the schema does not depend on the exact export fields:

```sql
health_records(
  id INTEGER PK,
  user_id INTEGER FK,
  domain TEXT,     -- e.g. 'sleep' | 'heart_rate' | 'steps' | 'stress' | 'vo2max' | 'hrv' | 'weight' | 'workouts' …
  metric TEXT,     -- e.g. 'duration_min' | 'deep_min' | 'resting_bpm' | 'avg_bpm' …
  value REAL,
  unit TEXT,
  ts TEXT)        -- ISO timestamp of the measurement/record
```

> ⚠️ **The export is the source of truth for domains/metrics.** The `domain`/`metric` values are defined when `LocalGarminProvider` maps the de-personalized export into `health_records`. Expected domains from a typical Garmin export: sleep (duration, deep/light/rem/awake), resting & average/min/max heart rate, HRV, stress, steps, active calories, VO2 max, training readiness / body battery, weight, workouts. **Confirm against the actual sample before building the dashboard boxes — every domain in the dataset gets a box.**

---

## 7. API design (all under `/api`, JSON)

| Method | Path | Purpose |
|--------|------|---------|
| `POST` | `/api/auth/login` | `{username, password}` → httpOnly session cookie |
| `POST` | `/api/auth/logout` | kill session |
| `GET` | `/api/me` | current user, connection status |
| `POST` | `/api/connections/garmin` | `{api_key}` → triggers fetch-once via provider (simulated latency), returns status; frontend shows loading screen meanwhile |
| `GET` | `/api/connections` | `idle` / `fetching` / `connected` |
| `GET` | `/api/health?range=7d\|30d` | all health records for the range, grouped by domain (payload shape follows §6) |
| `GET` | `/api/tamagotchi` | `{score: 0–100, state: "happy"\|"okay"\|"tired"\|"sick"\|"asleep"}` |

Conventions: auth via session cookie on every `/api/*` except login; 401 → frontend bounces to `/login`; no CORS needed (same origin).

---

## 8. Frontend

### 8.1 Routes
- `/login` — minimal centered box: username, password, "Demo login" hint (public credentials shown).
- `/` — the **single-page dashboard** (the "a bit interactive" scope below).

### 8.2 Dashboard layout
- **Boxes/cards** grid (CSS grid, `auto-fit minmax`).
- **Desktop:** whole dashboard visible, no scroll-jumps.
- **Mobile:** boxes stack vertically; **hamburger menu** appears (saves horizontal space) → slim nav: section anchors + logout.
- One box per dataset domain + special boxes:
  - **Tamagotchi box** (prominent, first on the page) — character + its current state.
  - **Connect-your-watch box** — visible while connection `idle`; shows API-key field; after connect, replaced by a small "source: Garmin • fetched <time>" badge.
  - **Loading/compiling state** — while `POST /api/connections/garmin` is in flight, the dashboard shows a "compiling your health data…" state (real latency from the provider).
- **A bit interactive (scope):** chart hover tooltips, a range toggle (7d/30d — if the dataset range supports it), subtle hover states on boxes. No tabs, no drawers, no more.

### 8.3 Chart per domain
One chart per domain box (line for time-series metrics, bars for daily aggregates, etc.). Data from `GET /api/health`. Every domain in the dataset must be visible — dashboard completeness is a demo criterion.

### 8.4 Tamagotchi component
- 2D, **a little adorable** (simple SVG/emoji-based character, subtle CSS idle animation — no external animation lib, no sound).
- **Deterministic** — appearance is a pure function of the health state from `GET /api/tamagotchi`. No randomness, no evolution, no mid-session changes (dashboard generated from fetched data; state is stable for the session).

---

## 9. Tamagotchi rules (backend-computed)

**Composite health score, 0–100** (deterministic; weights adjustable in one constant in `health.py`):

| Domain | Weight |
|--------|--------|
| Sleep (duration + quality) | 35% |
| Activity (steps/movement) | 25% |
| Heart rate (resting HR trend) | 20% |
| Stress | 15% |
| Other available (HRV, VO2max, readiness, …) | 5% (redistributed if absent) |

Each domain maps to a 0–100 sub-score (normalized against its healthy band, derived from the data itself); the score is the weighted sum. **Final per-domain formulas are tuned at build time against the real dataset** — the contract is: `0 ≤ score ≤ 100`, higher = healthier, deterministic.

**States (deterministic mapping):**

| Condition | State |
|-----------|-------|
| data indicates the user is currently in a sleep window | `asleep` |
| score ≥ 85 | `happy` |
| 70–84 | `okay` |
| 50–69 | `tired` |
| < 50 | `sick` |

No death/decay, no resurrection — look is a function of current health, period.

---

## 10. Demo user & demo data

- **Demo user:** single, pre-seeded by an idempotent seed step at container startup (creates user if absent).
  - Login data: **public** — shown on the login page and in `README.md`. (Suggested: `demo@cursorhack.dev` / `demo1234` — *assumption, change freely.*)
  - Password stored as a bcrypt hash.
- **Demo data:** a de-personalized dataset derived from a real Garmin API export, stored in the repo (`data/garmin_export_sample.json` — path/format flexible). Created by the team from the export; strip/replace any personal identifiers.
- **Honesty rule:** the frontend never sees the file directly. It goes through `LocalGarminProvider` → simulated API call (small artificial delay) → SQLite → API → UI. The demo must be indistinguishable from "we connected an API key to a real provider".
- The demo user should *feel* like a person: data from the export is real-shape (sleep patterns, HR trends), so the tamagotchi lands in a believable state and the dashboard tells a story.

---

## 11. Security (hackathon-grade, documented honestly)

- Passwords: bcrypt hash (single demo user, but the code path is the real one).
- Sessions: random token, **httpOnly + SameSite=Lax cookie**, 24h expiry.
- API keys: stored **plaintext** in SQLite — explicitly accepted for hackathon scope; a note in the spec/README that production would encrypt at rest.
- Data exposure: health data reaches the user **only** through the authenticated dashboard API. No raw file endpoints, no debug endpoints in prod build.
- No account creation, no email, no rate limiting (out of MVP scope, stated as such).

---

## 12. Docker & deployment

**One image, multi-stage:**
1. `node:20-alpine` — install React deps, `vite build` → static output.
2. `python:3.12-slim` — install backend deps, copy app + built static from stage 1.
3. Entrypoint: idempotent seed (demo user + data only if DB empty) → uvicorn on **port 8080**.

**Server steps (hosting person):**
```bash
git clone https://github.com/<org>/cursorhack.git
cd cursorhack
docker build -t cursorhack .
docker run -d --name cursorhack -p 8080:8080 -v cursorhack-data:/data cursorhack
```
→ live URL: `http://<server>:8080` (demo login in README). SQLite persists in the `cursorhack-data` volume.

---

## 13. Planned — Mazed AI integration (not in the 18:00 build)

> Keep this in mind during planning; it is the "used Mazed" story for judging.

- **What mazed.ai is:** a multimodal AI **harness** — it connects to LLM providers (e.g. OpenAI) for the LLM part and provides the multimodal layer (voice/audio input & output). LLM configuration lives in the Mazed API.
- **The agent:** a health-review agent that **bargains with the user** — it reads the health data, proposes compromises ("I'll let you sleep in, you hit 8k steps"), and negotiates a deal that actually improves health. Personality/coaching voice: to be decided.
- **Integration seams (already implied by this spec):**
  - Backend: an agent endpoint (e.g. `POST /api/agent`) that receives the current health payload and talks to the Mazed API (LLM configured there; voice/audio handled by the harness).
  - Frontend: a chat/voice widget on the dashboard next to the tamagotchi (the tamagotchi is the natural *body* of the agent — possible future link: agent mood = tamagotchi state).
  - Data contract: the agent consumes exactly what the dashboard consumes (`/api/health` payload), so no new data plumbing is needed.

---

## 14. Final scope (post-hackathon product) — tracked, not built

1. **Real Garmin integration:** `GarminApiProvider` implementing the same `HealthProvider` interface. Note: Garmin Health API is **OAuth2** (client id/secret + user authorization), not a single paste-able key — the "API key" UX will need to become a connect/authorize flow (or be framed per-provider: some providers use keys, Garmin uses OAuth).
2. **Account creation:** signup + login for real users, multiple users, each with their own connections/data (schema already supports it: `users` + `user_id` FKs on connections/records).
3. **Mazed agent** (§13).
4. Additional sources behind the same provider abstraction (Fitbit, Apple, Oura, …) — future.

---

## 15. Acceptance criteria (MVP done = all of these true)

1. Cloning the repo and running the documented Docker commands produces a live site on :8080 on a clean server.
2. Login page works with the public demo credentials; wrong credentials → 401/error.
3. After login, dashboard shows the "Connect your watch" box; pasting the demo API key shows the loading/compiling state, then the full dashboard.
4. Dashboard contains a box for **every** domain in the de-personalized dataset, with charts, hover tooltips, and a working range toggle.
5. Tamagotchi renders in a state consistent with the score (verify: recompute score by hand from the data → same state).
6. No personal data from the real export remains anywhere in the repo (de-personalization checked).
7. No hard-coded health numbers in the frontend — all displayed data comes from `/api/*`.
8. README has: demo login, build/run steps, one-paragraph product pitch.

---

## 16. Assumptions (decided by the spec writer — veto any of these)

| # | Assumption |
|---|-----------|
| A1 | No account creation in MVP; exactly one demo user (per "we skip this part"). Account creation moves to final scope §14. |
| A2 | "Connect your watch" API-key box **is** in the MVP (the plug-and-play moment) and triggers the simulated fetch + loading screen. |
| A3 | Charts: Chart.js. Tamagotchi: simple SVG/emoji character + CSS idle animation, no animation library. Frontend = React 18 + Vite SPA (replaces Astro — the dashboard is a live, stateful app, not a content site). |
| A4 | Demo login: `demo@cursorhack.dev` / `demo1234` (public). Port 8080. |
| A5 | "A bit interactive" = chart tooltips + range toggle + hover states. Nothing more. |
| A6 | Mazed section stays *planned* (not built); the LLM is configured via the Mazed API, and voice/audio come from the harness — confirmed understanding, no action in MVP. |
| A7 | Dataset field list is pending: §6 schema is format-agnostic on purpose; the actual export defines domains/metrics before the dashboard boxes are built. |
| A8 | Frontend is a static Vite build (no Node/SSR server in prod); FastAPI serves the static bundle + API. SPA client-side routes: `/login`, `/`. |
| A9 | No milestone/timeline plan in this spec (per owner: don't worry about it). The 12:00–18:00 window and 4-dev split are the only time constraint. |
| A10 | One single page for the dashboard (no multi-route views); "single page" = one page, many boxes. |

# Project SPECS — Health Review Agent + Smartwatch Dashboard

> Status: **working spec** (branch `dev`)
> Hackathon: started 12:00, submission 18:00 (same day). 4 developers. One of them owns server hosting.
> Deploy model: public git repo → clone on server → `docker compose up` → live demo URL.

---

## 1. Product in one sentence

A health dashboard: open it and a dashboard — including a **tamagotchi that visually reflects your current health state** — plus an AI health-review agent (planned, via Mazed) shows you what your watch data actually means.

**Target user:** people who own a health-tracking watch, get data they never interpret, and want a service that "just works" once it loads.

**Judging context (informal):** "used Mazed" + "built a cool thing". No formal criteria. The demo must look like a real product even though the MVP is served from a fixed sample dataset (see §9, §13).

---

## 2. Goals / Non-goals

### Goals
- Dockerized product: **one nginx container** (compose file), serving the built frontend and the data JSON. No application server, no database.
- Frontend dashboard that presents **everything** the health dataset provides, in a box/card layout, responsive (desktop fully visible, mobile stacks + hamburger).
- A **tamagotchi** whose appearance is **deterministic** from the health data: the daily score sets its **mood**, the points collected over all days set its **evolution form** (§9). No chat, no sound.
- An honest architecture: all displayed data comes from a **single JSON data call** to `https://health.lumostech.org/sampledata.json` (served same-origin by nginx, see §4). Nothing hard-coded into the UI.
- Clean, clearly-marked seams for the future work: real Garmin API, account creation, Mazed AI agent.

### Non-goals (out of MVP)
- Real Garmin API integration (OAuth2). Final scope, not in the 18:00 build.
- Account creation / signup / login. No users at all in MVP.
- Mazed AI agent integration (bargaining health agent, voice/audio). Planned, not in the 18:00 build.
- Backend application server (no FastAPI), database, persistence, real-time updates, mobile push, i18n, theming beyond one minimal theme.

---

## 3. MVP cut — what ships by 18:00

| # | Feature | In MVP |
|---|---------|--------|
| 1 | Single-page dashboard: boxes/cards presenting every dataset domain | ✅ |
| 2 | Data: single JSON fetched from `https://health.lumostech.org/sampledata.json` (via nginx), loading state during fetch | ✅ |
| 3 | Charts (hover tooltips) + range toggle (e.g. 7d / 30d, if dataset supports) | ✅ |
| 4 | Tamagotchi: deterministic mood + evolution form from the health data (computed frontend-side) | ✅ |
| 5 | Docker: compose file with nginx serving the built frontend + the data JSON | ✅ |
| 6 | Deploy: clone repo on server → `docker compose up -d` → live URL | ✅ |
| 7 | Real Garmin integration | ❌ (final scope) |
| 8 | Account creation / login | ❌ (final scope) |
| 9 | Mazed AI agent (bargaining health coach, voice) | ❌ (planned) |

---

## 4. Architecture

```
┌────────────────────────────── Docker container (1) ──────────────────────────────┐
│                                                                                  │
│  ┌──────────────────────────────────────────────────────────────┐                 │
│  │ nginx                                                         │                 │
│  │                                                              │                 │
│  │  /                → static build (index.html + assets),      │                 │
│  │                     shipped in repo (site/dist)               │                 │
│  │  /sampledata.json → the data JSON, served from the same       │                 │
│  │                     dist dir ⇒ https://health.lumostech.org/  │                 │
│  │                     sampledata.json                           │                 │
│  └──────────────────────────────────────────────────────────────┘                 │
└──────────────────────────────────────────────────────────────────────────────────┘
        ▲
        │ HTTP (same origin)
┌───────┴────────┐
│ Browser         │  React SPA (static build: charts, tamagotchi, range toggle).
│ (React app)    │  One data call: GET /sampledata.json
                 │  (= https://health.lumostech.org/sampledata.json)
                 │  → everything on screen.
└────────────────┘
```

### 4.1 Components

1. **nginx** — the only server (`compose.yaml`, one service). Serves the static frontend at `/` and the data JSON at `/sampledata.json` from the same `site/dist` directory. The live host is `health.lumostech.org` (behind Pangolin, TLS terminated upstream), so the data call is exactly `https://health.lumostech.org/sampledata.json` — same origin, no CORS.
2. **React SPA frontend** — Vite build → static files (`dist/`, shipped in the repo). Single page: the dashboard. All displayed data comes from the one JSON fetch; component state drives the loading UI, range toggle, and tamagotchi render.
3. **Data JSON** — `https://health.lumostech.org/sampledata.json` is the **source of truth** for domains/metrics. The dashboard boxes are built from whatever domains/metrics the JSON actually contains.
4. **Tamagotchi widget** — frontend component; its mood and form are a **pure frontend function** of the fetched JSON. Scoring, evolution and drawing live in one dependency-free module, `lumpi.js` (demo page: `lumpi.html`).

### 4.2 Data flow (MVP)

1. Browser loads `/` → dashboard renders a **loading/compiling state**.
2. Frontend fetches `/sampledata.json` (→ `https://health.lumostech.org/sampledata.json`) → full dataset arrives.
3. Frontend computes the composite health score → renders all domain boxes with charts + the tamagotchi in its deterministic mood and form.
4. Range toggle (7d/30d) re-filters the **already-fetched** JSON client-side. No second data call, no polling, no refresh loop.

---

## 5. Tech stack

| Layer | Choice |
|-------|--------|
| Server | **nginx** (`nginx:stable-trixie` via `compose.yaml`) |
| Frontend | **React 18** SPA built with **Vite** (static output, client-side) |
| Charts | Chart.js (via `react-chartjs-2` or plain canvas) — *assumption, see §16* |
| Styling | Minimal plain CSS (grid boxes). Theme: minimal, easy to reskin later |
| Container | One `compose.yaml`, one nginx service; no Dockerfile, no app build inside Docker |
| Deploy | Public repo → clone on server → `docker compose up -d` → `https://health.lumostech.org` |

**No backend application code, no database, no auth.** The "backend" is nginx: dashboard code + data JSON, nothing else.

### Repo layout (proposed)

```
cursorhack/
├── SPECS.md
├── README.md            # incl. one-paragraph deploy instructions + product pitch
├── compose.yaml         # one nginx service, mounts ./site → /var/www, ./config → /etc/nginx/conf.d
├── config/
│   └── default.conf     # serves site/dist at / (incl. /sampledata.json)
├── site/
│   └── dist/            # built Vite output (index.html + assets) + sampledata.json — the data call target
├── lumpi.js             # the pet: scoring, evolution, SVG drawing (moves to frontend/src/ once that exists)
├── lumpi.html           # standalone demo page for the pet
├── lumpi_demo.json      # working copy of the dataset, deployed as site/dist/sampledata.json
└── frontend/            # Vite + React project (source of site/dist/)
    ├── package.json
    ├── vite.config.ts
    └── src/
        ├── main.tsx
        ├── data.ts      # fetch /sampledata.json, types, range filtering
        ├── lumpi.js     # composite score + tamagotchi mood, form and drawing (deterministic, one place)
        ├── pages/ (Dashboard.tsx)
        └── components/ (Tamagotchi.tsx, HealthBox.tsx, MetricChart.tsx, SourceBadge.tsx)
```

---

## 6. Data (the JSON)

- **Source:** `https://health.lumostech.org/sampledata.json` — de-personalized dataset derived from a real Garmin API export. All data calls go to this file. Repo keeps a working copy at `lumpi_demo.json`; the deployed file is `site/dist/sampledata.json` (identical content).
- **Shape is the source of truth:** expected domains from a typical Garmin export: sleep (duration, deep/light/rem/awake), resting & average/min/max heart rate, HRV, stress, steps, active calories, VO2 max, training readiness / body battery, weight, workouts. **Confirm the actual JSON before building the dashboard boxes — every domain in the dataset gets a box.**
- The frontend types in `frontend/src/data.ts` are written against the real JSON shape; no intermediate normalization layer is needed (the JSON is consumed directly).
- **De-personalization:** the data lives at the remote host, not in this repo. The rule stands: no personal identifiers in the JSON — verify before demo.

---

## 7. Data call (the only one)

| Call | Purpose |
|------|---------|
| `GET /sampledata.json` | full health dataset — served by nginx, resolves to `https://health.lumostech.org/sampledata.json`. Loading state until resolved; on failure, show an error box with retry (no other fallback). |

Conventions: same origin (no CORS config needed); no auth (none exists); no other API endpoints in MVP.

---

## 8. Frontend

### 8.1 Routes
- `/` — the **single-page dashboard** (the "a bit interactive" scope below).
- No login page. No other routes.

### 8.2 Dashboard layout
- **Boxes/cards** grid (CSS grid, `auto-fit minmax`).
- **Desktop:** whole dashboard visible, no scroll-jumps.
- **Mobile:** boxes stack vertically; **hamburger menu** appears (saves horizontal space) → slim nav with section anchors.
- One box per dataset domain + special boxes:
  - **Tamagotchi box** (prominent, first on the page) — character, its form and mood, and the points left until the next form.
  - **Source badge** (small, persistent): "source: Garmin sample data • fetched <time>" — the honesty marker that the data came through a data call, not the DOM.
  - **Loading/compiling state** — while `GET /sampledata.json` is in flight, the dashboard shows a "compiling your health data…" state.
- **A bit interactive (scope):** chart hover tooltips, a range toggle (7d/30d — if the dataset range supports it), subtle hover states on boxes. No tabs, no drawers, no more.

### 8.3 Chart per domain
One chart per domain box (line for time-series metrics, bars for daily aggregates, etc.). Data from the single JSON fetch; range toggle re-filters client-side. Every domain in the dataset must be visible — dashboard completeness is a demo criterion.

### 8.4 Tamagotchi component
- 2D, **a little adorable** (flat inline SVG character, CSS idle animation per mood — no external animation lib, no sound).
- **Deterministic** — appearance is a pure function of the fetched data, computed in `lumpi.js`. No randomness. Data is fetched once per page load, so the current form and mood are stable for the session; only replaying past days or previewing a form/mood changes what is shown.
- **Evolution moment:** when the shown form changes, the outline flickers between old and new form, then the new one pops in. Skipped for users who prefer reduced motion.
- **Usage:** `drawLumpi({ stage, mood, growth })` returns an SVG string; `grow(days)` returns score, points, form and mood per day; `evolve(el, from, to)` plays the transition.

---

## 9. Tamagotchi rules (frontend-computed)

**Composite health score, 0–100** (deterministic; weights adjustable in one constant in `lumpi.js`):

| Domain | Weight |
|--------|--------|
| Sleep (duration + quality) | 35% |
| Activity (steps/movement) | 25% |
| Heart rate (resting HR trend) | 20% |
| Stress | 15% |
| HRV | 5% |

Each domain maps linearly to a 0–100 sub-score, clamped at both ends; the score is the weighted sum, rounded. A missing metric hands its weight to the others.

| Domain | 0 at | 100 at |
|--------|------|--------|
| Sleep | 3 h | 8 h |
| Activity | 0 steps | the day's step goal |
| Resting HR | 10 bpm above the lowest in the dataset | the lowest in the dataset |
| Stress | 60 | 25 |
| HRV | 30 | 55 |

Sleep quality is not scored yet: the dataset only has duration.

**Moods (deterministic, from the shown day's score):**

| Condition | Mood |
|-----------|-------|
| data indicates the user is currently in a sleep window (**drawn, not triggered by data yet**) | `asleep` |
| score ≥ 85 | `happy` |
| 70–84 | `okay` |
| 50–69 | `tired` |
| < 50 | `sick` |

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

No death, no decay.

---

## 10. Demo data

- **Demo data:** the de-personalized dataset at `https://health.lumostech.org/sampledata.json`, derived from a real Garmin API export.
- **Honesty rule:** the frontend never reads anything but the one JSON data call. The demo must be indistinguishable from "we connected to a real data provider".
- The data should *feel* like a person: real-shape sleep patterns, HR trends — so the tamagotchi lands in a believable state and the dashboard tells a story.

---

## 11. Security (hackathon-grade, documented honestly)

- No auth, no sessions, no user data, no API keys — there is nothing to authenticate or store.
- The only data flowing is the public sample JSON, served same-origin through nginx.
- No account creation, no email, no rate limiting (out of MVP scope, stated as such).
- The future real-Garmin + accounts scope (§14) will bring the full auth/security design back.

---

## 12. Docker & deployment

**One compose file, one service:**

```yaml
services:
  proxy:
    container_name: cursorhack
    image: nginx:stable-trixie
    restart: unless-stopped
    volumes:
      - ./site/:/var/www/
      - ./config/:/etc/nginx/conf.d/
    networks:
      - pangolin
networks:
  pangolin:
    external: true
```

`config/default.conf`: serves `site/dist` at `/` — `index.html` (dashboard code) and `sampledata.json` (the data JSON) from the same directory, `server_name health.lumostech.org`, `absolute_redirect off` (behind Pangolin, TLS terminated upstream).

No Dockerfile, no image build, no app build at deploy time: `site/dist/` is built locally (`npm run build` in `frontend/`) and shipped in the repo.

**Server steps (hosting person):**
```bash
git clone https://github.com/<org>/cursorhack.git
cd cursorhack
docker compose up -d
```
→ live URL: `https://health.lumostech.org`.

---

## 13. Planned — Mazed AI integration (not in the 18:00 build)

> Keep this in mind during planning; it is the "used Mazed" story for judging.

- **What mazed.ai is:** a multimodal AI **harness** — it connects to LLM providers (e.g. OpenAI) for the LLM part and provides the multimodal layer (voice/audio input & output). LLM configuration lives in the Mazed API.
- **The agent:** a health-review agent that **bargains with the user** — it reads the health data, proposes compromises ("I'll let you sleep in, you hit 8k steps"), and negotiates a deal that actually improves health. Personality/coaching voice: to be decided.
- **Integration seams (already implied by this spec):**
  - The agent consumes exactly what the dashboard consumes (the sampledata JSON payload), so no new data plumbing is needed.
  - Frontend: a chat/voice widget on the dashboard next to the tamagotchi (the tamagotchi is the natural *body* of the agent — possible future link: agent mood = tamagotchi state).
  - Backend seam: when a real backend returns (accounts, Garmin OAuth), an agent endpoint (e.g. `POST /api/agent`) talks to the Mazed API (LLM configured there; voice/audio handled by the harness). Until then, a direct client-side Mazed call is possible for the demo.

---

## 14. Final scope (post-hackathon product) — tracked, not built

1. **Real Garmin integration:** OAuth2-based provider (client id/secret + user authorization). The "paste an API key" UX will need to become a connect/authorize flow.
2. **Accounts:** signup + login, multiple users, each with their own connections/data. This brings back a real backend (FastAPI), SQLite, sessions, and the §11-grade security design.
3. **Mazed agent** (§13).
4. Additional sources behind the same provider abstraction (Fitbit, Apple, Oura, …) — future.

---

## 15. Acceptance criteria (MVP done = all of these true)

1. Cloning the repo and running `docker compose up -d` produces a live site at `https://health.lumostech.org` on the server.
2. On load, the dashboard shows the loading/compiling state, then the full dashboard after the JSON fetch.
3. Dashboard contains a box for **every** domain in the sampledata JSON, with charts, hover tooltips, and a working range toggle.
4. Tamagotchi renders in a state consistent with the score (verify: recompute score and points by hand from the JSON → same mood and form).
5. The only data call is `https://health.lumostech.org/sampledata.json` — no personal data in the repo, no hard-coded health numbers in the frontend.
6. README has: build/run steps, one-paragraph product pitch.

---

## 16. Assumptions (decided by the spec writer — veto any of these)

| # | Assumption |
|---|-----------|
| A1 | No backend application code, no database, no auth at all in MVP. "Backend" = nginx serving static code + the data JSON. |
| A2 | The data JSON is fetched same-origin at `/sampledata.json`, served by nginx from `site/dist/` — i.e. `https://health.lumostech.org/sampledata.json` itself (no CORS, no proxy). |
| A3 | Charts: Chart.js. Tamagotchi: inline SVG character + CSS animation, no animation library. Frontend = React 18 + Vite SPA. |
| A4 | Compose file (`compose.yaml`) uses `nginx:stable-trixie` with volume mounts, on the external `pangolin` network behind Pangolin TLS (no Dockerfile, no image build at deploy time); `site/dist/` is committed to the repo after a local `npm run build`. |
| A5 | "A bit interactive" = chart tooltips + range toggle + hover states. Nothing more. |
| A6 | Mazed section stays *planned* (not built); the LLM is configured via the Mazed API, and voice/audio come from the harness — confirmed understanding, no action in MVP. |
| A7 | Dataset field list is pending: the sampledata JSON defines domains/metrics before the dashboard boxes are built. |
| A8 | The login/"connect your watch" flow from the previous spec is fully out of MVP (no users, nothing to connect); the source badge is the replacement honesty marker. |
| A9 | No milestone/timeline plan in this spec (per owner: don't worry about it). The 12:00–18:00 window and 4-dev split are the only time constraint. |
| A10 | One single page for the dashboard (no multi-route views); "single page" = one page, many boxes. |

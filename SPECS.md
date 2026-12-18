# Project SPECS — Health Review Agent + Smartwatch Dashboard

> Status: **working spec** (branch `frontend`)
> Deploy model: static build → nginx serves `index.html` + `/sampledata.json` (live: https://health.lumostech.org).

---

## 1. Product in one sentence

A plug-and-play health review service: paste your smartwatch API key, and a dashboard — including a **tamagotchi that visually reflects your current health state** — plus an AI health-review agent (planned, via Mazed) shows you what your watch data actually means.

**Target user:** people who own a health-tracking watch, get data they never interpret, and want a service that "just works" once you connect the API key.

---

## 2. Goals / Non-goals

### Goals
- Static SPA: Vite/React build served by nginx (no Node, no FastAPI in the live deploy).
- Frontend dashboard that presents **everything** the health dataset provides, in a box/card layout, responsive (desktop fully visible, mobile stacks + hamburger).
- A **tamagotchi** whose appearance is **deterministic** from the user's current health (composite score). No evolution, no chat, no sound.
- Demo flow: login → connect watch (loading screen) → dashboard from `/sampledata.json`.
- Clean seams for future work: real Garmin API, accounts, Mazed AI agent, a real backend.

### Non-goals (out of current cut)
- Real Garmin API / OAuth2.
- Account creation / multi-user.
- Mazed AI agent (planned).
- Server-side auth, SQLite, or any `/api` on the live site.

---

## 3. What ships

| # | Feature | In |
|---|---------|----|
| 1 | No login — dashboard opens immediately | ✅ |
| 2 | "Connect your watch" → compiling screen → dashboard | ✅ |
| 3 | Single-page dashboard: cards for every dataset domain | ✅ |
| 4 | Charts + 7d / 30d range toggle (client-side filter) | ✅ |
| 5 | Tamagotchi: deterministic from composite score | ✅ |
| 6 | Static deploy: nginx + `/sampledata.json` | ✅ |
| 7 | Real Garmin / accounts / Mazed | ❌ (later) |

---

## 4. Architecture (current)

```
┌────────────── nginx ──────────────┐
│  /              → SPA (index.html) │
│  /sampledata.json → health JSON    │
└───────────────────────────────────┘
        ▲
        │ same-origin fetch (after connect)
┌───────┴────────┐
│ Browser         │  React SPA
│ sessionStorage  │  connection status
│ computeTamagotchi│ in src/score.ts
└────────────────┘
```

### Data flow
1. Dashboard opens immediately and shows the Connect card while connection status is `idle`.
3. User pastes a key → Compiling screen (~2 s) → `GET /sampledata.json` (cached in memory) → status `connected`.
4. Pet score computed in the browser from that payload. Range toggle filters `days[]` locally (no refetch).
5. **Disconnect** clears the connection flag and returns to the Connect card.

---

## 5. Tech stack

| Layer | Choice |
|-------|--------|
| Frontend | **React 18** SPA, **Vite**, TypeScript |
| Charts | Chart.js via `react-chartjs-2` |
| Styling | Plain CSS (dark theme) |
| Data | Static `sampledata.json` (same shape as `lumpi_demo.json`) |
| Hosting | nginx (e.g. https://health.lumostech.org) |

### Repo layout

```
cursorhack/
├── SPECS.md
├── README.md
├── compose.yaml             # nginx → ./site/ → /var/www/
├── config/default.conf
├── lumpi_demo.json
├── frontend/                # Vite/React source
│   ├── public/sampledata.json
│   └── src/
│       ├── api.ts           # browser-only session + fetch('/sampledata.json')
│       ├── score.ts         # computeTamagotchi()
│       ├── pages/
│       └── components/
└── site/dist/               # `npm run build` output (nginx document root)
```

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
| `getConnections()` / `connectGarmin(key)` / `disconnect()` | connection status in sessionStorage; connect waits ~2 s then loads sample data |
| `getData()` | `fetch('/sampledata.json')` once, memory-cached |
| `getHealth(range)` | filter cached `days` for `7d` / `30d` |
| `getTamagotchi()` | `computeTamagotchi(getData())` |

Header badge after connect: **Source: Garmin · data until HH:MM** (from `today.data_until`).

---

## 8. Tamagotchi rules

Same composite score as before (weights: Sleep 35%, Activity 25%, Heart 20%, Stress 15%, Other 5%). States: asleep / happy (≥85) / okay (70–84) / tired (50–69) / sick (&lt;50). Computed in `src/score.ts`.

---

## 9. Demo access

- No login page.
- Connect: any API key with 6+ characters.

---

## 10. Planned — Mazed AI (not built)

Health-review agent via Mazed; chat/voice next to the pet. Data contract remains the health payload the dashboard already uses.

---

## 11. Acceptance criteria

1. Static build deployed under nginx loads at the live URL.
2. Connect → compiling → full dashboard from `/sampledata.json`.
3. Disconnect returns to the Connect card.
4. Every domain in the sample has a card; 7d/30d filters without refetching.
5. Pet state matches `computeTamagotchi` on the sample data.
6. No `/api` dependency on the live site.

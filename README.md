<p align="center">
  <img src=".github/banner.jpg" alt="cursorhack — your watch data, worn by a little pet" width="100%">
</p>

<p align="center">
  <img src=".github/logo.svg" alt="cursorhack" width="320">
</p>

<p align="center">
  <strong>Your watch already knows. cursorhack makes you feel it.</strong>
</p>

<p align="center">
  <a href="https://health.lumostech.org"><img src="https://img.shields.io/badge/Live_demo-health.lumostech.org-C8F25A?style=for-the-badge&labelColor=0E1116" alt="Live demo"></a>
  <a href="SPECS.md"><img src="https://img.shields.io/badge/SPECS-product_bible-1f6feb?style=for-the-badge&labelColor=0E1116" alt="SPECS"></a>
  <img src="https://img.shields.io/badge/Login-never-critical?style=for-the-badge&labelColor=0E1116" alt="No login">
  <img src="https://img.shields.io/badge/Stack-React_+_Vite-61DAFB?style=for-the-badge&labelColor=0E1116" alt="React + Vite">
</p>

---

Your wrist collects sleep, steps, heart rate, stress, body battery — then hides it behind apps you open once a month.

**cursorhack** is the opposite of that.

Connect a watch. Meet a pet. Watch your week become something you can actually *feel*: charts for the numbers, a tamagotchi for the truth.

<p align="center">
  <img src=".github/screenshots/dashboard.png" alt="cursorhack dashboard with pet and health cards" width="860">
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

When the score drops, the pet looks unwell. When you bounce back, so does it. Cute on purpose. Honest by design.

---

## A dashboard that finally shows the whole week

### Connect → compile → clarity

<p align="center">
  <img src=".github/screenshots/connect.png" alt="Connect your watch card next to a dormant pet" width="860">
</p>

<p align="center"><em>Land anonymously. Paste a key. The pet waits — then the week lights up.</em></p>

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

## What’s next: talk to your pet

A voice-shaped door is already on the dashboard — hold to talk, ask why you’re tired, strike a deal for tomorrow’s steps.

Behind it: a planned **Mazed** health-review agent. The data contract is ready. The conversation is coming.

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

1. Open **[health.lumostech.org](https://health.lumostech.org)**  
2. Connect your watch on the welcome card  
3. Meet your pet  

Built for people whose wrist tracks everything — and whose brain tracks nothing.

---

## Run it yourself

Requires **Node.js 20+** and npm. All app commands run from `frontend/`.

### Dev server

```bash
cd frontend
npm install
npm run dev
```

Then open **http://127.0.0.1:4791** — Vite serves the SPA and `/sampledata.json` from `frontend/public/`.

### Production build

```bash
cd frontend
npm run build
```

Type-checks, then writes the static site to **`site/dist/`** at the repo root (not `frontend/dist`). That folder is what nginx serves.

### Preview the build locally

```bash
cd frontend
npm run preview
```

Open **http://127.0.0.1:4792** to smoke-test `site/dist/` without Docker.

### Deploy (live)

The hosted site is nginx via `compose.yaml` (`./site` → `/var/www`, document root `/var/www/dist`). Build, commit the updated `site/dist/`, push, then on the host: `git pull` and `docker compose restart` (see `uploadToProd.sh`).

```
cd frontend && npm run build
        │
        ▼
   site/dist/  ──nginx──►  health.lumostech.org
```

Product rules, data shape, and acceptance criteria: **[SPECS.md](SPECS.md)**.

<details>
<summary><strong>Lab benches</strong> (optional experiments outside the live SPA)</summary>

| Path | What it is |
|------|------------|
| `lumpi.html` / `lumpi.js` | Evolution pet (Lump → Lumperator) |
| `live_hr.html` / `live_hr.js` | Live BPM over Web Bluetooth |
| `garmin_pull.py` | Pull real Garmin JSON locally |

</details>

---

<p align="center">
  <sub>Hackathon-born. Spec-driven. Pet-approved.</sub><br>
  <a href="https://health.lumostech.org">Launch demo</a> · <a href="SPECS.md">Read the SPECS</a>
</p>

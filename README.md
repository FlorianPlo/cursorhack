# cursorhack

**Your watch already knows how you slept, moved, and recovered.  
cursorhack turns that into a dashboard — and a little pet that shows how you’re doing.**

Paste a demo Garmin key, wait a moment for the “compiling” ritual, and you’re in. Sleep, steps, heart rate, HRV, stress, body battery, workouts — all from seven days of sample data. No login. No accounts. No backend on the live site.

**Live demo → [health.lumostech.org](https://health.lumostech.org)**

---

## Try it

1. Open the [live site](https://health.lumostech.org) (or run locally below).
2. Enter **any** API key with 6+ characters.
3. Watch the pet wake up as the dashboard fills in.
4. Disconnect anytime to return to the connect card.

The key is theater only — nothing is validated, stored, or used as a real credential.

---

## What’s inside

| | |
|---|---|
| **Dashboard** | Cards for every domain in the health sample |
| **Charts** | Full 7-day window (that’s the whole dataset — no range toggle) |
| **Pet** | Mood from a deterministic health score (`happy` → `sick`, plus asleep) |
| **Squad & spots** | Mock social teaser + `/squad` page (challenge, map, badges) |
| **Talk to your pet** | UI shell for a future Mazed health agent |

Product rules and acceptance criteria live in **[SPECS.md](SPECS.md)**.

---

## Stack

```
Browser (React + Vite + TypeScript + Chart.js)
        │  fetch /sampledata.json
        ▼
nginx  →  site/dist/   (static SPA + JSON)
```

| Layer | Choice |
|-------|--------|
| UI | React 18, Vite, TypeScript, plain CSS |
| Charts | Chart.js (`react-chartjs-2`) |
| Data | Static `sampledata.json` (same shape as `lumpi_demo.json`) |
| State | `sessionStorage` for connect status only |
| Hosting | nginx via `compose.yaml` |

There is **no `/api`** on production. Scores run in the browser (`frontend/src/score.ts`).

---

## Run locally

```bash
cd frontend
npm install
npm run dev      # http://127.0.0.1:4791
```

```bash
npm run build    # writes site/dist/ for nginx
npm run lint
```

Deploy: build into `site/dist/`, then serve with Docker Compose (`compose.yaml` mounts `./site` → `/var/www`, nginx roots at `/var/www/dist`).

---

## Browser “API”

Thin client helpers in `frontend/src/api.ts` — no server routes.

| Call | What it does |
|------|----------------|
| `getConnections` / `connectGarmin` / `disconnect` | Connect status in `sessionStorage`; connect waits ~2s then loads data |
| `getData` | `fetch('/sampledata.json')`, memory-cached |
| `getHealth()` | Full cached sample (all 7 days) |
| `getTamagotchi` | `computeTamagotchi` on that payload |

---

## Repo map

```
cursorhack/
├── SPECS.md                 Product & architecture source of truth
├── frontend/                Vite / React app
│   ├── public/sampledata.json
│   └── src/
├── site/dist/               Built static site (nginx document root)
├── compose.yaml             nginx container
├── lumpi.html / lumpi.js    Standalone evolution pet demo
├── live_hr.html / live_hr.js  Web Bluetooth heart-rate sketch
└── garmin_pull.py           Local Garmin Connect → JSON helper
```

---

## Lab pages (optional)

Not part of the live dashboard, but useful while building the pet and sensors:

- **`lumpi.html`** — four evolution forms (Lump → Lumperator) driven by points
- **`live_hr.html`** — live BPM from a watch over Bluetooth
- **`garmin_pull.py`** — pull real Garmin data into JSON for local experiments

---

## License & credit

Hackathon / lab project. Specs and deploy notes: [SPECS.md](SPECS.md).

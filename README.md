# cursorhack

Paste your smartwatch API key and get a dashboard that tells you what your data actually means, plus a small pet whose mood follows your health score. See [SPECS.md](SPECS.md) for the product and architecture.

**Live:** https://health.lumostech.org  
**Demo:** open the app → Connect with any key (6+ characters). No login.

## How it works

Static React SPA. nginx serves the Vite build and `/sampledata.json` (same shape as `lumpi_demo.json`). There is **no `/api` backend** on the live site. Connect state lives in `sessionStorage`; health data is fetched once from `/sampledata.json` and the pet score is computed in the browser (`src/score.ts`).

## Frontend (`frontend/`)

```bash
cd frontend
npm install
npm run dev      # http://127.0.0.1:4791 (serves public/sampledata.json)
npm run build    # writes the static site into site/dist/ for nginx
npm run lint
```

Deploy: `npm run build` fills `site/dist/` (including `sampledata.json`). `compose.yaml` mounts `site/` at `/var/www/` and nginx roots at `/var/www/dist`.

### Browser “API” (`src/api.ts`)

| Call | Behaviour |
|------|-----------|
| `getConnections` / `connectGarmin` / `disconnect` | connection status in `sessionStorage`; connect waits ~2 s then loads data |
| `getData` | `fetch('/sampledata.json')`, memory-cached |
| `getHealth()` | cached sample (all 7 days — no range toggle) |
| `getTamagotchi` | `computeTamagotchi` on the cached payload |

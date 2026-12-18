# cursorhack

Paste your smartwatch API key and get a dashboard that tells you what your data actually means, plus a small pet whose mood follows your health score. An AI health coach (powered by Mazed) is planned next to the pet. See [SPECS.md](SPECS.md) for the full product and architecture spec.

**Demo login:** `demo@cursorhack.dev` / `demo1234`

Optionally set the `DEMO_PASSWORD` app secret so the login hint shows that exact password. Without it, the hosted demo still works: the demo username plus any password. Locally, gitignored `frontend/.env.local` can set `DEMO_PASSWORD` for the exact match.

## Frontend (`frontend/`)

React 18 + Vite + TypeScript single-page app, plain CSS, charts with Chart.js via `react-chartjs-2`. Two routes: `/login` and `/` (the dashboard). In production FastAPI can serve the built files from `frontend/dist`; the hosted demo uses the small Node API under `frontend/api/` instead.

```bash
cd frontend
npm install
npm run dev      # http://127.0.0.1:4791 — Vite + local /api middleware
npm run build    # type-check + static build into frontend/dist
npm start        # serve dist + /api on http://127.0.0.1:4793
npm run lint
```

### Data & auth

All UI data goes through `src/api.ts` (`getDemoLogin`, `login`, `logout`, `me`, `getConnections`, `connectGarmin`, `getHealth`, `getTamagotchi`). Components never hold health numbers of their own. Demo credentials and session cookies are handled only in `frontend/api/` (never in the client bundle).

| Call | Endpoint | Response |
|---|---|---|
| `getDemoLogin()` | `GET /api/demo-login` | `{username, password}` for the login hint |
| `login(u, p)` | `POST /api/auth/login` `{username, password}` | user; 401 on wrong credentials; sets httpOnly session cookie |
| `logout()` | `POST /api/auth/logout` | clears session cookie |
| `me()` | `GET /api/me` | `{username}`; 401 sends the user to `/login` |
| `getConnections()` | `GET /api/connections` | `{provider, status, last_fetched_at}` |
| `connectGarmin(key)` | `POST /api/connections/garmin` `{api_key}` | connection once the fetch has finished |
| `getHealth(range)` | `GET /api/health?range=7d\|30d` | same shape as `lumpi_demo.json` |
| `getTamagotchi()` | `GET /api/tamagotchi` | `{score, state, sub_scores?}` |

## Static preview (`site/`, `compose.yaml`)

The earlier static preview is served by nginx through `compose.yaml`, which expects an external Docker network named `pangolin`.

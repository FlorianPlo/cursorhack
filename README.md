# cursorhack

Paste your smartwatch API key and get a dashboard that tells you what your data actually means, plus a small pet whose mood follows your health score. An AI health coach (powered by Mazed) is planned next to the pet. See [SPECS.md](SPECS.md) for the full product and architecture spec.

**Demo login:** `demo@cursorhack.dev` / `demo1234`

## Frontend (`frontend/`)

React 18 + Vite + TypeScript single-page app, plain CSS, charts with Chart.js via `react-chartjs-2`. Two routes: `/login` and `/` (the dashboard). In production FastAPI serves the built files from `frontend/dist`, so there is no Node server.

```bash
cd frontend
npm install
npm run dev      # http://127.0.0.1:4791, mock data by default
npm run build    # type-check + static build into frontend/dist
npm run lint
```

### Mock mode vs. the real API

All data goes through `src/api.ts` (`login`, `logout`, `me`, `getConnections`, `connectGarmin`, `getHealth`, `getTamagotchi`). Components never hold health numbers of their own.

- `USE_MOCK` is on in `npm run dev` and off in `npm run build`. Override with `VITE_USE_MOCK=true` or `VITE_USE_MOCK=false`.
- In mock mode the data comes from `src/mock/lumpi_demo.json` (a copy of the root `lumpi_demo.json`). The pet's score and state are computed in `src/mock/score.ts` using the weights from SPECS.md §9. Login and connection state live in `localStorage`; logging out resets the connection so the connect flow can be demoed again. Any API key of 6 or more characters connects.
- With the real backend, the dev server proxies `/api` to `http://127.0.0.1:8080`. Point it elsewhere with `VITE_BACKEND_URL=http://host:port npm run dev`.

### API contract the frontend expects

| Call | Endpoint | Response |
|---|---|---|
| `login(u, p)` | `POST /api/auth/login` `{username, password}` | user; 401 on wrong credentials |
| `logout()` | `POST /api/auth/logout` | anything |
| `me()` | `GET /api/me` | `{username}`; 401 sends the user to `/login` |
| `getConnections()` | `GET /api/connections` | `{provider, status: "idle" \| "fetching" \| "connected", last_fetched_at}` (an array of these or a bare status string also works) |
| `connectGarmin(key)` | `POST /api/connections/garmin` `{api_key}` | same shape as above, once the fetch has finished |
| `getHealth(range)` | `GET /api/health?range=7d\|30d` | same shape as `lumpi_demo.json`: `today`, `days[]`, `workouts[]`, `squat_hr[[second, bpm]]` |
| `getTamagotchi()` | `GET /api/tamagotchi` | `{score, state, sub_scores?: {sleep, activity, heart, stress}}` |

Error responses may carry a FastAPI-style `{"detail": "..."}`; the message is shown to the user.

## Static preview (`site/`, `compose.yaml`)

The earlier static preview is served by nginx through `compose.yaml`, which expects an external Docker network named `pangolin`.

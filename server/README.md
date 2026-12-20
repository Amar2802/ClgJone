# ClgJone backend (Express + Firebase Admin)

Live: https://clgjone-api.onrender.com (Render, free plan) · Health: `/api/health`

Shared by the React website and the Flutter app. Every protected route needs `Authorization: Bearer <Firebase ID token>`; the token is verified with the Firebase Admin SDK (`middleware/auth.js`). A bad or expired login gets **401**; a temporary server or database problem gets **503**, so the apps do not log the user out by mistake.

## Run

```bash
npm ci
cp .env.example .env     # fill in FIREBASE_SERVICE_ACCOUNT_JSON, GEMINI_API_KEY, CLIENT_URL
npm start                # http://localhost:5000
npm test                 # Jest (37 tests)
```

## Main routes

| Route | Login | Purpose |
|---|---|---|
| `GET /api/health` | no | health check |
| `POST /api/auth/session` | token | create/sync the user's Firestore profile after sign-in |
| `GET /api/users/me` | yes | current user |
| `/api/users`, `/api/profile` | yes | profiles, search, saved profiles |
| `/api/connections`, `/api/messages` | yes | connection requests, messages |
| `/api/communities` | yes | clubs, join requests, members |
| `/api/notifications` | yes | in-app notifications |
| `GET /api/events/live` | no | live events (Unstop, Devpost, Codeforces), cached 3 h |
| `POST /api/ai/chat` | yes | Flux AI (Gemini + tools), 15 requests / 5 min |
| `GET /api/colleges?q=&state=&limit=` | no | search 55,773 AISHE colleges & universities (`data/colleges.json`, Open Government Licence – India) |
| `GET /api/colleges/states`, `GET /api/colleges/state-of?names=a|b` | no | state list; state of a city/college |
| `GET /api/stats` | no | platform counts for the landing page |

## Structure

`server.js` (app, CORS, Helmet, rate limits) · `routes/` · `controllers/` · `middleware/` (auth, validation, errors, rate limits) · `services/` (Firestore, Flux AI + tools, live events, colleges) · `config/firebaseAdmin.js` · `tests/`.

## Environment

See `.env.example`. Secrets (`FIREBASE_SERVICE_ACCOUNT_JSON`, `GEMINI_API_KEY`, SMTP password) go only in Render → Environment.

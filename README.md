# ClgJone🎓

A modern, full-stack campus lifestyle platform connecting college students with compatible roommates, peer communities, campus events, and an interactive AI campus companion.

[![React](https://img.shields.io/badge/React-18.3.1-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Node.js](https://img.shields.io/badge/Node.js-20+-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Express](https://img.shields.io/badge/Express-4.19.2-000000?logo=express&logoColor=white)](https://expressjs.com/)
[![Firestore](https://img.shields.io/badge/Firestore-migration_in_progress-FFCA28?logo=firebase&logoColor=black)](https://firebase.google.com/docs/firestore)
[![Socket.io](https://img.shields.io/badge/Socket.io-4.7.5-010101?logo=socket.io&logoColor=white)](https://socket.io/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.4.17-06B6D4?logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)
[![Tests](https://img.shields.io/badge/Tests-Passing_100%25-success)](https://jestjs.io/)

---

## 📌 Table of Contents

- [Overview](#-overview)
- [Key Features](#-key-features)
- [Tech Stack](#-tech-stack)
- [Project Architecture](#-project-architecture)
- [Directory Structure](#-directory-structure)
- [Getting Started](#-getting-started)
  - [Prerequisites](#prerequisites)
  - [Installation](#installation)
  - [Environment Variables](#environment-variables)
  - [Running Locally](#running-locally)
- [API Reference](#-api-reference)
- [Testing & Quality Assurance](#-testing--quality-assurance)
- [Deployment](#-deployment)
- [Security & Performance](#-security--performance)
- [Contributing](#-contributing)
- [License](#-license)

---

## 🌟 Overview

**ClgJone** solves the challenge of finding trustworthy college roommates, study partners, and campus clubs. By combining lifestyle-preference matching algorithms, institutional `.edu` student verification, real-time messaging, and **Flux AI**, College Zone creates a verified, safe, and engaging ecosystem for university life.

Deployed using a high-availability decoupled architecture:
- **Frontend:** [Vercel](https://vercel.com/) (Single Page Application with TanStack Query caching & optimistic UI)
- **Backend:** [Render](https://render.com/) (Express API + Socket.io WebSocket server)
- **Current production database:** [MongoDB Atlas](https://www.mongodb.com/atlas). A staged Cloud Firestore migration is being prepared on the `migration/firestore` branch; this branch is not production-ready until all Mongoose controller operations are converted and verified.

---

## ✨ Key Features

### 1. 🏠 Roommate Matching Engine
- **Lifestyle Alignment:** Matches candidates by sleeping patterns (Early Bird, Night Owl, Flexible), cleanliness habits, noise tolerance, study hours, and monthly budget.
- **Compatibility Scoring:** Calculates dynamic percentage-based compatibility match scores for each student profile.
- **Optimistic Connection Management:** Send, accept, ignore, or cancel connection requests instantly without loading lag.

### 2. 🛡️ Verified Student Profiles
- Institutional student verification using `.edu` email validation or student ID roll credentials.
- Verified badge displayed across cards and profile pages to build peer trust.

### 3. 💬 Real-Time Messaging & Chat
- 1-on-1 direct messaging powered by **Socket.io**.
- Read receipts, active online status indicators, and live typing indicators.
- Media and document attachment support.

### 4. 🌐 Student Communities & Events
- Student-led hubs categorized by discipline: *Coding & Tech*, *Sports & Fitness*, *Music & Arts*, *Flatmates & Housing*, and *Entrepreneurship*.
- Campus study groups, hackathons, and event RSVP management.

### 5. 🤖 Flux AI — Campus Companion
- Embedded intelligent campus assistant providing immediate answers regarding roommate discovery, student verification, and club participation.
- Collapsible vertical suggested question cards with natural multiline text wrapping.
- Warm, accessible color scheme, typing animation, and responsive layout.

### 6. 📊 Real Aggregated Platform Analytics
- Live database-driven counts: Verified Students, Active Campuses, Confirmed Matches, and Campus Clubs.
- Built-in 30-second server memory cache with truthful fallback labels (`"Coming soon"`).

---

## 🛠️ Tech Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 18, React Router v6, TanStack React Query v5, Tailwind CSS, Radix UI Primitives, Lucide React, Framer Motion |
| **Backend** | Node.js (ES Modules), Express.js, Socket.io, Firebase Admin SDK (migration foundation), Mongoose (current controllers), Joi validation, Winston Logger |
| **Authentication** | JWT (JSON Web Tokens), BCrypt.js password hashing, Google OAuth 2.0 |
| **Security** | Helmet HTTP security headers, CORS origin whitelisting, Express Rate Limiter |
| **Testing** | Jest, Supertest, React Testing Library, CRACO |

---

## 🏗️ Project Architecture

```
                  ┌────────────────────────────────────────┐
                  │          Client (React 18 SPA)         │
                  │  Vercel Edge CDN • Tailwind • Query v5  │
                  └───────────────────┬────────────────────┘
                                      │
                         REST (HTTPS) │ WebSocket (WSS)
                                      ▼
                  ┌────────────────────────────────────────┐
                  │       Backend API (Express & Node)     │
                  │   Render • JWT Auth • Socket.io Hub    │
                  └───────────────────┬────────────────────┘
                                      │
                                      ▼
                  ┌────────────────────────────────────────┐
                  │            MongoDB Atlas               │
                  │   Users • Connections • Messages •     │
                  │       Communities • Events             │
                  └────────────────────────────────────────┘
```

---

## 📂 Directory Structure

```plaintext
ClgJone/
├── client/                          # React Frontend
│   ├── public/                      # Static assets & index.html
│   ├── src/
│   │   ├── components/              # Shared UI components (AppShell, Flux AI, Modals)
│   │   │   ├── ui/                  # Radix UI primitives & buttons
│   │   │   ├── AiAssistant.jsx      # Flux AI Campus Companion
│   │   │   ├── AppShell.jsx         # Persistent navigation shell & route outlet
│   │   │   └── ConnectionActions.jsx# Rapid optimistic connection buttons
│   │   ├── context/                 # React Contexts (AuthContext)
│   │   ├── hooks/                   # Custom hooks & React Query mutations (useAppData)
│   │   ├── pages/                   # Application views (Dashboard, Roommates, Chat, Profile...)
│   │   ├── services/                # Axios / Fetch HTTP API client interceptor
│   │   ├── tests/                   # Frontend Jest test suites
│   │   ├── App.jsx                  # Root router & QueryClient configuration
│   │   └── index.css                # Tailwind global design tokens & utilities
│   ├── craco.config.js              # CRACO build & alias configuration
│   └── package.json
│
├── server/                          # Express Backend API
│   ├── controllers/                 # Route controllers (auth, connections, stats, messages...)
│   ├── middleware/                  # Auth verification, rate limiting, error handlers
│   ├── models/                      # Mongoose schemas (User, Connection, Message, Community...)
│   ├── routes/                      # Express route endpoints
│   ├── tests/                       # Backend Jest & Supertest integration tests
│   ├── utils/                       # DB connector, Winston logger, environment config
│   ├── server.js                    # Server bootstrap & Socket.io initialization
│   └── package.json
│
├── package.json                     # Root orchestrator scripts
└── README.md                        # Documentation
```

---

## 🚀 Getting Started

### Prerequisites

Ensure the following are installed on your machine:
- **Node.js** `>= 18.0.0`
- **npm** `>= 9.0.0`
- **MongoDB** (Local instance or MongoDB Atlas connection URI)

### Installation

Clone the repository and install dependencies for all packages:

```bash
# Clone the repository
git clone https://github.com/Amar2802/ClgJone.git
cd ClgJone

# Install root, client, and server dependencies
npm run install-all
```

---

### Environment Variables

#### 1. Backend (`server/.env`)
Create a `.env` file in the `server/` directory:

```env
PORT=5000
NODE_ENV=development
MONGO_URI=mongodb+srv://<username>:<password>@cluster.mongodb.net/collegezone?retryWrites=true&w=majority
JWT_SECRET=your_super_secret_jwt_key_here_min_32_chars
JWT_EXPIRE=30d
CLIENT_URL=http://localhost:3000
GOOGLE_CLIENT_ID=your_google_oauth_client_id.apps.googleusercontent.com
```

#### 2. Frontend (`client/.env`)
Create a `.env` file in the `client/` directory:

```env
REACT_APP_API_URL=http://localhost:5000
REACT_APP_GOOGLE_CLIENT_ID=your_google_oauth_client_id.apps.googleusercontent.com
```

---

### Running Locally

Start both the backend API and frontend dev server concurrently:

```bash
# From the root directory:
npm run dev
```

- **Frontend Client:** [http://localhost:3000](http://localhost:3000)
- **Backend API:** [http://localhost:5000](http://localhost:5000)
- **API Health Check:** [http://localhost:5000/api/health](http://localhost:5000/api/health)

---

## 📡 API Reference

### Authentication (`/api/auth`)
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `POST` | `/api/auth/register` | Public | Register new student account |
| `POST` | `/api/auth/login` | Public | Authenticate user & issue JWT |
| `POST` | `/api/auth/google` | Public | Google OAuth login / registration |
| `GET` | `/api/auth/me` | Protected | Fetch current authenticated user |

### Connections (`/api/connections`)
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/connections` | Protected | Get accepted, pending incoming, and outgoing connections |
| `POST` | `/api/connections/request` | Protected | Send a connection request to a student |
| `PUT` | `/api/connections/:id` | Protected | Accept or reject connection request |
| `DELETE` | `/api/connections/:id` | Protected | Disconnect or cancel pending request |

### Platform Statistics (`/api/stats`)
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/stats` | Public | Get verified students, active campuses, matches, and clubs |

---

## 🧪 Testing & Quality Assurance

Both frontend and backend contain automated test suites.

### Run All Tests
```bash
npm test
```

### Run Frontend Unit Tests
```bash
npm test --prefix client -- --watchAll=false
```
*Validates token persistence, API request interceptors, AuthContext resilience, and utility helpers.*

### Run Backend Integration Tests
```bash
npm test --prefix server
```
*Validates auth flows, connection states, message transactions, and caching with Supertest.*

---

## 🚢 Deployment

### Frontend (Vercel)
1. Link your GitHub repository to Vercel.
2. Set Root Directory to `client`.
3. Set Build Command to `npm run build` and Output Directory to `build`.
4. Configure `REACT_APP_API_URL` to your production Render URL.

### Backend (Render)
1. Create a **Web Service** on Render pointing to your repository.
2. Set Root Directory to `server`.
3. Set Build Command to `npm install`.
4. Set Start Command to `npm start`.
5. Populate environment variables (`MONGO_URI`, `JWT_SECRET`, `CLIENT_URL`).

---

## 🔒 Security & Performance Features

- **JWT Session Persistence:** Valid credentials persist securely across page refreshes and tab closures without logging out on temporary network interruptions.
- **In-Memory Cache:** 30-second TTL cache on high-traffic `/api/stats` endpoint to protect MongoDB from query spikes.
- **Bi-Directional Query Indexing:** Compound indexes on `Connection` (`{ requester: 1, recipient: 1 }` and `{ recipient: 1, requester: 1 }`) eliminate full collection scans.
- **Rate Limiting:** Dedicated express rate limiters for auth endpoints (`authLimiter`) and general API calls (`apiLimiter`).
- **Security Headers:** Enforced via `helmet` protection with strict CORS origin verification.

---

## 📄 License

This project is licensed under the [MIT License](LICENSE).


## Cloud Firestore migration status

The `migration/firestore` branch adds Firebase Admin initialization, reusable Firestore document helpers, a MongoDB-to-Firestore migration utility, and migration/runbook documentation. It does **not** yet replace all Mongoose models or controller operations. Continue using the current MongoDB-backed deployment until the migration branch has converted every controller, passed the full test suite, and completed a verified data cutover. See [FIRESTORE_MIGRATION.md](./FIRESTORE_MIGRATION.md) for the staged procedure and known limitations.

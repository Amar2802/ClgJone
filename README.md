# ClgJone: Student Networking and Academic Collaboration Platform

A full-stack campus lifestyle platform connecting college students with compatible roommates, verified peer communities, campus events, and an AI campus companion.

[![React](https://img.shields.io/badge/React-18.3.1-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Node.js](https://img.shields.io/badge/Node.js-20+-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Express](https://img.shields.io/badge/Express-4.19.2-000000?logo=express&logoColor=white)](https://expressjs.com/)
[![Cloud Firestore](https://img.shields.io/badge/Cloud_Firestore-Firebase-FFA611?logo=firebase&logoColor=white)](https://firebase.google.com/docs/firestore)
[![Firebase Auth](https://img.shields.io/badge/Firebase_Auth-Shared_Identity-FFCA28?logo=firebase&logoColor=black)](https://firebase.google.com/docs/auth)
[![Socket.io](https://img.shields.io/badge/Socket.io-4.7.5-010101?logo=socket.io&logoColor=white)](https://socket.io/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.4.17-06B6D4?logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)

---

## Table of Contents

- [Overview](#overview)
- [Key Features](#key-features)
- [Tech Stack](#tech-stack)
- [Architecture](#architecture)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
  - [Prerequisites](#prerequisites)
  - [Installation](#installation)
  - [Environment Variables](#environment-variables)
  - [Running Locally](#running-locally)
- [API Reference](#api-reference)
- [Testing](#testing)
- [Deployment](#deployment)
- [Security](#security)

---

## Overview

**ClgJone** (College Zone) helps university students find compatible roommates, join interest-based campus communities, RSVP to events, and chat in real time. The platform uses **Firebase Authentication** and **Cloud Firestore** as a unified backend data store shared across the web application and mobile client.

- **Frontend:** React 18 SPA styled with Tailwind CSS and Radix UI primitives, using TanStack React Query for caching and optimistic UI updates (deployed on [Vercel](https://vercel.com/)).
- **Backend:** Express.js REST API and Socket.io WebSocket server using Firebase Admin SDK (deployed on [Render](https://render.com/)).
- **Database & Auth:** Cloud Firestore and Firebase Authentication (`clgjone`).

---

## Key Features

- **Roommate Matching:** Compatibility scoring based on sleep schedule, cleanliness, study habits, smoking/drinking preferences, budget range, and college.
- **Verified Student Profiles:** Institutional `.edu` / student verification status surfaced across discovery cards and profile views.
- **Real-Time Messaging:** 1-on-1 direct messaging and community chat rooms powered by Socket.io and Firestore, with typing indicators and online presence.
- **Communities & Events:** Student-led communities across campus categories with event creation and RSVP tracking.
- **Flux AI Companion:** Embedded campus assistant helping students navigate roommate discovery, verification, and communities.
- **Platform Analytics:** Live aggregated statistics (`GET /api/stats`) with in-memory TTL caching.

---

## Tech Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 18, React Router v6, TanStack React Query v5, Tailwind CSS, Radix UI, Lucide React, Framer Motion, CRACO |
| **Backend** | Node.js (ES Modules), Express.js, Socket.io, Firebase Admin SDK, Joi, Winston |
| **Database** | Cloud Firestore (`firestore.rules`, `firestore.indexes.json`) |
| **Authentication** | Firebase Authentication (Email/Password & Google Sign-In), Firebase ID Token verification |
| **Security** | Helmet, CORS origin allowlisting, Express Rate Limit |
| **Testing** | Jest, Supertest, React Testing Library |

---

## Architecture

```text
                  +----------------------------------------+
                  |          Client (React 18 SPA)         |
                  |  Vercel • Tailwind CSS • React Query   |
                  +-------------------+--------------------+
                                      |
                         REST (HTTPS) | WebSocket (WSS)
                                      v
                  +----------------------------------------+
                  |       Backend API (Express & Node)     |
                  |  Render • Firebase Admin • Socket.io   |
                  +-------------------+--------------------+
                                      |
                                      v
                  +----------------------------------------+
                  |            Cloud Firestore             |
                  |   users • connections • messages •     |
                  |       communities • events             |
                  +----------------------------------------+
```

---

## Project Structure

```text
ClgJone/
├── client/                              # React frontend application
│   ├── public/                          # Static assets & index.html
│   ├── src/
│   │   ├── assets/                      # Images and illustrations
│   │   ├── components/                  # Reusable UI components & modals
│   │   │   └── ui/                      # Radix UI primitives
│   │   ├── config/                      # Firebase client configuration (firebase.js)
│   │   ├── context/                     # React contexts (AuthContext.jsx)
│   │   ├── hooks/                       # Custom hooks (useAppData.js, useToast.js)
│   │   ├── pages/                       # Route views (Dashboard, Roommates, Chat, Profile...)
│   │   ├── services/
│   │   │   ├── api.js                   # HTTP API client with Firebase token injection
│   │   │   └── firestore/               # Direct Firestore service modules
│   │   ├── tests/                       # Frontend Jest & RTL test suites
│   │   ├── utils/                       # Helpers (helpers.js, socket.js, token.js)
│   │   ├── App.jsx                      # Root router & QueryClient provider
│   │   └── index.jsx                    # Application entry point
│   ├── craco.config.js                  # CRACO & path alias configuration
│   └── package.json
│
├── server/                              # Express & Socket.io backend
│   ├── config/                          # Firebase Admin SDK initialization (firebaseAdmin.js)
│   ├── controllers/                     # Request handlers (*Controller.js)
│   ├── middleware/                      # Auth, validation, rate limiting, error handling
│   ├── repositories/                    # Firestore data access layer (*Repository.js)
│   ├── routes/                          # Express route definitions (*Routes.js)
│   ├── services/                        # Shared backend services (firestoreService.js)
│   ├── tests/                           # Backend integration tests & Firebase mocks
│   ├── utils/                           # Config, Firestore helpers, logger, mailer
│   ├── validators/                      # Joi validation schemas (*Validator.js)
│   ├── server.js                        # Express app & Socket.io server bootstrap
│   └── package.json
│
├── firebase.json                        # Firebase project configuration
├── firestore.indexes.json               # Firestore composite indexes
├── firestore.rules                      # Cloud Firestore security rules
├── package.json                         # Root workspace scripts
└── README.md
```

---

## Getting Started

### Prerequisites

- **Node.js** `>= 18.0.0` (recommended `20+`)
- **npm** `>= 9.0.0`
- A **Firebase project** with **Authentication** and **Cloud Firestore** enabled

### Installation

```bash
git clone https://github.com/Amar2802/ClgJone.git
cd ClgJone
npm run install-all
```

### Environment Variables

#### 1. Backend (`server/.env`)

Copy `server/.env.example` to `server/.env` and configure:

```env
PORT=5000
NODE_ENV=development
JWT_SECRET=your_jwt_secret_key
GOOGLE_CLIENT_ID=your_google_oauth_client_id.apps.googleusercontent.com
CLIENT_URL=http://localhost:3000

# Cloud Firestore & Firebase Admin
FIREBASE_PROJECT_ID=clgjone
# Provide either FIREBASE_SERVICE_ACCOUNT_JSON or GOOGLE_APPLICATION_CREDENTIALS
# FIREBASE_SERVICE_ACCOUNT_JSON={"type":"service_account",...}
# GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json
```

#### 2. Frontend (`client/.env`)

Copy `client/.env.example` to `client/.env` and configure:

```env
REACT_APP_API_URL=http://localhost:5000

REACT_APP_FIREBASE_API_KEY=your_firebase_web_api_key
REACT_APP_FIREBASE_AUTH_DOMAIN=clgjone.firebaseapp.com
REACT_APP_FIREBASE_PROJECT_ID=clgjone
REACT_APP_FIREBASE_STORAGE_BUCKET=clgjone.firebasestorage.app
REACT_APP_FIREBASE_MESSAGING_SENDER_ID=your_messaging_sender_id
REACT_APP_FIREBASE_APP_ID=your_firebase_app_id
REACT_APP_FIREBASE_MEASUREMENT_ID=your_measurement_id
```

### Running Locally

Start both the backend API and frontend development server concurrently from the root directory:

```bash
npm run dev
```

- **Frontend:** `http://localhost:3000`
- **Backend API:** `http://localhost:5000`
- **Health Check:** `http://localhost:5000/api/health`

---

## API Reference

All protected endpoints require a valid Firebase ID token in the `Authorization: Bearer <token>` header.

| Prefix | Resource | Description |
|---|---|---|
| `/api/health` | Health | Server status and uptime check (`GET /api/health`) |
| `/api/auth` | Authentication | Session sync (`POST /session`), logout (`POST /logout`), current user (`GET /me`) |
| `/api/users` | Users | User discovery, profile lookup, and roommate search |
| `/api/profile` | Profile | Student profile updates, onboarding, and verification |
| `/api/connections` | Connections | Roommate connection requests, accept/reject, and cancellation |
| `/api/messages` | Messages | Direct and community messaging |
| `/api/communities` | Communities | Community creation, membership, and management |
| `/api/events` | Events | Campus event listing, creation, and RSVPs |
| `/api/notifications` | Notifications | User notification feed and read state |
| `/api/stats` | Statistics | Public aggregated platform metrics (`GET /api/stats`) |

---

## Testing

Run both backend and frontend test suites from the repository root:

```bash
npm test
```

Run suites individually:

```bash
# Backend integration tests (Jest + Supertest)
npm test --prefix server

# Frontend unit & component tests (CRACO + Jest + React Testing Library)
npm test --prefix client -- --watchAll=false
```

---

## Deployment

### Frontend (Vercel)

1. Connect the repository to Vercel and set the **Root Directory** to `client`.
2. Build Command: `npm run build` | Output Directory: `build`.
3. Configure `REACT_APP_API_URL` and `REACT_APP_FIREBASE_*` environment variables.

### Backend (Render)

1. Create a **Web Service** pointing to the repository and set the **Root Directory** to `server`.
2. Build Command: `npm install` | Start Command: `npm start`.
3. Configure `NODE_ENV=production`, `CLIENT_URL`, `FIREBASE_PROJECT_ID`, and `FIREBASE_SERVICE_ACCOUNT_JSON`.

---

## Security

- **Token Verification:** Protected API routes and Socket.io connections verify Firebase ID tokens via the Firebase Admin SDK.
- **Firestore Security Rules:** Collection-level access control is enforced in [`firestore.rules`](./firestore.rules).
- **Rate Limiting & Headers:** Dedicated rate limiters (`authLimiter`, `apiLimiter`) protect endpoints alongside `helmet` security headers and strict CORS origin allowlisting.

---

## License

This project is licensed under the [MIT License](LICENSE).

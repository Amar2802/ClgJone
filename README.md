# 🎓 ClgJone

ClgJone is a modern, student networking and roommate-matching platform. It allows college students to discover compatible roommates based on college, course, and lifestyle choices (e.g. sleep schedules, cleanliness habits, study routines), join college communities, RSVP to college events, and chat in real-time.

---

## 🚀 Key Features

* **Roommate Matching & Persistent Connections**: Discover and match with compatible roommates within the same college based on shared habits, preferences, and budget. Send, accept, decline, and manage persistent roommate connections (`pending`, `accepted`, `rejected`, `blocked`).
* **Profile Bookmarking**: Save and bookmark favorite roommate candidates to revisit in your connections dashboard.
* **Onboarding & Lifestyle Profile Setup**: A multi-step profile builder that establishes student course details, year, budget, and lifestyle habits (Sleep Schedule, Cleanliness, Study habits, etc.).
* **Simplified Chat Section**: Real-time communication split between **Personal Chat** (one-to-one messages) and **Community Chat** (connecting all students in the same college room) using WebSockets (Socket.io) with typing indicators and read receipts.
* **College Events Hub**: Create events for your university, view scheduled campus activities, filter by attendance or organizer, and RSVP to build connections.
* **Student Verification Badge**: Verification workflow supporting verification request via college email (automatic matching for `.edu`, `.ac.in` domains) or student ID badge uploads.
* **Centralized Account & Privacy Control**: Manage personal details, change passwords, toggle phone/email sharing visibility on your profile, or delete your account.

---

## 🛠️ Tech Stack

* **Frontend**: React, React Router Dom, Framer Motion, TailwindCSS, Lucide icons, Shadcn UI / Radix primitives
* **Backend**: Node.js, Express.js, Socket.io (WebSockets), Winston Logger, Helmet security, Express Rate Limit
* **Database**: MongoDB & Mongoose ODM
* **Testing**: Jest & Supertest (Server Integration), React Testing Library / Jest (Client Unit)
* **CI/CD**: GitHub Actions

---

## 📁 Project Structure

```
ClgJone/
├── client/                     # Frontend Application React Code
│   ├── public/                 # Icons, assets, manifest, and index.html template
│   └── src/
│       ├── components/         # Reusable UI elements (AppShell, Button, Dialog)
│       ├── context/            # AuthContext.jsx for session management
│       ├── hooks/              # Custom React hooks (toast alerts)
│       ├── pages/              # App views (Landing, Chat, Dashboard, Profile, EditProfile)
│       ├── services/           # api.js fetch wrappers (HTTP requests with Bearer auth)
│       └── utils/              # Socket connections, class name mergers
├── server/                     # Backend API & WebSocket Server
│   ├── controllers/            # Request handlers (auth, connections, profiles, events, messages)
│   ├── middleware/             # Express middlewares (auth protection, validators)
│   ├── models/                 # Mongoose schemas (User, Connection, Message, Event, Notification)
│   ├── routes/                 # Express API routes definition
│   ├── utils/                  # Winston logger, database connection resolver
│   ├── validators/             # Joi request validation schemas
│   └── tests/                  # Integration tests (auth, connections, profiles, health)
```

---

## ⚙️ Getting Started

### Prerequisites
* **Node.js** (v16.x or higher)
* **MongoDB** (local installation on port `27017` or Atlas cloud URI)
* **npm** (v8.x or higher)

### Installation
1. Clone the repository to your local machine.
2. Install all dependencies for both root, frontend, and backend packages:
   ```bash
   npm run install-all
   ```

---

## 🔑 Environment Variables Setup

Configure the environment files to set up database endpoints and connection strings.

### Server Config
Create a `.env` file in the `server/` directory:
```env
PORT=5000
MONGO_URL=mongodb://127.0.0.1:27017/clgjone
JWT_SECRET=your_jwt_secret_key_here
GOOGLE_CLIENT_ID=your_google_client_id_here
```

### Client Config
Create a `.env` file in the `client/` directory:
```env
REACT_APP_API_URL=http://localhost:5000
REACT_APP_GOOGLE_CLIENT_ID=your_google_client_id_here
```

---

## 🎮 Running the Application

To run the client and server concurrently in development mode:
```bash
# From the root folder
npm run dev
```
* **Frontend**: http://localhost:3000
* **Backend API**: http://localhost:5000

### Production Build & Launch
Build the React production assets and launch the backend in production mode:
```bash
# Build client bundle
npm run build

# Start the backend production server
npm start
```

---

## 🧪 Testing

Both client and server come equipped with automated test suites:
```bash
# Run both frontend and backend tests
npm test

# Run backend tests only
npm run test --prefix server

# Run frontend tests only
npm run test --prefix client
```

---

## 🔌 API Documentation

| Method | Endpoint | Description | Protected |
| :--- | :--- | :--- | :--- |
| **POST** | `/api/auth/signup` / `/register` | Register a new student account | No |
| **POST** | `/api/auth/login` | Log in and receive JWT token | No |
| **POST** | `/api/auth/logout` | Log out and end session | No |
| **GET** | `/api/auth/me` / `/api/users/me` | Fetch currently authenticated user | Yes |
| **GET** | `/api/users` | List students for discovery & roommate matching | Yes |
| **GET** | `/api/users/:id` | Fetch public student profile by ID | Yes |
| **PUT** | `/api/users/profile` / `/api/profile`| Update student profile & lifestyle preferences | Yes |
| **GET** | `/api/users/saved` | Get user's saved/bookmarked roommate profiles | Yes |
| **POST** | `/api/users/:userId/save` | Toggle save/bookmark for a roommate profile | Yes |
| **GET** | `/api/connections` | List user's connections (accepted, pending incoming, sent) | Yes |
| **POST** | `/api/connections/request` | Send a roommate connection request | Yes |
| **PATCH** | `/api/connections/:id` | Accept, reject, or block a connection request | Yes |
| **DELETE** | `/api/connections/:id` | Cancel or remove a connection | Yes |
| **GET** | `/api/connections/status/:targetId`| Check connection status with specific student | Yes |
| **GET** | `/api/profile` | Retrieve own profile data & completion percentage | Yes |
| **PUT** | `/api/profile/preferences` | Update roommate matching habits | Yes |
| **PUT** | `/api/profile/privacy` | Change phone, email, and social visibility settings | Yes |
| **POST** | `/api/profile/image` | Upload profile image or cover banner | Yes |
| **PUT** | `/api/profile/verify` | Submit email or ID badge verification | Yes |
| **GET** | `/api/notifications` | List user notifications & unread count | Yes |
| **PATCH** | `/api/notifications/:id/read` | Mark individual notification as read | Yes |
| **PATCH** | `/api/notifications/read-all` | Mark all user notifications as read | Yes |
| **GET** | `/api/events` | List all college events with RSVP status | Yes |
| **POST** | `/api/events` | Create a new campus event | Yes |
| **PUT** | `/api/events/:eventId/rsvp` | Toggle attending status for a campus event | Yes |
| **GET** | `/api/messages/:peerId` | Get message history in personal chat room | Yes |
| **POST** | `/api/messages` | Send a direct message | Yes |
| **GET** | `/api/messages/community` | Retrieve community message board history | Yes |
| **POST** | `/api/messages/community` | Send message to campus community room | Yes |

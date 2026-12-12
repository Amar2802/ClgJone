# ClgJone — Frontend & Backend Synchronization Report

**Date:** 2026-12-12  
**Scope:** Full-stack audit and frontend synchronization of `Amar2802/ClgJone` (`server/` & `client/`).

---

## 1. Backend Changes Discovered

Inspection of recent Git history (`9416ac6` → `2b96bca`) and the active `server/` codebase revealed the following collaborator updates:

- **Flux AI (`POST /api/ai/chat`)** — `server/routes/aiRoutes.js`, `server/services/fluxAiService.js`, `server/services/fluxTools.js`:
  - Google Gemini free-tier integration with tool calling (OpenStreetMap nearby hostels/PGs, AKTU notes, `roadmap.sh`, official docs, live events), per-user rate limiting (15 questions / 5 min), and dual-model timeout fallback.
- **AISHE College Directory (`GET /api/colleges`, `/api/colleges/states`, `/api/colleges/state-of`)** — `server/routes/collegeRoutes.js`, `server/services/collegesService.js`, `server/data/colleges.json`:
  - Public search over 55,773 Indian universities/colleges and state resolution from city/area/college names.
- **Live College Events Feed (`GET /api/events/live`)** — `server/routes/eventRoutes.js`, `server/services/liveEventsService.js`:
  - Public aggregated feed from Unstop, Devpost, and Codeforces with 3-hour caching.
- **Community Join Requests & Members-Only Messaging** — `server/routes/communityRoutes.js`, `server/controllers/communityController.js`:
  - `POST /api/communities/:id/join` now submits a `joinRequests` entry instead of immediate membership; `POST /api/communities/:id/leave` leaves or cancels a pending request.
  - Added `POST /api/communities/:id/requests/:userId/approve` and `reject` (creator-only).
  - `GET/POST /api/communities/:id/messages` enforces membership (`members` array).
  - Creator notifications are written to `users/{uid}/notifications`.
- **Shared Mobile Firestore Collections** — `client/src/services/firestore/*`:
  - Direct 1:1 chats (`chats/{id}/messages`), public chat (`community_rooms/global/messages`), connections (`connection_requests`), notifications (`users/{uid}/notifications`, `personal_message_notifications`), roommate discovery (`roommate_profiles`), and safety (`users/{uid}.blockedUsers`, `reports`).

---

## 2. Frontend and Backend Inconsistencies Identified

1. **`Chat.jsx` — Conversation cache corruption & `public` cache key**:
   - In `handleSend`, `convKey` only checked `mode === "community"` vs `personal:${peerId}`, producing `personal:undefined` in `public` mode.
   - Cache reconciliation on send spread `{ ...res, clientTempId: tempId, status: "sent" }` without checking if `res` was defined. In `personal` and `public` modes (where Firestore writes do not set `res`), this overwrote cached message objects with `undefined` fields.
2. **`Chat.jsx` — Unauthorized Socket.IO `join_community` emit**:
   - `Chat.jsx` emitted `socket.emit("join_community", selectedCommunity._id)` even when the user was not a member of the community (`!isCommunityMember`), triggering server authorization warnings.
3. **`StudentVerificationModal.jsx` — Unwired ID card upload & inaccurate toast**:
   - Selected `idFile` was stored in local state but never uploaded or sent as `documentUrl` / `documentName` to `PUT /api/profile/verify` (which supports `verificationMethod: "document"` and `documentUrl`).
   - Always displayed `"Student Account Verified!"` even when the backend returned `verificationStatus: "pending"` (e.g., non-`.edu`/`.edu.in`/`.ac.in` email without a document).
4. **`Discover.jsx` — `lookingForRoommate` & self-filter**:
   - `lookingForRoommate` ignored `s.lookingForRoommate`, `s.accommodationIntent`, and `s.preferences.accommodationIntent`.
   - Self-exclusion checked only `s._id !== user?._id` instead of `(s.uid || s._id) !== (user?.uid || user?._id)`.
5. **`useAppData.js` — `useSavedProfilesQuery` ID extraction**:
   - Mapped object items using `p._id` without falling back to `p.uid`.
6. **`.env.example` gaps**:
   - `server/.env.example` lacked `GEMINI_API_KEY`.
   - `client/.env.example` lacked `REACT_APP_CLOUDINARY_CLOUD_NAME` and `REACT_APP_CLOUDINARY_UPLOAD_PRESET`.

---

## 3. Issues Resolved & Files Modified

| File | Change |
|---|---|
| `client/src/pages/Chat.jsx` | Fixed `convKey` for `public` mode; guarded `conversationCacheRef` update when `res` is `undefined`; guarded `socket.emit("join_community", ...)` with `isCommunityMember` (and added `isCommunityMember` to `useEffect` deps). |
| `client/src/components/StudentVerificationModal.jsx` | Wired optional `idFile` upload via `uploadChatAttachment` (Cloudinary) and passed `documentUrl`, `documentName`, and `verificationMethod: "document"` to `PUT /api/profile/verify`; updated toast to reflect `verified` vs `pending`. |
| `client/src/pages/Discover.jsx` | Included `lookingForRoommate` and `accommodationIntent` in `lookingForRoommate` derivation; normalized self-filter to `s.uid || s._id`. |
| `client/src/hooks/useAppData.js` | Updated `useSavedProfilesQuery` ID mapping to `p._id || p.uid`. |
| `server/.env.example` | Documented `GEMINI_API_KEY`. |
| `client/.env.example` | Documented `REACT_APP_CLOUDINARY_CLOUD_NAME` and `REACT_APP_CLOUDINARY_UPLOAD_PRESET`. |
| `docs/FRONTEND_BACKEND_SYNC_REPORT.md` | Created this audit and synchronization report. |

---

## 4. API Endpoints Synchronized

| Endpoint | Method | Auth | Frontend Consumer(s) |
|---|---|---|---|
| `/api/auth/session` | `POST` | Firebase ID Token (`protectTokenOnly`) | `AuthContext.jsx`, `Login.jsx`, `Signup.jsx` |
| `/api/auth/logout` | `POST` | Public | `AuthContext.jsx` |
| `/api/users/me` | `GET` | `protect` | `AuthContext.jsx` |
| `/api/users` | `GET` | `protect` | `useAppData.js` (`useUsersQuery`) |
| `/api/users/saved` | `GET` | `protect` | `useAppData.js` (`useSavedProfilesQuery`) |
| `/api/users/:userId/save` | `POST` | `protect` | `useAppData.js` (`useToggleSaveMutation`) |
| `/api/users/:userId` | `GET` | `protect` | `Profile.jsx`, `Chat.jsx` |
| `/api/profile` | `GET`, `PUT`, `DELETE` | `protect` | `Profile.jsx`, `EditProfile.jsx`, `ProfileSetup.jsx`, `AccountSettings.jsx` |
| `/api/profile/preferences` | `PUT` | `protect` | `EditProfile.jsx` |
| `/api/profile/privacy` | `PUT` | `protect` | `PrivacySettings.jsx` |
| `/api/profile/verify` | `PUT` | `protect` | `StudentVerificationModal.jsx`, `AccountSettings.jsx` |
| `/api/profile/image` | `POST` | `protect` | `Profile.jsx`, `EditProfile.jsx` |
| `/api/communities` | `GET`, `POST` | `protect` | `useAppData.js`, `Communities.jsx`, `CreateCommunityModal.jsx` |
| `/api/communities/:id` | `PUT` | `protect` | `EditCommunityModal.jsx` |
| `/api/communities/:id/join`, `leave` | `POST` | `protect` | `Communities.jsx`, `Chat.jsx` |
| `/api/communities/:id/requests/:userId/approve`, `reject` | `POST` | `protect` | `Communities.jsx` |
| `/api/communities/:id/messages` | `GET`, `POST` | `protect` | `Chat.jsx` |
| `/api/events` | `GET`, `POST` | `protect` | `useAppData.js`, `Dashboard.jsx` |
| `/api/events/:eventId/rsvp` | `PUT` | `protect` | `Dashboard.jsx` |
| `/api/events/live` | `GET` | Public | `LiveEventsSection.jsx` |
| `/api/colleges`, `/api/colleges/state-of` | `GET` | Public | `CollegeSearch.jsx`, `Roommates.jsx` |
| `/api/ai/chat` | `POST` | `protect` | `AiAssistant.jsx` |
| `/api/stats` | `GET` | Public | `useAppData.js` (`useStatsQuery`) |

---

## 5. Authentication & Database Compatibility

- **Firebase Auth & Session Persistence**: `AuthContext.jsx` uses `browserLocalPersistence`, `onAuthStateChanged`, `getRedirectResult`, automatic ID token refresh on `auth:unauthorized` (`401`), and `POST /api/auth/session` fallback on `404` to keep web and mobile identities unified on Firebase UID.
- **Firestore & Dual-App Compatibility**:
  - Direct chats (`chats/{id}/messages`), public chat (`community_rooms/global/messages`), connections (`connection_requests`), and notifications (`users/{uid}/notifications`, `personal_message_notifications`) align with the mobile app's Firestore schema.
  - Note: Server-side `repositories/*.js` and `services/firestoreService.js` remain unused legacy/scaffold files (they import `firestoreDb` instead of `getFirestoreDb`), while active Express controllers call `getFirestoreDb()` directly.

---

## 6. Security Observations

- All protected REST routes and Socket.IO connections verify Firebase ID tokens via Firebase Admin SDK (`verifyIdToken`).
- No backend secrets or service account credentials are exposed to `client/`.
- **Important Note on `firestore.rules`**: The repository's `firestore.rules` file does not yet define rules for `users/{uid}/notifications`, `chat_media`, `community_media`, or `reports` (which are used by the collaborator's mobile-aligned Firestore client services). Ensure the deployed Firebase project rules in the Firebase Console include those collections before deploying rule changes from this repo.

---

## 7. Tests & Build Verification

- **Server Tests (`npm test --prefix server`)**: **6 suites passed, 32/32 tests passed** (`firebaseBackend.test.js`, `fluxAi.test.js`, `fluxAiTimeouts.test.js`, `liveEvents.test.js`, `firestoreStore.test.js`, `colleges.test.js`).
- **Client Tests (`CI=true npm test --prefix client`)**: **6 suites passed, 38/38 tests passed** (`token.test.js`, `helpers.test.js`, `miniMarkdown.test.jsx`, `api.test.js`, `firestoreIntegration.test.js`, `AuthContext.test.jsx`).
- **Client Production Build (`npm run build --prefix client`)**: Verified after final edits (see build status in final response).
- **Not Executed**: Live end-to-end browser tests against production Firebase/Gemini/Cloudinary APIs require runtime credentials and a running browser session, so only mocked/unit/integration suites and the production bundle build were executed here.

---

## 8. Required Environment Variables & Manual Configuration

- **Render (Backend)**: Ensure `GEMINI_API_KEY` is set if Flux AI (`POST /api/ai/chat`) is enabled, along with `FIREBASE_PROJECT_ID`, `FIREBASE_SERVICE_ACCOUNT_JSON` (or `GOOGLE_APPLICATION_CREDENTIALS`), and `CLIENT_URL`.
- **Vercel (Frontend)**: Ensure `REACT_APP_API_URL` and `REACT_APP_FIREBASE_*` variables are set; optionally set `REACT_APP_CLOUDINARY_CLOUD_NAME` and `REACT_APP_CLOUDINARY_UPLOAD_PRESET` to override defaults.
- **Firebase Console**: Verify `firestore.rules` deployed in Firebase Console covers `users/{uid}/notifications`, `chat_media`, `community_media`, and `reports`, and that Vercel production domains are listed in Firebase Auth Authorized Domains.

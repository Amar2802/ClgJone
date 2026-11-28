# ClgJone MongoDB Atlas → Cloud Firestore migration

> **Status: foundation only — not cut over.** The existing controllers and Mongoose models still back the live API. Do not remove the MongoDB environment variable or deploy this branch as the production database until the remaining controller/model conversion and validation work is complete.

## Target architecture

React on Vercel continues to call the Express API on Render. Express keeps JWT authentication and Socket.io. The server uses Firebase Admin SDK to access Cloud Firestore. Do not put service-account credentials in React, Vercel build variables, the repository, or a committed JSON file.

## Collections

| Firestore collection | Source collection/model | Key constraints |
|---|---|---|
| `users` | User | Keep password hashes unchanged; normalize email; preserve profile/preferences/privacy and reset fields |
| `connections` | Connection | Convert all user references to string document IDs |
| `messages` | Message | Preserve room/chat type, sender/receiver IDs, media, read state and clientTempId |
| `communities` | Community | Preserve creator/member references and membership shape |
| `events` | Event | Preserve creator, attendee/RSVP references and dates |
| `notifications` | Notification | Preserve recipient, actor, read state and timestamps |

IDs are strings in Firestore. The migration script preserves MongoDB ObjectId values as their hexadecimal string representation so references can remain stable. MongoDB dates are converted to Firestore Timestamps. The script intentionally does not delete source data.

## Setup

1. Create a Firebase project and enable Cloud Firestore in Native mode.
2. Create a dedicated service account with only the Firestore permissions needed by this backend.
3. Locally, set `FIREBASE_PROJECT_ID` and `GOOGLE_APPLICATION_CREDENTIALS` to a service-account file stored outside this repository. Never commit the credential file.
4. On Render, prefer a secure service identity / Application Default Credentials where supported. Otherwise store service-account JSON in a protected secret and load it securely at runtime; do not paste it into source code.
5. Install server dependencies with `cd server && npm install`.

## Data migration script

The initial utility is `server/scripts/migrate-mongo-to-firestore.js`. It migrates six named collections in batches and is safe by default.

- Count-only pass: `node scripts/migrate-mongo-to-firestore.js --dry-run`
- Explicit write pass: `node scripts/migrate-mongo-to-firestore.js --confirm-write`

Run these from the `server` directory with valid source MongoDB and Firebase Admin environment variables. Run against a development Firebase project first. Back up Atlas before any production migration. The utility is **not** a live replication mechanism; it does not handle writes made after a collection is read, enforce email uniqueness, or resolve application-specific data anomalies. Re-running the write pass overwrites destination documents with the source snapshot.

## Required staged rollout

1. **Inventory and backup:** back up Atlas; record counts for all six collections and inspect references and indexes.
2. **Provision:** configure a separate development Firestore database and service identity. Verify the backend can read/write a harmless test document.
3. **Convert data:** run the script in dry-run mode, then write to the development project. Compare counts, sample documents, date values, nested fields, and every relationship.
4. **Convert application code:** replace each Mongoose model/controller operation. Remove `.populate()` by fetching referenced documents; replace regex/text search with normalized search fields or a search service; replace ObjectId validation with Firestore document ID validation; replace `countDocuments`/`distinct` with explicit queries or maintained counters. Add required composite indexes.
5. **Preserve auth:** retain the existing JWT payload/expiry and API response shape. Move Mongoose pre-save normalization and bcrypt hashing into explicit service functions. Never re-hash existing bcrypt password hashes during migration. Enforce unique normalized email using a Firestore transaction and an email registry document (for example `userEmails/{normalizedEmail}`).
6. **Preserve realtime chat:** keep Socket.io rooms/events and payload contracts. Persist a message successfully to Firestore before broadcasting it. Ensure authorization for room joins and message writes is enforced server-side.
7. **Test:** run unit, route/integration, auth, authorization, CRUD, search, unread/read receipts, event RSVP, community membership, notification, and Socket.io tests. Verify Firestore indexes and production-like credentials. Record exact test commands and results.
8. **Cutover:** pause writes or implement a controlled final delta sync, compare counts, point Render to Firestore, deploy, and smoke-test. Keep Atlas backup and a documented rollback path until acceptance.
9. **Cleanup:** only after production validation, remove Mongoose, MongoDB connection code and Atlas variables, update monitoring and documentation.

## Important implementation notes

- Firebase Admin bypasses Firestore Security Rules. API authorization and IAM permissions are therefore critical; never expose Admin credentials or grant broad roles as a workaround.
- Firestore does not support arbitrary MongoDB regex queries or Mongoose `.populate()`. Prefix search requires normalized fields and carefully bounded range queries; contains/fuzzy search needs a dedicated search service.
- Firestore transactions have read/write limits. Avoid a single transaction for large migrations; this script uses batches of 400 writes.
- Firestore index definitions must be added for actual compound query patterns after the controller conversion.
- The existing controllers still import Mongoose models. This branch is not yet safe to deploy as a Firestore-only backend until that work is completed.

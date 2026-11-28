# ClgJone Shared Firestore Integration Plan

## Goal

Make the React website (Amar2802/ClgJone) and Flutter mobile app (AjiteshSinha17/clg) use the same Cloud Firestore database in Firebase project `clgjone` for all shared application data, with live updates across platforms.

This file is an implementation plan, not a claim that the migration is already complete.

## Repository findings

- Website: React, Express/Node.js, Mongoose/MongoDB, custom JWT authentication, Socket.IO. Domain models include User, Message, Connection, Community, Event and Notification.
- Mobile: Flutter. The repository configures Firebase project `clgjone`, Firebase Auth, Cloud Firestore, users, roommate_profiles, community_content, chats/messages, community_rooms and connection_requests.
- The two projects currently have separate identity patterns: the web server's users use MongoDB ObjectIds and bcrypt/JWT; the mobile uses Firebase Auth UIDs as document IDs. These IDs must not be conflated.
- The mobile repository is owned by a different GitHub account and is not writable by the connected GitHub integration. Mobile changes must be made by a collaborator or in a local checkout with permission.

## Target architecture

- One source of truth for shared product data: Cloud Firestore in Firebase project `clgjone`.
- Both clients authenticate with Firebase Authentication and read/write permitted shared data through their respective Firebase client SDKs and Firestore Security Rules.
- The Express backend remains for privileged or secret-bearing business logic (AI provider calls, email, moderation/admin tasks and any sensitive operations). It uses the Firebase Admin SDK and verifies Firebase ID tokens for incoming API requests.
- Do not use MongoDB + Firestore as two writable stores for the same entities after cutover.
- Retain Socket.IO only for ephemeral events that are not naturally represented by Firestore (e.g. transient typing indicators) if needed. Store messages and durable chat state in Firestore.

## Target collections

Use a canonical identity (Firebase Auth UID) for all `*Id` references after migration.

- `users/{uid}` — public profile fields, college information, verification state, privacy settings, timestamps. Never store passwords or private credentials in this document.
- `roommate_profiles/{uid}` — roommate preferences and discovery fields.
- `connection_requests/{requestId}` — fromUserId, toUserId, status, message, createdAt, updatedAt; allow status transitions only for sender/recipient as appropriate.
- `chats/{chatId}` — participants, createdAt, updatedAt, lastMessage preview metadata. Deterministic chat IDs or a transaction must prevent duplicate one-to-one chats.
- `chats/{chatId}/messages/{messageId}` — senderId, content, optional media metadata, createdAt, read/delivery state.
- `communities/{communityId}` — name, description, category, creatorId, memberIds or membership subcollection, timestamps.
- `community_rooms/{roomId}/messages/{messageId}` — senderId, content, media metadata, createdAt.
- `events/{eventId}` — title, description, date/time, location, organizerId, college, attendee UIDs, timestamps.
- `community_content/{contentId}` — authorId, title, description, file URLs, tags, subject, college, moderation and visibility flags, counters, timestamps.
- `posts/{postId}` — authorId, content/media references, visibility, createdAt, engagement.
- `users/{uid}/notifications/{notificationId}` — type, title, body, entity references, read, createdAt.
- `users/{uid}/devices/{deviceId}` or a bounded token list — push notification tokens. Tokens must not be public profile data.

Use Firestore Storage (Firebase Storage or the already-used Cloudinary service) for file bytes; store only file metadata/URLs in Firestore.

## Authentication migration: required before cutover

1. Enable matching Firebase Auth providers in project `clgjone` (email/password and Google as needed).
2. Move the website to Firebase Auth client SDK; mobile already uses Firebase Auth according to its dependency/configuration.
3. Do not copy bcrypt password hashes into Firestore. Do not store plaintext passwords. Existing MongoDB-only email/password accounts need a deliberate migration path: a secured account linking / password reset flow, or an Admin SDK user import followed by a documented password-reset flow. Test the exact chosen path against existing accounts.
4. Use Firebase Auth UID as the canonical ID in all shared Firestore documents and relationships.
5. For Express APIs, send the Firebase ID token as `Authorization: Bearer <idToken>` and verify with Firebase Admin SDK `verifyIdToken()`. Do not trust a client-supplied uid.
6. Keep an explicit, protected migration map from legacy MongoDB ObjectId to Firebase Auth UID during transition if old references need translation. Remove it only after every relationship and historical record has been migrated and verified.

## Migration sequence

1. Back up MongoDB and export Firestore. Inventory all controllers, routes, Mongoose models, mobile services and security rules.
2. Agree on canonical Firestore field names/types. The existing mobile schema and web Mongoose schema differ; write mapping functions rather than blindly copying documents.
3. Create a migration script that maps MongoDB users, roommate/profile fields, connections, messages, communities, events and notifications into Firestore. Generate stable IDs and map all references. Convert dates to Firestore Timestamps. Never migrate password hashes into profile documents.
4. Use a dry-run mode first; log source count, target count, unmapped references, duplicate identities and invalid records. Make the script idempotent and keep a complete backup.
5. Migrate authentication identities and establish UID mappings before moving relationship data.
6. Add indexes and deploy restrictive, emulator-tested Firestore rules.
7. Convert one feature at a time: profiles, roommate discovery, connections, chat, communities/posts/content, events, notifications.
8. During each feature migration, make one database authoritative for that feature. Avoid unconstrained dual-writes. If a temporary mirror is essential, use an outbox/idempotent worker and reconciliation; specify a removal date.
9. Test web-to-mobile and mobile-to-web writes/reads with two accounts and two active sessions, including permission-denied cases and offline/reconnect behaviour.
10. Cut over production, watch logs and usage/billing, retain the MongoDB backup for a defined rollback window, then remove Mongoose models and MongoDB credentials only after successful verification.

## Security requirements

- Replace broad rules such as unrestricted authenticated writes to community rooms/connection requests with field- and role-specific authorization.
- Chat reads must require participant membership; chat creation must validate exactly the intended participants; messages must require sender UID == request.auth.uid and membership in the parent chat.
- Users may update only allowed profile fields on their own user document. Verification status, role/admin flags, moderation flags, counters and other privileged fields must be server-controlled.
- Connection request writes must validate sender/recipient, state transitions, and prevent spoofed UIDs.
- Community content visibility, approval, deletion and counter updates must be constrained.
- Use Firebase App Check where practical, rate-limit expensive backend actions, and test rules using the Firestore Emulator.
- Firebase Admin/server SDK calls bypass Firestore Security Rules; enforce authorization in backend code and IAM on server-side access.

## Real-time requirements

Use client listeners where the UI needs live state:
- React Web SDK: `onSnapshot(queryOrDocument, onNext, onError)`.
- Flutter: Firestore `.snapshots()`.
- Unsubscribe/cancel listeners when screens or providers dispose; paginate history and limit listeners.
- Durable chat messages are documents, not Socket.IO-only events. Typing indicators/presence may use a separate ephemeral mechanism.
- Treat server timestamps as authoritative, design idempotent writes and prevent duplicate notifications.

## Acceptance checklist

- [ ] Both clients initialize the same Firebase project ID: `clgjone`.
- [ ] A single Firebase Auth UID represents the same person on web and mobile.
- [ ] Create/update a profile on web; verify the mobile screen updates without refresh.
- [ ] Create/update a roommate profile on mobile; verify web discovery reflects it live.
- [ ] Create/accept a connection request from either platform; verify the other platform updates.
- [ ] Send chat messages both directions; verify live delivery, stable ordering and participant-only access.
- [ ] Create/edit event or community content on either platform; verify visibility and moderation rules.
- [ ] Notifications and read states stay consistent across platforms.
- [ ] Unauthorized reads/writes fail in Firestore Emulator tests.
- [ ] No duplicate database writes, leaked service-account credentials, password hashes in Firestore, or secrets in client bundles.
- [ ] Web/backend and Flutter builds/tests pass; production deployment and rollback are documented.

## Official references

- Firestore listeners: https://firebase.google.com/docs/firestore/query-data/listen
- Firestore rules: https://firebase.google.com/docs/firestore/security/get-started
- Verify Firebase ID tokens: https://firebase.google.com/docs/auth/admin/verify-id-tokens
- Firebase Admin SDK: https://firebase.google.com/docs/admin/setup
- Firestore data modeling and migration notes: https://firebase.google.com/docs/firestore/firestore-for-rtdb

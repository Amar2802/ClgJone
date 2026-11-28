# ClgJone MongoDB to Cloud Firestore Migration Guide

## 1. Overview & Unified Architecture

This document provides complete instructions for the architectural migration of **ClgJone** from MongoDB to **Cloud Firestore**, unifying the database across both the **React Web Application** and the **Flutter Mobile Application** (`https://github.com/AjiteshSinha17/clg`).

### Architecture Comparison

| Component | Legacy Architecture | Target Unified Architecture |
|---|---|---|
| **Primary Database** | MongoDB Atlas / Local MongoDB | **Cloud Firestore** (`clgjone`) |
| **Authentication** | Independent JWT / Local Mongo Users | **Firebase Authentication** (Shared UIDs) |
| **Web Realtime** | Socket.IO | **Cloud Firestore Listeners + Socket.IO** |
| **Mobile Realtime** | Firebase RTDB / Cloud Firestore | **Cloud Firestore Listeners + Firebase RTDB** |
| **Backend Data Access** | Mongoose ORM | **Firestore Repositories (Firebase Admin SDK)** |

---

## 2. Shared Firebase Project Configuration

Both the React website and Flutter mobile app connect to the same Firebase project:
- **Project ID**: `clgjone`
- **Auth Domain**: `clgjone.firebaseapp.com`
- **Storage Bucket**: `clgjone.firebasestorage.app`

### Environment Variables
For local development and deployment, configure the following in your `.env`:

```env
# Client Configuration
REACT_APP_FIREBASE_API_KEY=AIzaSyCejo7RzydwU_Bc-TVyRf3j-E9QoC-NCRI
REACT_APP_FIREBASE_AUTH_DOMAIN=clgjone.firebaseapp.com
REACT_APP_FIREBASE_PROJECT_ID=clgjone
REACT_APP_FIREBASE_STORAGE_BUCKET=clgjone.firebasestorage.app
REACT_APP_FIREBASE_MESSAGING_SENDER_ID=880784295838
REACT_APP_FIREBASE_APP_ID=1:880784295838:web:ee91184b54bbbbe0af788f

# Server Configuration
FIREBASE_PROJECT_ID=clgjone
# Optional for production server credentials:
# FIREBASE_SERVICE_ACCOUNT_JSON={"type":"service_account",...}
# GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json
```

---

## 3. Unified Firestore Collection Structure

All collections are designed for 100% interoperability with the Flutter mobile application:

### `users/{uid}`
Canonical user profile for both web and mobile students.
- `uid`: Firebase Auth UID
- `email`: Normalized student email
- `name`: Full name
- `avatarUrl`: Profile image URL
- `college`, `branch`, `year`, `gender`, `bio`, `city`, `area`
- `verificationStatus`: `"not_verified" | "pending" | "verified"`
- `isLookingForRoommate`: boolean
- `cleanlinessLevel`: number (1-5)
- `sleepSchedule`: `"early_bird" | "night_owl" | "flexible"`
- `smoking`, `drinking`: preferences
- `savedProfiles`: array of bookmarked student UIDs

### `roommate_profiles/{uid}`
Optimized collection for roommate matching and search:
- `userId`: Matches `uid`
- `userName`, `userCollege`, `userAvatarUrl`, `userGender`
- `city`, `area`, `budgetMin`, `budgetMax`, `interestTags`
- `lookingForRoommate`: true

### `chats/{chatId}` and `chats/{chatId}/messages/{messageId}`
1:1 conversations between students:
- `participants`: `[uidA, uidB]`
- `lastMessage`: Text preview of recent message
- `lastMessageTime`: Server timestamp
- `unreadCounts`: `{ [uid]: number }`
- Subcollection `messages`:
  - `senderId`, `receiverId`, `content`, `type`, `imageUrl`, `isRead`, `timestamp`

### `connection_requests/{requestId}`
Roommate connect requests:
- `fromUserId`: Requester UID
- `toUserId`: Target UID
- `status`: `"pending" | "accepted" | "rejected"`
- `message`: Intro note

### `community_rooms/{roomId}` and `messages/{messageId}`
Campus community hubs (e.g., `global`, `campus-tech`):
- `id`: Room identifier
- `name`: Channel name
- `members`: Array of student UIDs
- Subcollection `messages`: Real-time room chat

### `events/{eventId}`
College campus events:
- `title`, `description`, `date`, `location`, `college`, `organizerId`, `attendees`

### `notifications/{notificationId}`
In-app student notifications:
- `userId`: Target recipient UID
- `type`: `"connection_request" | "connection_accepted" | "message" | "event"`
- `message`, `isRead`, `createdAt`

---

## 4. Running the Data Migration

The migration engine safely reads existing MongoDB records, transforms them to match the Flutter/Firestore schema, and imports them idempotently into Cloud Firestore.

### Prerequisites
1. Ensure `MONGO_URI` is set in `server/.env` if migrating from an active MongoDB database.
2. Ensure Firebase Admin credentials or Application Default Credentials (ADC) are configured.

### Step 1: Run Dry-Run Validation
Run a non-destructive dry-run to preview counts, validate mappings, and verify reference integrity without modifying Firestore:

```bash
cd server
npm run migrate:firestore -- --dry-run
```

### Step 2: Run Live Migration
Once dry-run results are verified, execute the live migration:

```bash
cd server
npm run migrate:firestore
```

The script will output a complete reconciliation report detailing migrated, skipped, duplicate, and failed record counts.

---

## 5. Security Rules & Index Deployment

Deploy the provided Firestore rules and indexes using the Firebase CLI:

```bash
firebase deploy --only firestore:rules,firestore:indexes
```

The deployed rules enforce:
- Authenticated read access for students.
- Strict ownership checks (`request.auth.uid == userId`) for personal updates.
- Conversation confidentiality (only chat participants can read message subcollections).
- Connection request lifecycle integrity (only recipient can accept/reject).

---

## 6. Rollback & Recovery Strategy

- **MongoDB Data Preservation**: The migration engine only reads from MongoDB; it never modifies, truncates, or drops MongoDB collections.
- **Rollback Option**: If any issue arises, the original MongoDB database remains intact.
- **Idempotency**: The migration engine merges data using deterministic document IDs (`users/{uid}`, `roommate_profiles/{uid}`, `chat_{uid1}_{uid2}`), allowing it to be rerun safely without creating duplicates.

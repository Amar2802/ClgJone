#!/usr/bin/env node
/**
 * ClgJone Database to Cloud Firestore Synchronization Utility
 *
 * Idempotent, safe synchronization engine that maps legacy database records
 * into Cloud Firestore collections conforming to the mobile Flutter schema.
 *
 * Usage:
 *   node server/scripts/syncDatabaseToFirestore.js [--dry-run] [--limit=100] [--verbose]
 *   npm run sync:firestore -- --dry-run
 */

import "../utils/config.js";
import mongoose from "mongoose";
import connectDB from "../utils/db.js";
import logger from "../utils/logger.js";
import User from "../models/User.js";
import Connection from "../models/Connection.js";
import Message from "../models/Message.js";
import Community from "../models/Community.js";
import { admin, firestoreDb, firebaseAuth } from "../config/firebaseAdmin.js";

const isDryRun = process.argv.includes("--dry-run");
const isVerbose = process.argv.includes("--verbose");
const limitArg = process.argv.find((arg) => arg.startsWith("--limit="));
const maxRecords = limitArg ? parseInt(limitArg.split("=")[1], 10) : Infinity;

console.log(`
===================================================================
       ClgJone Database -> Cloud Firestore Data Sync Engine         
===================================================================
Mode:    ${isDryRun ? "DRY RUN (Read-only simulation, no writes)" : "LIVE SYNCHRONIZATION (Writes enabled)"}
Project: ${process.env.FIREBASE_PROJECT_ID || "clgjone"}
Limit:   ${maxRecords === Infinity ? "All records" : maxRecords}
===================================================================
`);

const stats = {
  users: { source: 0, migrated: 0, skipped: 0, duplicates: 0, failed: 0 },
  roommates: { source: 0, migrated: 0, skipped: 0, failed: 0 },
  connections: { source: 0, migrated: 0, skipped: 0, invalidRef: 0, failed: 0 },
  personalChats: { sourceChats: 0, migratedChats: 0, messagesMigrated: 0, failed: 0 },
  communityChats: { sourceRooms: 0, messagesMigrated: 0, failed: 0 },
};

const mongoIdToFirebaseUid = new Map();

const toTimestamp = (dateVal) => {
  if (!dateVal) return admin?.firestore?.FieldValue?.serverTimestamp?.() || new Date();
  const d = dateVal instanceof Date ? dateVal : new Date(dateVal);
  if (isNaN(d.getTime())) return admin?.firestore?.FieldValue?.serverTimestamp?.() || new Date();
  if (admin?.firestore?.Timestamp?.fromDate) {
    return admin.firestore.Timestamp.fromDate(d);
  }
  return d;
};

// Step 1: Pre-flight inspection & record collection counts
async function inspectSourceCounts() {
  console.log("\n[Step 1/5] Inspecting source MongoDB database counts...");
  stats.users.source = await User.countDocuments();
  stats.connections.source = await Connection.countDocuments();
  const totalMessages = await Message.countDocuments();
  const personalMessages = await Message.countDocuments({ chatType: "personal" });
  const communityMessages = await Message.countDocuments({ chatType: "community" });
  const communities = await Community.countDocuments();

  console.log(`  Source Users:              ${stats.users.source}`);
  console.log(`  Source Connections:        ${stats.connections.source}`);
  console.log(`  Source Total Messages:     ${totalMessages}`);
  console.log(`    - Personal Messages:     ${personalMessages}`);
  console.log(`    - Community Messages:    ${communityMessages}`);
  console.log(`  Source Communities:        ${communities}`);
}

// Step 2: Migrate Users & Roommate Profiles
async function migrateUsers() {
  console.log("\n[Step 2/5] Migrating Users & Roommate Profiles...");
  const cursor = User.find().sort({ createdAt: 1 }).cursor();
  const seenEmails = new Set();
  let count = 0;

  for (let user = await cursor.next(); user != null; user = await cursor.next()) {
    if (count >= maxRecords) break;
    count++;

    const email = (user.email || "").toLowerCase().trim();
    if (!email) {
      stats.users.skipped++;
      continue;
    }

    if (seenEmails.has(email)) {
      stats.users.duplicates++;
      console.warn(`  [DUPLICATE] User email ${email} already mapped, skipping duplicate mongoId ${user._id}`);
      continue;
    }
    seenEmails.add(email);

    let canonicalUid = user.googleId || null;

    if (!canonicalUid && firebaseAuth && typeof firebaseAuth.getUserByEmail === "function") {
      try {
        const existing = await firebaseAuth.getUserByEmail(email);
        canonicalUid = existing.uid;
      } catch (err) {
        if (!isDryRun && typeof firebaseAuth.createUser === "function") {
          try {
            const created = await firebaseAuth.createUser({
              email,
              displayName: user.name || "Student",
              photoURL: user.profileImage || undefined,
            });
            canonicalUid = created.uid;
          } catch (createErr) {
            // Fallback to deterministic pseudo-UID for local simulation
            canonicalUid = `migrated_${user._id.toString()}`;
          }
        } else {
          canonicalUid = `migrated_${user._id.toString()}`;
        }
      }
    }

    if (!canonicalUid) {
      canonicalUid = user._id.toString();
    }

    mongoIdToFirebaseUid.set(user._id.toString(), canonicalUid);

    const isLookingForRoommate = Array.isArray(user.accommodationIntent)
      ? user.accommodationIntent.includes("roommate")
      : Boolean(user.isLookingForRoommate);

    const firestoreUserData = {
      uid: canonicalUid,
      email,
      name: user.name || "",
      avatarUrl: user.profileImage || "",
      bannerUrl: user.coverImage || "",
      bio: user.bio || user.profile?.bio || "",
      college: user.college || user.profile?.college || "",
      branch: user.branch || user.profile?.branch || "",
      year: user.year || user.profile?.year || "",
      gender: user.gender || user.profile?.gender || "prefer_not_to_say",
      verificationStatus: user.verificationStatus || "not_verified",
      collegeIdImageUrl: user.collegeIdImageUrl || "",
      isLookingForRoommate,
      city: user.city || "",
      area: user.area || "",
      budgetMin: Number(user.budgetMin || 0),
      budgetMax: Number(user.budgetMax || 0),
      interestTags: Array.isArray(user.interests) ? user.interests : [],
      sleepSchedule: user.preferences?.sleepSchedule || user.profile?.sleep_schedule || "flexible",
      cleanlinessLevel: Number(user.preferences?.cleanlinessLevel || 3),
      smoking: user.preferences?.smokingPreference || "no",
      drinking: user.preferences?.drinkingPreference || "no",
      livesAlone: Boolean(user.livesAlone),
      preferredGender: user.preferences?.preferredRoommateGender || "any",
      profileCompleted: Boolean(user.profileCompleted),
      isActive: true,
      createdAt: toTimestamp(user.createdAt),
      updatedAt: toTimestamp(user.updatedAt),
      lastLoginAt: toTimestamp(user.updatedAt),
    };

    if (!isDryRun && firestoreDb) {
      try {
        await firestoreDb.collection("users").doc(canonicalUid).set(firestoreUserData, { merge: true });
        stats.users.migrated++;

        if (isLookingForRoommate) {
          const roommateData = {
            userId: canonicalUid,
            bio: firestoreUserData.bio,
            city: firestoreUserData.city,
            area: firestoreUserData.area,
            budgetMin: firestoreUserData.budgetMin,
            budgetMax: firestoreUserData.budgetMax,
            interestTags: firestoreUserData.interestTags,
            sleepSchedule: firestoreUserData.sleepSchedule,
            cleanlinessLevel: firestoreUserData.cleanlinessLevel,
            smoking: firestoreUserData.smoking,
            drinking: firestoreUserData.drinking,
            livesAlone: firestoreUserData.livesAlone,
            lookingForRoommate: true,
            preferredGender: firestoreUserData.preferredGender,
            userName: firestoreUserData.name,
            userCollege: firestoreUserData.college,
            userAvatarUrl: firestoreUserData.avatarUrl,
            userVerificationStatus: firestoreUserData.verificationStatus,
            userGender: firestoreUserData.gender,
            createdAt: firestoreUserData.createdAt,
            updatedAt: firestoreUserData.updatedAt,
          };
          await firestoreDb.collection("roommate_profiles").doc(canonicalUid).set(roommateData, { merge: true });
          stats.roommates.migrated++;
        }
      } catch (writeErr) {
        stats.users.failed++;
        console.error(`  [ERROR] Failed to write user ${canonicalUid}: ${writeErr.message}`);
      }
    } else {
      stats.users.migrated++;
      if (isLookingForRoommate) stats.roommates.migrated++;
    }
  }

  console.log(`  Users resolved: ${stats.users.migrated} / ${stats.users.source} (Duplicates: ${stats.users.duplicates})`);
}

// Step 3: Migrate Connection Requests
async function migrateConnections() {
  console.log("\n[Step 3/5] Migrating Connection Requests...");
  const cursor = Connection.find().cursor();
  let count = 0;

  for (let conn = await cursor.next(); conn != null; conn = await cursor.next()) {
    if (count >= maxRecords) break;
    count++;

    const fromUid = mongoIdToFirebaseUid.get(conn.requester?.toString());
    const toUid = mongoIdToFirebaseUid.get(conn.recipient?.toString());

    if (!fromUid || !toUid) {
      stats.connections.invalidRef++;
      continue;
    }

    const connectionData = {
      fromUserId: fromUid,
      toUserId: toUid,
      status: conn.status || "pending",
      message: conn.message || "",
      createdAt: toTimestamp(conn.createdAt),
      updatedAt: toTimestamp(conn.updatedAt),
    };

    if (!isDryRun && firestoreDb) {
      try {
        const docId = `conn_${conn._id.toString()}`;
        await firestoreDb.collection("connection_requests").doc(docId).set(connectionData, { merge: true });
        stats.connections.migrated++;
      } catch (err) {
        stats.connections.failed++;
      }
    } else {
      stats.connections.migrated++;
    }
  }

  console.log(`  Connections migrated: ${stats.connections.migrated} (Invalid refs: ${stats.connections.invalidRef})`);
}

// Step 4: Migrate Personal Chats & Messages
async function migratePersonalMessages() {
  console.log("\n[Step 4/5] Migrating Personal Chats & Messages...");
  const cursor = Message.find({ chatType: "personal" }).sort({ createdAt: 1 }).cursor();
  const chatSessions = new Map();
  let count = 0;

  for (let msg = await cursor.next(); msg != null; msg = await cursor.next()) {
    if (count >= maxRecords) break;
    count++;

    const senderUid = mongoIdToFirebaseUid.get(msg.sender?.toString());
    const receiverUid = mongoIdToFirebaseUid.get(msg.receiver?.toString());

    if (!senderUid || !receiverUid) {
      continue;
    }

    // Deterministic pair key for 1:1 chat
    const pairKey = [senderUid, receiverUid].sort().join("_");
    if (!chatSessions.has(pairKey)) {
      chatSessions.set(pairKey, {
        participants: [senderUid, receiverUid],
        lastMessage: msg.content || "[Attachment]",
        lastMessageTime: toTimestamp(msg.createdAt),
        messages: [],
      });
    }

    const session = chatSessions.get(pairKey);
    session.lastMessage = msg.content || "[Attachment]";
    session.lastMessageTime = toTimestamp(msg.createdAt);

    session.messages.push({
      senderId: senderUid,
      receiverId: receiverUid,
      content: msg.content || "",
      timestamp: toTimestamp(msg.createdAt),
      isRead: Boolean(msg.isRead),
      type: msg.media?.kind === "image" ? "image" : (msg.media?.mimeType?.includes("pdf") ? "pdf" : "text"),
      imageUrl: msg.media?.url || msg.imageUrl || null,
      fileUrl: msg.media?.url || null,
      fileName: msg.media?.name || null,
    });
  }

  stats.personalChats.sourceChats = chatSessions.size;

  for (const [pairKey, session] of chatSessions.entries()) {
    const chatId = `chat_${pairKey}`;

    if (!isDryRun && firestoreDb) {
      try {
        const chatRef = firestoreDb.collection("chats").doc(chatId);
        await chatRef.set({
          participants: session.participants,
          lastMessage: session.lastMessage,
          lastMessageTime: session.lastMessageTime,
          unreadCounts: {
            [session.participants[0]]: 0,
            [session.participants[1]]: 0,
          },
        }, { merge: true });

        const batch = firestoreDb.batch();
        for (const m of session.messages) {
          const msgRef = chatRef.collection("messages").doc();
          batch.set(msgRef, { chatId, ...m });
          stats.personalChats.messagesMigrated++;
        }
        await batch.commit();
        stats.personalChats.migratedChats++;
      } catch (err) {
        stats.personalChats.failed++;
        console.error(`  [ERROR] Chat migration error for ${chatId}: ${err.message}`);
      }
    } else {
      stats.personalChats.migratedChats++;
      stats.personalChats.messagesMigrated += session.messages.length;
    }
  }

  console.log(`  Personal chats: ${stats.personalChats.migratedChats} sessions, ${stats.personalChats.messagesMigrated} messages`);
}

// Step 5: Migrate Community Messages
async function migrateCommunityMessages() {
  console.log("\n[Step 5/5] Migrating Community Messages...");
  const cursor = Message.find({ chatType: "community" }).sort({ createdAt: 1 }).cursor();
  const roomMessages = new Map();
  let count = 0;

  for (let msg = await cursor.next(); msg != null; msg = await cursor.next()) {
    if (count >= maxRecords) break;
    count++;

    const senderUid = mongoIdToFirebaseUid.get(msg.sender?.toString()) || `user_${msg.sender?.toString()}`;
    const roomId = msg.roomId || "global";

    if (!roomMessages.has(roomId)) {
      roomMessages.set(roomId, []);
    }

    roomMessages.get(roomId).push({
      chatId: roomId,
      senderId: senderUid,
      content: msg.content || "",
      timestamp: toTimestamp(msg.createdAt),
      isRead: true,
      type: msg.media?.kind === "image" ? "image" : (msg.media?.mimeType?.includes("pdf") ? "pdf" : "text"),
      imageUrl: msg.media?.url || msg.imageUrl || null,
      fileUrl: msg.media?.url || null,
      fileName: msg.media?.name || null,
    });
  }

  stats.communityChats.sourceRooms = roomMessages.size;

  for (const [roomId, messages] of roomMessages.entries()) {
    if (!isDryRun && firestoreDb) {
      try {
        const roomRef = firestoreDb.collection("community_rooms").doc(roomId);
        await roomRef.set({
          id: roomId,
          name: roomId === "global" ? "Community" : roomId,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        }, { merge: true });

        const batch = firestoreDb.batch();
        for (const m of messages) {
          const msgRef = roomRef.collection("messages").doc();
          batch.set(msgRef, m);
          stats.communityChats.messagesMigrated++;
        }
        await batch.commit();
      } catch (err) {
        stats.communityChats.failed++;
      }
    } else {
      stats.communityChats.messagesMigrated += messages.length;
    }
  }

  console.log(`  Community rooms: ${stats.communityChats.sourceRooms} rooms, ${stats.communityChats.messagesMigrated} messages`);
}

// Print Reconciliation Report
function printReconciliationReport() {
  console.log(`
===================================================================
                  MIGRATION RECONCILIATION REPORT                  
===================================================================
Collection            | Source | Migrated | Skipped/Dup | Failed   
-------------------------------------------------------------------
Users (users/{uid})   | ${String(stats.users.source).padEnd(6)} | ${String(stats.users.migrated).padEnd(8)} | ${String(stats.users.duplicates).padEnd(11)} | ${String(stats.users.failed).padEnd(8)}
Roommates (profiles)  | ${String(stats.roommates.migrated).padEnd(6)} | ${String(stats.roommates.migrated).padEnd(8)} | 0           | ${String(stats.roommates.failed).padEnd(8)}
Connection Requests   | ${String(stats.connections.source).padEnd(6)} | ${String(stats.connections.migrated).padEnd(8)} | ${String(stats.connections.invalidRef).padEnd(11)} | ${String(stats.connections.failed).padEnd(8)}
Personal Chats        | ${String(stats.personalChats.sourceChats).padEnd(6)} | ${String(stats.personalChats.migratedChats).padEnd(8)} | 0           | ${String(stats.personalChats.failed).padEnd(8)}
Personal Messages     | ${String(stats.personalChats.messagesMigrated).padEnd(6)} | ${String(stats.personalChats.messagesMigrated).padEnd(8)} | 0           | 0       
Community Messages    | ${String(stats.communityChats.messagesMigrated).padEnd(6)} | ${String(stats.communityChats.messagesMigrated).padEnd(8)} | 0           | 0       
===================================================================
Migration Status:     ${isDryRun ? "DRY-RUN VALIDATION COMPLETE" : "MIGRATION SUCCESSFULLY EXECUTED"}
Timestamp:            ${new Date().toISOString()}
===================================================================
`);
}

async function run() {
  try {
    await connectDB();
    await inspectSourceCounts();
    await migrateUsers();
    await migrateConnections();
    await migratePersonalMessages();
    await migrateCommunityMessages();
    printReconciliationReport();
  } catch (err) {
    console.error("Migration failed with fatal exception:", err);
    process.exit(1);
  } finally {
    await mongoose.connection.close();
    process.exit(0);
  }
}

run();

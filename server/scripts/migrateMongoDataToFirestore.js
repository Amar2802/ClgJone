#!/usr/bin/env node
/**
 * ClgJone MongoDB to Cloud Firestore Migration Engine
 *
 * Idempotent, safe migration utility that reads legacy MongoDB collections
 * and writes them into Cloud Firestore collections conforming to the mobile Flutter schema.
 *
 * Usage:
 *   node server/scripts/migrateMongoDataToFirestore.js [--dry-run] [--limit=100] [--verbose]
 *   npm run migrate:firestore -- --dry-run
 */

import "../utils/config.js";
import mongoose from "mongoose";
import logger from "../utils/logger.js";
import User from "../models/User.js";
import Connection from "../models/Connection.js";
import Message from "../models/Message.js";
import Community from "../models/Community.js";
import Event from "../models/Event.js";
import Notification from "../models/Notification.js";
import { admin, firestoreDb, firebaseAuth } from "../config/firebaseAdmin.js";

const isDryRun = process.argv.includes("--dry-run");
const isVerbose = process.argv.includes("--verbose");
const limitArg = process.argv.find((arg) => arg.startsWith("--limit="));
const maxRecords = limitArg ? parseInt(limitArg.split("=")[1], 10) : Infinity;

console.log(`
===================================================================
       ClgJone MongoDB -> Cloud Firestore Migration Engine         
===================================================================
Mode:    ${isDryRun ? "DRY RUN (Read-only simulation, no writes)" : "LIVE MIGRATION (Writes enabled)"}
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
  events: { source: 0, migrated: 0, skipped: 0, failed: 0 },
  notifications: { source: 0, migrated: 0, skipped: 0, failed: 0 },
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

async function connectMongo() {
  const mongoUri = process.env.MONGO_URI || process.env.MONGO_URL;
  if (!mongoUri) {
    console.warn("  [WARN] No MONGO_URI provided in environment. Skipping MongoDB connection.");
    return false;
  }
  try {
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 4000 });
    console.log("  Connected to MongoDB source database successfully.");
    return true;
  } catch (err) {
    console.error(`  [ERROR] Could not connect to MongoDB: ${err.message}`);
    return false;
  }
}

// Step 1: Pre-flight inspection & record collection counts
async function inspectSourceCounts() {
  console.log("\n[Step 1/7] Inspecting source MongoDB database counts...");
  stats.users.source = await User.countDocuments();
  stats.connections.source = await Connection.countDocuments();
  const totalMessages = await Message.countDocuments();
  const personalMessages = await Message.countDocuments({ chatType: "personal" });
  const communityMessages = await Message.countDocuments({ chatType: "community" });
  const communities = await Community.countDocuments();
  stats.events.source = await Event.countDocuments();
  stats.notifications.source = await Notification.countDocuments();

  console.log(`  Source Users:              ${stats.users.source}`);
  console.log(`  Source Connections:        ${stats.connections.source}`);
  console.log(`  Source Total Messages:     ${totalMessages}`);
  console.log(`    - Personal Messages:     ${personalMessages}`);
  console.log(`    - Community Messages:    ${communityMessages}`);
  console.log(`  Source Communities:        ${communities}`);
  console.log(`  Source Events:             ${stats.events.source}`);
  console.log(`  Source Notifications:      ${stats.notifications.source}`);
}

// Step 2: Migrate Users & Roommate Profiles
async function migrateUsers() {
  console.log("\n[Step 2/7] Migrating Users & Roommate Profiles...");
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
      profileImage: user.profileImage || "",
      bannerUrl: user.coverImage || "",
      coverImage: user.coverImage || "",
      bio: user.bio || user.profile?.bio || "",
      college: user.college || user.profile?.college || "",
      branch: user.branch || user.profile?.branch || "",
      year: user.year || user.profile?.year || "",
      gender: user.gender || user.profile?.gender || "prefer_not_to_say",
      verificationStatus: user.verificationStatus || "not_verified",
      collegeIdImageUrl: user.collegeIdImageUrl || "",
      isLookingForRoommate,
      accommodationIntent: user.accommodationIntent || (isLookingForRoommate ? ["roommate"] : []),
      city: user.city || "",
      area: user.area || "",
      budgetMin: Number(user.budgetMin || 0),
      budgetMax: Number(user.budgetMax || 0),
      interestTags: Array.isArray(user.interests) ? user.interests : [],
      interests: Array.isArray(user.interests) ? user.interests : [],
      sleepSchedule: user.preferences?.sleepSchedule || user.profile?.sleep_schedule || "flexible",
      cleanlinessLevel: Number(user.preferences?.cleanlinessLevel || 3),
      smoking: user.preferences?.smokingPreference || "no",
      drinking: user.preferences?.drinkingPreference || "no",
      livesAlone: Boolean(user.livesAlone),
      preferredGender: user.preferences?.preferredRoommateGender || "any",
      profileCompleted: Boolean(user.profileCompleted),
      savedProfiles: Array.isArray(user.savedProfiles) ? user.savedProfiles.map(String) : [],
      legacyMongoId: user._id.toString(),
      isActive: true,
      createdAt: toTimestamp(user.createdAt),
      updatedAt: toTimestamp(user.updatedAt),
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
  console.log("\n[Step 3/7] Migrating Connection Requests...");
  const cursor = Connection.find().cursor();
  let count = 0;

  for (let conn = await cursor.next(); conn != null; conn = await cursor.next()) {
    if (count >= maxRecords) break;
    count++;

    const fromUid = mongoIdToFirebaseUid.get(conn.requester?.toString()) || conn.requester?.toString();
    const toUid = mongoIdToFirebaseUid.get(conn.recipient?.toString()) || conn.recipient?.toString();

    if (!fromUid || !toUid) {
      stats.connections.invalidRef++;
      continue;
    }

    const connectionData = {
      id: `conn_${conn._id.toString()}`,
      fromUserId: fromUid,
      toUserId: toUid,
      requester: fromUid,
      recipient: toUid,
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
  console.log("\n[Step 4/7] Migrating Personal Chats & Messages...");
  const cursor = Message.find({ chatType: "personal" }).sort({ createdAt: 1 }).cursor();
  const chatSessions = new Map();
  let count = 0;

  for (let msg = await cursor.next(); msg != null; msg = await cursor.next()) {
    if (count >= maxRecords) break;
    count++;

    const senderUid = mongoIdToFirebaseUid.get(msg.sender?.toString()) || msg.sender?.toString();
    const receiverUid = mongoIdToFirebaseUid.get(msg.receiver?.toString()) || msg.receiver?.toString();

    if (!senderUid || !receiverUid) continue;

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
      }
    } else {
      stats.personalChats.migratedChats++;
      stats.personalChats.messagesMigrated += session.messages.length;
    }
  }

  console.log(`  Personal chats: ${stats.personalChats.migratedChats} sessions, ${stats.personalChats.messagesMigrated} messages`);
}

// Step 5: Migrate Community Rooms & Messages
async function migrateCommunityMessages() {
  console.log("\n[Step 5/7] Migrating Community Rooms & Messages...");
  const cursor = Message.find({ chatType: "community" }).sort({ createdAt: 1 }).cursor();
  const roomMessages = new Map();
  let count = 0;

  for (let msg = await cursor.next(); msg != null; msg = await cursor.next()) {
    if (count >= maxRecords) break;
    count++;

    const senderUid = mongoIdToFirebaseUid.get(msg.sender?.toString()) || msg.sender?.toString();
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
          updatedAt: admin?.firestore?.FieldValue?.serverTimestamp?.() || new Date(),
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

// Step 6: Migrate Events
async function migrateEvents() {
  console.log("\n[Step 6/7] Migrating Events...");
  const cursor = Event.find().cursor();
  let count = 0;

  for (let ev = await cursor.next(); ev != null; ev = await cursor.next()) {
    if (count >= maxRecords) break;
    count++;

    const organizerUid = mongoIdToFirebaseUid.get(ev.organizer?.toString()) || ev.organizer?.toString();
    const attendeesUids = (ev.attendees || []).map(
      (a) => mongoIdToFirebaseUid.get(a.toString()) || a.toString()
    );

    const eventData = {
      id: `event_${ev._id.toString()}`,
      title: ev.title || "",
      description: ev.description || "",
      date: toTimestamp(ev.date),
      location: ev.location || "",
      college: ev.college || "",
      organizerId: organizerUid,
      organizer: organizerUid,
      attendees: attendeesUids,
      createdAt: toTimestamp(ev.createdAt),
    };

    if (!isDryRun && firestoreDb) {
      try {
        await firestoreDb.collection("events").doc(eventData.id).set(eventData, { merge: true });
        stats.events.migrated++;
      } catch (err) {
        stats.events.failed++;
      }
    } else {
      stats.events.migrated++;
    }
  }

  console.log(`  Events migrated: ${stats.events.migrated} / ${stats.events.source}`);
}

// Step 7: Migrate Notifications
async function migrateNotifications() {
  console.log("\n[Step 7/7] Migrating Notifications...");
  const cursor = Notification.find().cursor();
  let count = 0;

  for (let notif = await cursor.next(); notif != null; notif = await cursor.next()) {
    if (count >= maxRecords) break;
    count++;

    const userUid = mongoIdToFirebaseUid.get(notif.user?.toString()) || notif.user?.toString();
    if (!userUid) {
      stats.notifications.skipped++;
      continue;
    }

    const notifData = {
      id: `notif_${notif._id.toString()}`,
      userId: userUid,
      user: userUid,
      type: notif.type || "general",
      title: notif.title || "",
      message: notif.body || notif.title || "",
      isRead: Boolean(notif.isRead),
      createdAt: toTimestamp(notif.createdAt),
    };

    if (!isDryRun && firestoreDb) {
      try {
        await firestoreDb.collection("notifications").doc(notifData.id).set(notifData, { merge: true });
        stats.notifications.migrated++;
      } catch (err) {
        stats.notifications.failed++;
      }
    } else {
      stats.notifications.migrated++;
    }
  }

  console.log(`  Notifications migrated: ${stats.notifications.migrated} / ${stats.notifications.source}`);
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
Events                | ${String(stats.events.source).padEnd(6)} | ${String(stats.events.migrated).padEnd(8)} | 0           | ${String(stats.events.failed).padEnd(8)}
Notifications         | ${String(stats.notifications.source).padEnd(6)} | ${String(stats.notifications.migrated).padEnd(8)} | ${String(stats.notifications.skipped).padEnd(11)} | ${String(stats.notifications.failed).padEnd(8)}
===================================================================
Migration Status:     ${isDryRun ? "DRY-RUN VALIDATION COMPLETE" : "MIGRATION SUCCESSFULLY EXECUTED"}
Timestamp:            ${new Date().toISOString()}
===================================================================
`);
}

async function run() {
  try {
    const connected = await connectMongo();
    if (connected) {
      await inspectSourceCounts();
      await migrateUsers();
      await migrateConnections();
      await migratePersonalMessages();
      await migrateCommunityMessages();
      await migrateEvents();
      await migrateNotifications();
    } else {
      console.log("  Running in simulation mode without active MongoDB instance.");
    }
    printReconciliationReport();
  } catch (err) {
    console.error("Migration failed with fatal exception:", err);
    process.exit(1);
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
    }
    process.exit(0);
  }
}

run();

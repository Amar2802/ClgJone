import { getFirestoreDb, FieldValue } from "../config/firebaseAdmin.js";
import { docToObj, batchGetUsersMap } from "../utils/firestoreHelpers.js";
import logger from "../utils/logger.js";

export const createEvent = async (req, res, next) => {
  try {
    const { title, description, date, location } = req.body;
    const college = req.user.profile?.college || "";
    if (!college) {
      res.status(400);
      throw new Error("You must complete your profile (setup college) to create events");
    }

    const db = getFirestoreDb();
    const now = FieldValue.serverTimestamp();
    const ref = await db.collection("events").add({
      title: title.trim(),
      description: description.trim(),
      date: new Date(date).toISOString(),
      location: location.trim(),
      organizer: req.user.uid,
      college,
      attendees: [req.user.uid],
      createdAt: now,
      updatedAt: now,
    });

    const snap = await ref.get();
    const created = docToObj(snap);
    logger.info(`Event created: "${title}" by organizer ${req.user.email}`);
    res.status(201).json({
      ...created,
      organizer: { _id: req.user.uid, uid: req.user.uid, name: req.user.name },
    });
  } catch (error) {
    next(error);
  }
};

export const getEvents = async (req, res, next) => {
  try {
    const college = req.user.profile?.college || "";
    if (!college) {
      return res.json([]);
    }

    const db = getFirestoreDb();
    const snap = await db.collection("events").where("college", "==", college).get();
    const events = snap.docs.map(docToObj);
    events.sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0));

    const organizerIds = events.map((e) => e.organizer).filter(Boolean);
    const usersMap = await batchGetUsersMap(organizerIds, db);

    const populated = events.map((ev) => {
      const org = usersMap.get(ev.organizer);
      return {
        ...ev,
        organizer: org ? { _id: org.uid, uid: org.uid, name: org.name } : { _id: ev.organizer, uid: ev.organizer },
      };
    });

    res.json(populated);
  } catch (error) {
    next(error);
  }
};

export const rsvpEvent = async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const eventRef = db.collection("events").doc(req.params.eventId);
    const doc = await eventRef.get();

    if (!doc.exists) {
      res.status(404);
      throw new Error("Event not found");
    }

    const event = docToObj(doc);
    const attendees = Array.isArray(event.attendees) ? event.attendees : [];
    const isAttending = attendees.includes(req.user.uid);

    await eventRef.update({
      attendees: isAttending
        ? FieldValue.arrayRemove(req.user.uid)
        : FieldValue.arrayUnion(req.user.uid),
      updatedAt: FieldValue.serverTimestamp(),
    });

    const updatedSnap = await eventRef.get();
    const updated = docToObj(updatedSnap);
    const usersMap = await batchGetUsersMap([updated.organizer], db);
    const org = usersMap.get(updated.organizer);

    logger.info(`RSVP toggled for event: ${updated.title} by user ${req.user.email}`);
    res.json({
      ...updated,
      organizer: org ? { _id: org.uid, uid: org.uid, name: org.name } : { _id: updated.organizer, uid: updated.organizer },
    });
  } catch (error) {
    next(error);
  }
};

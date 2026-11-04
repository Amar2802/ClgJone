import { firestoreDb, admin } from "../config/firebaseAdmin.js";
import userRepository from "./userRepository.js";
import logger from "../utils/logger.js";

const getFieldValue = () => {
  return (
    admin?.firestore?.FieldValue ||
    admin?.default?.firestore?.FieldValue || {
      serverTimestamp: () => new Date(),
    }
  );
};

export const normalizeEvent = (data = {}, docId = null) => {
  if (!data) return null;
  const id = docId || data.id || data._id;
  const date = data.date ? (data.date.toDate ? data.date.toDate() : new Date(data.date)) : new Date();
  const createdAt = data.createdAt ? (data.createdAt.toDate ? data.createdAt.toDate() : new Date(data.createdAt)) : new Date();

  return {
    _id: id,
    id,
    title: data.title || "",
    description: data.description || "",
    date,
    location: data.location || "",
    college: data.college || "",
    organizer: data.organizerId || data.organizer,
    organizerId: data.organizerId || data.organizer,
    organizerName: data.organizerName || "",
    attendees: Array.isArray(data.attendees) ? data.attendees : [],
    createdAt,
  };
};

class EventRepository {
  get collection() {
    return firestoreDb.collection("events");
  }

  async findById(id) {
    if (!id) return null;
    const docSnap = await this.collection.doc(id.toString()).get();
    if (!docSnap.exists) return null;
    const event = normalizeEvent(docSnap.data(), docSnap.id);

    if (event.organizerId) {
      const user = await userRepository.findById(event.organizerId);
      event.organizer = user ? { _id: user.uid, id: user.uid, name: user.name } : { _id: event.organizerId, name: event.organizerName || "Organizer" };
    }
    return event;
  }

  async findByCollege(college) {
    if (!college) return [];
    const snap = await this.collection.where("college", "==", college).get();
    const list = [];

    for (const doc of snap.docs) {
      const ev = normalizeEvent(doc.data(), doc.id);
      if (ev.organizerId) {
        const user = await userRepository.findById(ev.organizerId);
        ev.organizer = user ? { _id: user.uid, id: user.uid, name: user.name } : { _id: ev.organizerId, name: ev.organizerName || "Organizer" };
      }
      list.push(ev);
    }

    return list.sort((a, b) => new Date(a.date) - new Date(b.date));
  }

  async create(data) {
    const id = data.id || `event_${Date.now()}`;
    const organizerId = (data.organizerId || data.organizer).toString();
    const organizerUser = await userRepository.findById(organizerId);

    const eventData = {
      id,
      title: data.title.trim(),
      description: data.description.trim(),
      date: data.date ? (data.date instanceof Date ? data.date : new Date(data.date)) : new Date(),
      location: data.location.trim(),
      college: data.college.trim(),
      organizerId,
      organizer: organizerId,
      organizerName: organizerUser?.name || "Organizer",
      attendees: Array.isArray(data.attendees) ? data.attendees : [organizerId],
      createdAt: getFieldValue().serverTimestamp(),
    };

    await this.collection.doc(id).set(eventData, { merge: true });
    return this.findById(id);
  }

  async toggleRsvp(eventId, userId) {
    const ev = await this.findById(eventId);
    if (!ev) return null;

    const uId = userId.toString();
    const attendeesSet = new Set(ev.attendees.map((a) => a.toString()));

    if (attendeesSet.has(uId)) {
      attendeesSet.delete(uId);
    } else {
      attendeesSet.add(uId);
    }

    const updatedAttendees = Array.from(attendeesSet);
    await this.collection.doc(eventId.toString()).set(
      {
        attendees: updatedAttendees,
        updatedAt: getFieldValue().serverTimestamp(),
      },
      { merge: true }
    );

    return this.findById(eventId);
  }

  async count() {
    try {
      if (typeof this.collection.count === "function") {
        const snap = await this.collection.count().get();
        return snap.data().count;
      }
      const snap = await this.collection.get();
      return snap.size;
    } catch (err) {
      logger.warn(`Event count query fallback: ${err.message}`);
      return 0;
    }
  }

  async delete(id) {
    if (!id) return;
    await this.collection.doc(id.toString()).delete();
  }
}

export const eventRepository = new EventRepository();
export default eventRepository;

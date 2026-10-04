import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

export function getInitials(name = "") {
  return (
    name
      .split(" ")
      .filter(Boolean)
      .map((part) => part[0])
      .join("")
      .toUpperCase()
      .slice(0, 2) || "??"
  );
}

export function calcMatch(me, other) {
  if (!me || !other) return 50;
  let score = 0;
  let total = 0;

  const fields = [
    "sleep_schedule",
    "cleanliness",
    "study_habits",
    "smoking_drinking",
    "budgetRange",
    "preferredLocation",
    "guestPolicy",
    "petsPreference",
  ];

  for (const field of fields) {
    if (me[field] && other[field]) {
      total += 1;
      if (me[field].toString().toLowerCase() === other[field].toString().toLowerCase()) {
        score += 1;
      }
    }
  }

  if (me.college && other.college) {
    total += 2;
    if (me.college.toLowerCase() === other.college.toLowerCase()) {
      score += 2;
    }
  }

  return total > 0 ? Math.round((score / total) * 100) : 50;
}

export function getConnectionStatus(connections = {}, targetId) {
  if (!targetId) return { status: "none", connectionId: null, id: null };
  const targetStr = targetId.toString();

  const isAccepted = (connections.accepted || []).some(
    (c) =>
      (c.requester?._id || c.requester)?.toString() === targetStr ||
      (c.recipient?._id || c.recipient)?.toString() === targetStr
  );
  if (isAccepted) {
    const conn = connections.accepted.find(
      (c) =>
        (c.requester?._id || c.requester)?.toString() === targetStr ||
        (c.recipient?._id || c.recipient)?.toString() === targetStr
    );
    return { status: "accepted", connectionId: conn?._id, id: conn?._id };
  }

  const isIncoming = (connections.pendingIncoming || []).some(
    (c) => (c.requester?._id || c.requester)?.toString() === targetStr
  );
  if (isIncoming) {
    const conn = connections.pendingIncoming.find(
      (c) => (c.requester?._id || c.requester)?.toString() === targetStr
    );
    return { status: "pending_received", connectionId: conn?._id, id: conn?._id };
  }

  const isOutgoing = (connections.pendingOutgoing || []).some(
    (c) => (c.recipient?._id || c.recipient)?.toString() === targetStr
  );
  if (isOutgoing) {
    const conn = connections.pendingOutgoing.find(
      (c) => (c.recipient?._id || c.recipient)?.toString() === targetStr
    );
    return { status: "pending_sent", connectionId: conn?._id, id: conn?._id };
  }

  return { status: "none", connectionId: null, id: null };
}
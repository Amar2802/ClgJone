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

  const matchesTarget = (idOrObj) => (idOrObj?._id || idOrObj)?.toString() === targetStr;

  const acceptedConn = (connections.accepted || []).find(
    (c) => matchesTarget(c.requester) || matchesTarget(c.recipient)
  );
  if (acceptedConn) {
    return { status: "accepted", connectionId: acceptedConn._id, id: acceptedConn._id };
  }

  const incomingConn = (connections.pendingIncoming || []).find((c) => matchesTarget(c.requester));
  if (incomingConn) {
    return { status: "pending_received", connectionId: incomingConn._id, id: incomingConn._id };
  }

  const outgoingConn = (connections.pendingOutgoing || []).find((c) => matchesTarget(c.recipient));
  if (outgoingConn) {
    return { status: "pending_sent", connectionId: outgoingConn._id, id: outgoingConn._id };
  }

  return { status: "none", connectionId: null, id: null };
}
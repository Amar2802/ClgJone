import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import { calculateCompatibility } from "./compatibility";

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
  return calculateCompatibility(me, other).score;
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
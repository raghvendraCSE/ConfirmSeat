// Live chat (17 Dec 2026): real-time Help & Support chat between a
// passenger/guest and the admin, on Firestore.
//
// Data model:
//   supportChats/{chatId}                 thread summary (inbox + unread)
//   supportChats/{chatId}/messages/{id}   one document per message
//
// Logged-in users get one thread, id "user_<uid>", so the conversation
// resumes across devices. Guests get an unguessable random id
// (128 bits, crypto.getRandomValues) kept in localStorage — knowing
// the id is the credential ("capability URL" style). Rules deny
// listing guest threads, so ids cannot be enumerated; but anyone the
// guest shares the id/device with can read that one thread, and a
// guest's name/phone are self-declared (no OTP). That is the honest
// limit of guest chat without accounts.
// Unified support (17 Dec 2026): this chat IS the support request —
// category + priority live on the thread, status OPEN -> IN_PROGRESS
// (admin replied) -> CLOSED replaces the old ticket form/statuses.
// Old supportTickets stay readable in the admin legacy section only.

import {
  collection,
  doc,
  getDoc,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { db } from "./firebase.js";

export const CHAT_MAX_TEXT = 1000;

export const SUPPORT_CATEGORIES = [
  "Booking problem",
  "Payment problem",
  "Refund request",
  "Login / account",
  "Operator verification",
  "Vehicle or trip publishing",
  "Trip / passenger issue",
  "Other",
];

export const SUPPORT_PRIORITIES = ["Normal", "High", "Urgent"];

export function cleanCategory(value) {
  return SUPPORT_CATEGORIES.includes(value) ? value : "Other";
}

export function cleanPriority(value) {
  return SUPPORT_PRIORITIES.includes(value) ? value : "Normal";
}

export function newGuestChatId() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return (
    "guest_" +
    Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")
  );
}

export function userChatId(uid) {
  return "user_" + uid;
}

// Start (or resume) a thread and send the first message in one batch.
// For guests the same per-phone rate-limit stamp as guest tickets is
// written in the batch, so a new guest chat from a phone is refused
// within 60s of the last guest ticket/chat from that phone.
export async function startChatWithMessage({ chatId, identity, text, category, priority }) {
  const clean = String(text || "").trim().slice(0, CHAT_MAX_TEXT);
  const threadRef = doc(db, "supportChats", chatId);
  const existing = await getDoc(threadRef).catch(() => null);
  const batch = writeBatch(db);
  if (existing?.exists()) {
    batch.update(threadRef, {
      category: cleanCategory(category),
      priority: cleanPriority(priority),
      status: "OPEN",
      lastMessage: clean.slice(0, 200),
      lastMessageAt: serverTimestamp(),
      lastSender: "USER",
      unreadForAdmin: increment(1),
      unreadForUser: 0,
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(threadRef, {
      userId: identity.userId,
      userName: String(identity.userName || "").slice(0, 100),
      userPhone: String(identity.userPhone || "").slice(0, 15),
      userEmail: String(identity.userEmail || "").slice(0, 120),
      userRole: identity.userRole || "PASSENGER",
      category: cleanCategory(category),
      priority: cleanPriority(priority),
      status: "OPEN",
      lastMessage: clean.slice(0, 200),
      lastMessageAt: serverTimestamp(),
      lastSender: "USER",
      unreadForAdmin: 1,
      unreadForUser: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  const msgRef = doc(collection(db, "supportChats", chatId, "messages"));
  batch.set(msgRef, {
    senderId: identity.userId,
    senderRole: "USER",
    text: clean,
    createdAt: serverTimestamp(),
  });
  if (identity.userId === "guest" && !existing?.exists()) {
    batch.set(
      doc(db, "guestTicketLimits", String(identity.userPhone || "")),
      { lastTicketAt: serverTimestamp(), ticketId: chatId },
      { merge: true },
    );
  }
  await batch.commit();
}

// Send a message in an existing thread + update the thread summary
// (last message, unread counter for the other side) atomically.
export async function sendChatMessage({ chatId, senderId, senderRole, text }) {
  const clean = String(text || "").trim().slice(0, CHAT_MAX_TEXT);
  if (!clean) return;
  const batch = writeBatch(db);
  const msgRef = doc(collection(db, "supportChats", chatId, "messages"));
  batch.set(msgRef, {
    senderId,
    senderRole,
    text: clean,
    createdAt: serverTimestamp(),
  });
  batch.update(doc(db, "supportChats", chatId), {
    // Ticket-style status: user message (re)opens, admin reply means
    // the request is being handled. Admin closes explicitly.
    status: senderRole === "ADMIN" ? "IN_PROGRESS" : "OPEN",
    lastMessage: clean.slice(0, 200),
    lastMessageAt: serverTimestamp(),
    lastSender: senderRole,
    updatedAt: serverTimestamp(),
    ...(senderRole === "ADMIN"
      ? { unreadForUser: increment(1), unreadForAdmin: 0 }
      : { unreadForAdmin: increment(1), unreadForUser: 0 }),
  });
  await batch.commit();
}

// One-shot existence check. Rules deny reading a thread that does not
// exist yet (resource is null), so a realtime listener attached before
// the first message errors out and never recovers — callers must check
// existence first and only subscribe once the thread is real.
export async function chatThreadExists(chatId) {
  try {
    return (await getDoc(doc(db, "supportChats", chatId))).exists();
  } catch {
    return false;
  }
}

export function subscribeChatThread(chatId, onData, onError) {
  return onSnapshot(
    doc(db, "supportChats", chatId),
    (snap) => onData(snap.exists() ? { id: snap.id, ...snap.data() } : null),
    onError,
  );
}

export function subscribeChatMessages(chatId, onData, onError) {
  const q = query(
    collection(db, "supportChats", chatId, "messages"),
    orderBy("createdAt", "asc"),
    limit(200),
  );
  return onSnapshot(
    q,
    (snap) =>
      onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    onError,
  );
}

// Admin inbox: latest threads first.
export function subscribeAdminChats(onData, onError) {
  const q = query(
    collection(db, "supportChats"),
    orderBy("lastMessageAt", "desc"),
    limit(50),
  );
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    onError,
  );
}

export async function markChatRead(chatId, side) {
  try {
    await updateDoc(doc(db, "supportChats", chatId), {
      [side === "ADMIN" ? "unreadForAdmin" : "unreadForUser"]: 0,
    });
  } catch {
    /* read receipts are best-effort */
  }
}

export async function setChatStatus(chatId, status) {
  await updateDoc(doc(db, "supportChats", chatId), {
    status,
    updatedAt: serverTimestamp(),
  });
}

// Lightweight typing signal: a timestamp on the thread, refreshed at
// most every few seconds while typing; the other side shows
// "typing…" while it is fresher than 6 seconds.
export async function setTyping(chatId, side) {
  try {
    await updateDoc(doc(db, "supportChats", chatId), {
      [side === "ADMIN" ? "typingAdminAt" : "typingUserAt"]:
        serverTimestamp(),
    });
  } catch {
    /* best-effort */
  }
}

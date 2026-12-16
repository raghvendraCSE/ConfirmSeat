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
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { db, storage } from "./firebase.js";

export const CHAT_MAX_TEXT = 1000;
export const CHAT_MAX_IMAGE_BYTES = 5 * 1024 * 1024;

// Admin quick replies (editable): one tap fills the reply box.
export const QUICK_REPLIES = [
  { en: "Namaste! We are checking this for you.", hi: "नमस्ते! हम आपके लिए यह जाँच रहे हैं।" },
  { en: "Your refund will arrive in 3-5 working days.", hi: "आपका रिफ़ंड 3-5 कार्य दिवसों में आ जाएगा।" },
  { en: "Please share your booking ID or a screenshot.", hi: "कृपया अपनी बुकिंग आईडी या स्क्रीनशॉट भेजें।" },
  { en: "The operator has been informed. We will update you here.", hi: "ऑपरेटर को बता दिया गया है। हम आपको यहीं अपडेट देंगे।" },
  { en: "Sorry for the trouble. This is now fixed — please try again.", hi: "परेशानी के लिए क्षमा करें। यह अब ठीक हो गया है — कृपया फिर कोशिश करें।" },
  { en: "Thank you! Is there anything else we can help with?", hi: "धन्यवाद! क्या हम और किसी बात में मदद कर सकते हैं?" },
];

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
export async function sendChatMessage({ chatId, senderId, senderRole, text, imageUrl }) {
  const clean = String(text || "").trim().slice(0, CHAT_MAX_TEXT);
  if (!clean && !imageUrl) return;
  const batch = writeBatch(db);
  const msgRef = doc(collection(db, "supportChats", chatId, "messages"));
  batch.set(msgRef, {
    senderId,
    senderRole,
    text: clean,
    ...(imageUrl ? { imageUrl: String(imageUrl).slice(0, 1000) } : {}),
    createdAt: serverTimestamp(),
  });
  batch.update(doc(db, "supportChats", chatId), {
    // Ticket-style status: user message (re)opens, admin reply means
    // the request is being handled. Admin closes explicitly.
    status: senderRole === "ADMIN" ? "IN_PROGRESS" : "OPEN",
    lastMessage: (clean || "Photo").slice(0, 200),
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

// Photo in chat: upload to Storage under the thread id, then the
// message carries the download URL. Only for an existing thread, so
// storage rules can check thread ownership (owner/admin; guest thread
// id is the credential, same as the chat itself).
// Downscale big photos (laptop screenshots / phone camera shots are
// often several MB of PNG) to a max-1600px JPEG before upload, so
// sends are fast and stay well under the 5 MB rules cap. Falls back
// to the original file if decoding/canvas is unavailable.
async function compressChatImage(file) {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size <= 1024 * 1024) return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.85),
    );
    return blob && blob.size < file.size ? blob : file;
  } catch {
    return file;
  }
}

export async function uploadChatImage(chatId, file, adminId) {
  if (!file || !String(file.type || "").startsWith("image/")) {
    throw new Error("not-image");
  }
  const upload = await compressChatImage(file);
  if (upload.size > CHAT_MAX_IMAGE_BYTES) throw new Error("too-big");
  const contentType = upload.type || file.type;
  const ext = contentType === "image/jpeg"
    ? "jpg"
    : (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "jpg";
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  const random = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  // Admin files carry admin_<uid>_ prefix: storage rules authorise
  // the admin path from the file name, no cross-service lookup.
  const name = (adminId ? `admin_${adminId}_` : "") + random + "." + ext;
  const fileRef = ref(storage, `support-chat-images/${chatId}/${name}`);
  await uploadBytes(fileRef, upload, { contentType });
  return getDownloadURL(fileRef);
}

// Admin presence: supportPresence/admin heartbeat. Passenger side only
// reads online/offline; only an admin can write it (rules).
export function subscribeAdminPresence(onData, onError) {
  return onSnapshot(
    doc(db, "supportPresence", "admin"),
    (snap) => onData(snap.exists() ? snap.data() : null),
    onError,
  );
}

export async function setAdminPresence(adminId, online) {
  const { setDoc } = await import("firebase/firestore");
  await setDoc(doc(db, "supportPresence", "admin"), {
    online: Boolean(online),
    lastSeenAt: serverTimestamp(),
    updatedBy: adminId,
  });
}

export function isAdminOnline(presence) {
  if (!presence?.online) return false;
  const date = presence.lastSeenAt?.toDate ? presence.lastSeenAt.toDate() : null;
  return Boolean(date && Date.now() - date.getTime() < 90000);
}

// Satisfaction rating after the chat is closed (1-5 stars + comment).
export async function rateChat(chatId, rating, comment) {
  await updateDoc(doc(db, "supportChats", chatId), {
    rating: Math.min(5, Math.max(1, Math.round(rating))),
    ratingComment: String(comment || "").trim().slice(0, 300),
    ratingAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

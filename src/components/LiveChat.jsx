import React, { useEffect, useRef, useState } from "react";
import {
  CHAT_MAX_IMAGE_BYTES,
  CHAT_MAX_TEXT,
  QUICK_REPLIES,
  isAdminOnline,
  rateChat,
  setAdminPresence,
  subscribeAdminPresence,
  uploadChatImage,
  SUPPORT_CATEGORIES,
  SUPPORT_PRIORITIES,
  chatThreadExists,
  markChatRead,
  newGuestChatId,
  sendChatMessage,
  setChatStatus,
  setTyping,
  startChatWithMessage,
  subscribeAdminChats,
  subscribeChatMessages,
  subscribeChatThread,
  userChatId,
} from "../lib/liveChat.js";

// Live chat in Help & Support (17 Dec 2026). Two faces of one
// component file: the passenger/guest chat box (the whole SUPPORT
// view — unified support, no separate ticket form) and the admin inbox
// (in the admin dashboard). Messages arrive in real time via
// Firestore onSnapshot on both sides.

const GUEST_KEY = "confirmseat_guest_chat";

function loadGuestChat() {
  try {
    return JSON.parse(localStorage.getItem(GUEST_KEY) || "null");
  } catch {
    return null;
  }
}

function timeLabel(ts, language) {
  const date = ts?.toDate ? ts.toDate() : ts ? new Date(ts) : null;
  if (!date || Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString(language === "HI" ? "hi-IN" : "en-IN", {
    hour: "numeric",
    minute: "2-digit",
  });
}

function isTyping(ts) {
  const date = ts?.toDate ? ts.toDate() : null;
  return Boolean(date && Date.now() - date.getTime() < 6000);
}

// New-message sound: short WebAudio beep, only after the user has
// interacted with the page (browser autoplay rule), with a mute
// toggle remembered on the device.
const SOUND_KEY = "confirmseat_chat_sound";
let audioCtx = null;
function playChatSound() {
  try {
    if (localStorage.getItem(SOUND_KEY) === "off") return;
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.12, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.35);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.35);
  } catch { /* sound is best-effort */ }
}

function SoundToggle({ L }) {
  const [off, setOff] = useState(() => {
    try { return localStorage.getItem(SOUND_KEY) === "off"; } catch { return false; }
  });
  return (
    <button
      type="button"
      onClick={() => {
        const next = !off;
        setOff(next);
        try { localStorage.setItem(SOUND_KEY, next ? "off" : "on"); } catch { /* ignore */ }
        if (!next) playChatSound();
      }}
      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
      aria-label={L(off ? "Turn chat sound on" : "Turn chat sound off")}
      title={L(off ? "Turn chat sound on" : "Turn chat sound off")}
    >
      <i className={`fa-solid ${off ? "fa-volume-xmark" : "fa-volume-high"}`}></i>
    </button>
  );
}

export function chatStatusLabel(status, L) {
  if (status === "CLOSED") return L("Closed");
  if (status === "IN_PROGRESS") return L("In progress");
  return L("Open");
}

function StatusChip({ status, L }) {
  const cls =
    status === "CLOSED"
      ? "bg-slate-200 text-slate-700"
      : status === "IN_PROGRESS"
        ? "bg-blue-100 text-blue-800"
        : "bg-amber-100 text-amber-800";
  return (
    <span className={`text-[11px] font-extrabold rounded-full px-2 py-0.5 ${cls}`}>
      {chatStatusLabel(status, L)}
    </span>
  );
}

function MessageList({ messages, mineRole, language, L, emptyText }) {
  const endRef = useRef(null);
  const [zoom, setZoom] = useState(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length]);
  return (
    <div className={`${messages.length === 0 ? "h-28" : "h-72 sm:h-80"} overflow-y-auto rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2`}>
      {messages.length === 0 && (
        <p className="text-sm text-slate-500 text-center py-4">{emptyText}</p>
      )}
      {messages.map((m) => {
        const mine = m.senderRole === mineRole;
        return (
          <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
            <div
              className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-3.5 py-2.5 text-sm shadow-sm ${
                mine
                  ? "bg-brand-teal text-white rounded-br-md"
                  : "bg-white border border-slate-200 text-slate-800 rounded-bl-md"
              }`}
            >
              {!mine && (
                <p className="text-[11px] font-extrabold text-brand-teal mb-0.5">
                  {m.senderRole === "ADMIN" ? L("ConfirmSeats Support") : L("Passenger")}
                </p>
              )}
              {m.imageUrl && (
                <button type="button" onClick={() => setZoom(m.imageUrl)} className="block mb-1">
                  <img src={m.imageUrl} alt={L("Photo")} className="rounded-lg max-h-48 w-auto object-cover" loading="lazy" />
                </button>
              )}
              {m.text ? <p className="whitespace-pre-wrap break-words">{m.text}</p> : null}
              <p className={`text-[10px] mt-1 text-right ${mine ? "text-teal-100" : "text-slate-400"}`}>
                {timeLabel(m.createdAt, language)}
              </p>
            </div>
          </div>
        );
      })}
      <div ref={endRef} />
      {zoom && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setZoom(null)}
          role="button"
          aria-label={L("Close")}
        >
          <img src={zoom} alt={L("Photo")} className="max-h-[90vh] max-w-full rounded-xl" />
        </div>
      )}
    </div>
  );
}

function Composer({ value, onChange, onSend, sending, L, placeholder, onPhoto, photoDisabled }) {
  const fileRef = useRef(null);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSend();
      }}
      className="flex items-end gap-2"
    >
      {onPhoto && (
        <>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) onPhoto(file);
            }}
          />
          <button
            type="button"
            disabled={sending || photoDisabled}
            onClick={() => fileRef.current?.click()}
            className="rounded-xl border border-slate-300 text-slate-600 font-extrabold px-3.5 py-3 text-sm disabled:opacity-50 shrink-0"
            aria-label={L("Send a photo")}
            title={L(photoDisabled ? "Send a message first, then you can send a photo." : "Send a photo")}
          >
            <i className="fa-solid fa-camera"></i>
          </button>
        </>
      )}
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            onSend();
          }
        }}
        rows={1}
        maxLength={CHAT_MAX_TEXT}
        placeholder={placeholder}
        className="flex-1 rounded-xl border border-slate-300 px-3 py-3 text-sm resize-none focus:outline-none focus:border-brand-teal"
      />
      <button
        type="submit"
        disabled={sending || !value.trim()}
        className="rounded-xl bg-brand-teal hover:bg-brand-tealDark text-white font-extrabold px-4 py-3 text-sm disabled:opacity-50 shrink-0"
      >
        <i className={`fa-solid ${sending ? "fa-spinner fa-spin" : "fa-paper-plane"} mr-1`}></i>
        {L("Send")}
      </button>
    </form>
  );
}

// Passenger / guest side.
export function SupportLiveChat({ currentUser, language, L, showToast }) {
  const [guest, setGuest] = useState(loadGuestChat);
  const [guestName, setGuestName] = useState(guest?.name || "");
  const [guestPhone, setGuestPhone] = useState(guest?.phone || "");
  const [thread, setThread] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [sendError, setSendError] = useState("");
  const [category, setCategory] = useState("Booking problem");
  const [priority, setPriority] = useState("Normal");
  const [honeypot, setHoneypot] = useState("");
  const [presence, setPresence] = useState(null);
  const [rating, setRating] = useState(0);
  const [ratingComment, setRatingComment] = useState("");
  const [ratingSaved, setRatingSaved] = useState(false);
  const prevMsgCountRef = useRef(null);
  const openedAtRef = useRef(Date.now());
  const lastTypingRef = useRef(0);
  const lastSentRef = useRef(0);

  const chatId = currentUser ? userChatId(currentUser.id) : guest?.chatId || null;
  const started = Boolean(thread) || messages.length > 0;
  // Only subscribe once the thread document exists: rules deny reading
  // a not-yet-created thread, and a listener that errors is dead for
  // good — that left first-time logged-in users sending into a chat
  // that never showed their messages until a refresh.
  const [activeChatId, setActiveChatId] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setActiveChatId(null);
    setThread(null);
    setMessages([]);
    if (!chatId) return undefined;
    chatThreadExists(chatId).then((exists) => {
      if (!cancelled && exists) setActiveChatId(chatId);
    });
    return () => {
      cancelled = true;
    };
  }, [chatId]);

  useEffect(() => {
    if (!activeChatId) return undefined;
    setLoadError(false);
    const offThread = subscribeChatThread(activeChatId, setThread, () => setLoadError(true));
    const offMsgs = subscribeChatMessages(activeChatId, setMessages, () => setLoadError(true));
    return () => {
      offThread();
      offMsgs();
    };
  }, [activeChatId]);

  useEffect(() => {
    if (chatId && thread?.unreadForUser > 0) markChatRead(chatId, "USER");
  }, [chatId, thread?.unreadForUser]);

  useEffect(() => subscribeAdminPresence(setPresence, () => setPresence(null)), []);

  // Sound when a new admin reply arrives (not on first load).
  useEffect(() => {
    const count = messages.length;
    if (prevMsgCountRef.current !== null && count > prevMsgCountRef.current) {
      if (messages[count - 1]?.senderRole === "ADMIN") playChatSound();
    }
    prevMsgCountRef.current = count;
  }, [messages]);

  useEffect(() => {
    if (thread?.rating) { setRating(thread.rating); setRatingSaved(true); }
  }, [thread?.rating]);

  const sendPhoto = async (file) => {
    if (!chatId || !started || sending) return;
    if (!String(file.type || "").startsWith("image/") || file.size > CHAT_MAX_IMAGE_BYTES) {
      showToast(L("Please choose an image up to 5 MB."), "error");
      return;
    }
    setSending(true);
    setSendError("");
    try {
      const imageUrl = await uploadChatImage(chatId, file);
      await sendChatMessage({ chatId, senderId: identity.userId, senderRole: "USER", text: draft.trim(), imageUrl });
      setDraft("");
      lastSentRef.current = Date.now();
    } catch (error) {
      console.error("Chat photo failed:", error);
      const msg = L("Photo could not be sent. Check your connection and try again.");
      setSendError(msg);
      showToast(msg, "error");
    } finally {
      setSending(false);
    }
  };

  const submitRating = async () => {
    if (!chatId || !rating) return;
    try {
      await rateChat(chatId, rating, ratingComment);
      setRatingSaved(true);
      showToast(L("Thank you for your feedback!"), "success");
    } catch {
      showToast(L("Could not save this right now. Please try again."), "error");
    }
  };

  useEffect(() => {
    if (thread?.category) setCategory(thread.category);
    if (thread?.priority) setPriority(thread.priority);
  }, [thread?.category, thread?.priority]);

  const identity = currentUser
    ? {
        userId: currentUser.id,
        userName: currentUser.fullName || currentUser.businessName || "",
        userPhone: currentUser.phone || "",
        userEmail: currentUser.email || "",
        userRole: currentUser.role === "OPERATOR" ? "OPERATOR" : "PASSENGER",
      }
    : {
        userId: "guest",
        userName: guestName.trim(),
        userPhone: guestPhone.replace(/\D/g, "").slice(-10),
        userEmail: "",
        userRole: "PASSENGER",
      };

  const send = async () => {
    const text = draft.trim();
    if (!text || sending) return;
    if (Date.now() - lastSentRef.current < 1500) {
      showToast(L("Please wait a few seconds and try again."), "error");
      return;
    }
    if (!currentUser && honeypot) {
      showToast(L("Could not submit. Please try again."), "error");
      return;
    }
    if (!currentUser && !started) {
      if (!identity.userName || identity.userPhone.length < 10) {
        showToast(L("Please enter your name and a valid phone number."), "error");
        return;
      }
      if (Date.now() - openedAtRef.current < 3000) {
        showToast(L("Please wait a few seconds and try again."), "error");
        return;
      }
    }
    setSending(true);
    setSendError("");
    try {
      if (!started) {
        const id = currentUser ? userChatId(currentUser.id) : newGuestChatId();
        await startChatWithMessage({ chatId: id, identity, text, category, priority });
        setActiveChatId(id);
        if (!currentUser) {
          const saved = { chatId: id, name: identity.userName, phone: identity.userPhone };
          try {
            localStorage.setItem(GUEST_KEY, JSON.stringify(saved));
          } catch { /* chat still works this session */ }
          setGuest(saved);
        }
      } else if (thread?.status === "CLOSED") {
        // Reopening starts a fresh request on the same thread, with
        // the category/priority chosen above.
        await startChatWithMessage({ chatId, identity, text, category, priority });
      } else {
        await sendChatMessage({
          chatId,
          senderId: identity.userId,
          senderRole: "USER",
          text,
        });
      }
      lastSentRef.current = Date.now();
      setDraft("");
    } catch (error) {
      console.error("Live chat send failed:", error);
      const msg =
        error?.code === "permission-denied" && !currentUser && !started
          ? L("Please wait a minute before sending another request from this phone number.")
          : L("Message could not be sent. Check your connection and try again.");
      setSendError(msg);
      showToast(msg, "error");
    } finally {
      setSending(false);
    }
  };

  const onDraft = (value) => {
    setDraft(value);
    if (chatId && started && Date.now() - lastTypingRef.current > 4000) {
      lastTypingRef.current = Date.now();
      setTyping(chatId, "USER");
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-extrabold text-brand-navy text-lg">
          <i className="fa-solid fa-comments text-brand-teal mr-2"></i>
          {L("Live chat with support")}
        </h2>
        <span className="flex items-center gap-2">
          {thread?.unreadForUser > 0 && (
            <span className="text-xs font-extrabold rounded-full bg-rose-600 text-white px-2.5 py-1">
              {thread.unreadForUser} {L("new")}
            </span>
          )}
          <SoundToggle L={L} />
        </span>
      </div>
      <p className="text-xs font-bold flex items-center gap-1.5">
        <span className={`inline-block w-2.5 h-2.5 rounded-full ${isAdminOnline(presence) ? "bg-emerald-500" : "bg-slate-300"}`}></span>
        <span className={isAdminOnline(presence) ? "text-emerald-700" : "text-slate-500"}>
          {isAdminOnline(presence)
            ? L("Support is online — replies usually come within a few minutes.")
            : L("Support is offline right now — leave your message and we will reply here.")}
        </span>
      </p>
      <p className="text-sm text-slate-500">
        {L("Chat with the ConfirmSeats team here. Replies appear instantly on this screen. If nobody is online, leave your message and we will reply here.")}
      </p>
      {loadError && started && (
        <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-3">
          {L("Chat could not be loaded. Check your connection and refresh.")}
        </p>
      )}
      {!currentUser && !started && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            value={guestName}
            onChange={(e) => setGuestName(e.target.value)}
            maxLength={80}
            placeholder={L("Your name")}
            className="rounded-xl border border-slate-300 px-3 py-3 text-sm"
          />
          <input
            value={guestPhone}
            onChange={(e) => setGuestPhone(e.target.value)}
            maxLength={15}
            inputMode="tel"
            placeholder={L("10-digit mobile number")}
            className="rounded-xl border border-slate-300 px-3 py-3 text-sm"
          />
        </div>
      )}
      {(!started || thread?.status === "CLOSED") ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-bold text-slate-700 mb-1">{L("Problem type")}</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-3 text-sm bg-white"
            >
              {SUPPORT_CATEGORIES.map((c) => (
                <option key={c} value={c}>{L(c)}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-bold text-slate-700 mb-1">{L("Priority")}</label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-3 text-sm bg-white"
            >
              {SUPPORT_PRIORITIES.map((pr) => (
                <option key={pr} value={pr}>{L(pr)}</option>
              ))}
            </select>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-bold rounded-full bg-teal-50 text-teal-800 px-2.5 py-1">
            {L(thread?.category || "Other")}
          </span>
          <span className="font-bold rounded-full bg-slate-100 text-slate-600 px-2.5 py-1">
            {L("{0} priority", L(thread?.priority || "Normal"))}
          </span>
          <StatusChip status={thread?.status} L={L} />
        </div>
      )}
      {/* Honeypot: hidden from humans, bots fill every field. */}
      <input
        type="text"
        name="website"
        value={honeypot}
        onChange={(e) => setHoneypot(e.target.value)}
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="hidden"
      />
      <MessageList
        messages={messages}
        mineRole="USER"
        language={language}
        L={L}
        emptyText={L("Say hello — tell us your problem and we will reply here.")}
      />
      {isTyping(thread?.typingAdminAt) && (
        <p className="text-xs text-slate-500 italic">{L("Support is typing…")}</p>
      )}
      {thread?.status === "CLOSED" && (
        <p className="text-xs text-slate-500">
          {L("This chat was closed. Send a message to reopen it.")}
        </p>
      )}
      {sendError && (
        <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-3">{sendError}</p>
      )}
      {thread?.status === "CLOSED" && (
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
          <p className="text-sm font-bold text-slate-700">
            {ratingSaved ? L("Thank you for your feedback!") : L("How was our support?")}
          </p>
          <div className="flex items-center gap-1">
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                disabled={ratingSaved}
                onClick={() => setRating(star)}
                className={`text-2xl leading-none ${star <= rating ? "text-amber-500" : "text-slate-300"}`}
                aria-label={`${star}`}
              >
                <i className="fa-solid fa-star"></i>
              </button>
            ))}
          </div>
          {!ratingSaved && (
            <>
              <input
                value={ratingComment}
                onChange={(e) => setRatingComment(e.target.value)}
                maxLength={300}
                placeholder={L("Anything else? (optional)")}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
              />
              <button
                type="button"
                disabled={!rating}
                onClick={submitRating}
                className="rounded-xl bg-brand-teal text-white font-extrabold px-4 py-2.5 text-sm disabled:opacity-50"
              >
                {L("Submit feedback")}
              </button>
            </>
          )}
          {ratingSaved && thread?.ratingComment ? (
            <p className="text-sm text-slate-600">{thread.ratingComment}</p>
          ) : null}
        </div>
      )}
      <Composer
        value={draft}
        onChange={onDraft}
        onSend={send}
        sending={sending}
        L={L}
        placeholder={L("Type your message…")}
        onPhoto={sendPhoto}
        photoDisabled={!started}
      />
      <p className="text-xs text-slate-500">
        {L("Do not include passwords, OTPs, full Aadhaar numbers or payment card details.")}
      </p>
    </div>
  );
}

// Admin side: inbox with unread badges + reply.
export function AdminLiveChatInbox({ currentUser, language, L, showToast }) {
  const [chats, setChats] = useState([]);
  const [state, setState] = useState("loading");
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedId, setSelectedId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [online, setOnline] = useState(true);
  const prevUnreadRef = useRef(null);
  const lastTypingRef = useRef(0);

  // Presence heartbeat while the inbox is open; toggle to go offline.
  useEffect(() => {
    if (!currentUser?.id) return undefined;
    setAdminPresence(currentUser.id, online).catch(() => {});
    if (!online) return undefined;
    const timer = setInterval(() => {
      setAdminPresence(currentUser.id, true).catch(() => {});
    }, 30000);
    return () => clearInterval(timer);
  }, [currentUser?.id, online]);

  useEffect(
    () =>
      subscribeAdminChats(
        (rows) => {
          setChats(rows);
          setState("ready");
        },
        () => setState("error"),
      ),
    [reloadKey],
  );

  useEffect(() => {
    if (!selectedId) return undefined;
    return subscribeChatMessages(selectedId, setMessages, () =>
      showToast(L("Chat could not be loaded. Check your connection and refresh."), "error"),
    );
  }, [selectedId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const total = chats.reduce((sum, c) => sum + (Number(c.unreadForAdmin) || 0), 0);
    if (prevUnreadRef.current !== null && total > prevUnreadRef.current) playChatSound();
    prevUnreadRef.current = total;
  }, [chats]);

  const visibleChats = chats.filter(
    (c) =>
      (categoryFilter === "ALL" || (c.category || "Other") === categoryFilter) &&
      (statusFilter === "ALL" || (c.status || "OPEN") === statusFilter),
  );
  const selected = chats.find((c) => c.id === selectedId) || null;
  const totalUnread = chats.reduce((sum, c) => sum + (Number(c.unreadForAdmin) || 0), 0);

  const openChat = (chat) => {
    setSelectedId(chat.id);
    setMessages([]);
    if (chat.unreadForAdmin > 0) markChatRead(chat.id, "ADMIN");
  };

  const send = async () => {
    const text = draft.trim();
    if (!text || !selectedId || sending) return;
    setSending(true);
    try {
      await sendChatMessage({
        chatId: selectedId,
        senderId: currentUser.id,
        senderRole: "ADMIN",
        text,
      });
      setDraft("");
    } catch (error) {
      console.error("Admin chat reply failed:", error);
      showToast(L("Message could not be sent. Check your connection and try again."), "error");
    } finally {
      setSending(false);
    }
  };

  const sendPhoto = async (file) => {
    if (!selectedId || sending) return;
    if (!String(file.type || "").startsWith("image/") || file.size > CHAT_MAX_IMAGE_BYTES) {
      showToast(L("Please choose an image up to 5 MB."), "error");
      return;
    }
    setSending(true);
    try {
      const imageUrl = await uploadChatImage(selectedId, file, currentUser.id);
      await sendChatMessage({ chatId: selectedId, senderId: currentUser.id, senderRole: "ADMIN", text: draft.trim(), imageUrl });
      setDraft("");
    } catch (error) {
      console.error("Admin chat photo failed:", error);
      showToast(L("Photo could not be sent. Check your connection and try again."), "error");
    } finally {
      setSending(false);
    }
  };

  const toggleStatus = async () => {
    if (!selected) return;
    try {
      await setChatStatus(selected.id, selected.status === "CLOSED" ? "OPEN" : "CLOSED");
    } catch {
      showToast(L("Could not save this right now. Please try again."), "error");
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-extrabold text-brand-navy">
          <i className="fa-solid fa-comments text-brand-teal mr-2"></i>
          {L("Live chat inbox")}
          {totalUnread > 0 && (
            <span className="ml-2 text-xs font-extrabold rounded-full bg-rose-600 text-white px-2.5 py-1 align-middle">
              {totalUnread} {L("unread")}
            </span>
          )}
        </h3>
        <span className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setOnline((v) => !v)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-bold ${online ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-slate-300 text-slate-600"}`}
            title={L(online ? "You appear online to passengers. Tap to go offline." : "You appear offline to passengers. Tap to go online.")}
          >
            <span className={`inline-block w-2 h-2 rounded-full mr-1.5 ${online ? "bg-emerald-500" : "bg-slate-300"}`}></span>
            {L(online ? "Online" : "Offline")}
          </button>
          <SoundToggle L={L} />
        <button
          type="button"
          onClick={() => { setState("loading"); setReloadKey((k) => k + 1); }}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
        >
          <i className="fa-solid fa-rotate-right mr-1"></i>{L("Refresh chats")}
        </button>
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
          aria-label={L("Problem type")}
        >
          <option value="ALL">{L("All problem types")}</option>
          {SUPPORT_CATEGORIES.map((c) => (
            <option key={c} value={c}>{L(c)}</option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
          aria-label={L("Status")}
        >
          <option value="ALL">{L("All statuses")}</option>
          <option value="OPEN">{L("Open")}</option>
          <option value="IN_PROGRESS">{L("In progress")}</option>
          <option value="CLOSED">{L("Closed")}</option>
        </select>
      </div>
      {state === "error" ? (
        <p className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-3">
          {L("Chat could not be loaded. Check your connection and refresh — do not assume there are no chats.")}
        </p>
      ) : state === "loading" ? (
        <p className="text-sm text-slate-500">{L("Loading chats…")}</p>
      ) : chats.length === 0 ? (
        <div className="text-sm text-slate-500 space-y-1">
          <p>{L("No live chats yet. New chats will appear here instantly.")}</p>
          <p>{L("Chats start from the Help & Support page. Old support tickets are in the legacy section below.")}</p>
        </div>
      ) : visibleChats.length === 0 ? (
        <p className="text-sm text-slate-500">{L("No chats match this filter.")}</p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          <div className="lg:col-span-2 space-y-2 max-h-96 overflow-y-auto pr-1">
            {visibleChats.map((chat) => (
              <button
                key={chat.id}
                type="button"
                onClick={() => openChat(chat)}
                className={`w-full text-left rounded-xl border p-3 transition ${
                  chat.id === selectedId
                    ? "border-brand-teal bg-teal-50"
                    : "border-slate-200 hover:bg-slate-50"
                }`}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="font-extrabold text-slate-800 truncate">
                    {chat.userName || L("ConfirmSeats user")}
                  </span>
                  {chat.unreadForAdmin > 0 && (
                    <span className="text-[11px] font-extrabold rounded-full bg-rose-600 text-white px-2 py-0.5 shrink-0">
                      {chat.unreadForAdmin}
                    </span>
                  )}
                </span>
                <span className="block text-xs text-slate-500 truncate mt-0.5">
                  {chat.userPhone || chat.userEmail || ""} · {chat.userRole || ""}
                </span>
                <span className="flex flex-wrap items-center gap-1.5 mt-1.5">
                  <span className="text-[11px] font-bold rounded-full bg-teal-50 text-teal-800 px-2 py-0.5">
                    {L(chat.category || "Other")}
                  </span>
                  <span className={`text-[11px] font-bold rounded-full px-2 py-0.5 ${chat.priority === "Urgent" ? "bg-rose-100 text-rose-800" : chat.priority === "High" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"}`}>
                    {L("{0} priority", L(chat.priority || "Normal"))}
                  </span>
                  <StatusChip status={chat.status} L={L} />
                  {chat.rating ? (
                    <span className="text-[11px] font-bold rounded-full bg-amber-50 text-amber-700 px-2 py-0.5">
                      <i className="fa-solid fa-star mr-0.5"></i>{chat.rating}/5
                    </span>
                  ) : null}
                </span>
                <span className="block text-sm text-slate-600 truncate mt-1">
                  {chat.lastSender === "ADMIN" ? L("You: ") : ""}
                  {chat.lastMessage || ""}
                </span>
              </button>
            ))}
          </div>
          <div className="lg:col-span-3 space-y-3">
            {!selected ? (
              <p className="text-sm text-slate-500 text-center py-10">
                {L("Select a chat to read and reply.")}
              </p>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-extrabold text-slate-800">
                    {selected.userName || L("ConfirmSeats user")}
                    <span className="block text-xs font-normal text-slate-500">
                      {selected.userPhone || ""} {selected.userEmail || ""}
                    </span>
                    <span className="flex flex-wrap items-center gap-1.5 mt-1.5">
                      <span className="text-[11px] font-bold rounded-full bg-teal-50 text-teal-800 px-2 py-0.5">
                        {L(selected.category || "Other")}
                      </span>
                      <span className="text-[11px] font-bold rounded-full bg-slate-100 text-slate-600 px-2 py-0.5">
                        {L("{0} priority", L(selected.priority || "Normal"))}
                      </span>
                      <StatusChip status={selected.status} L={L} />
                      {selected.rating ? (
                        <span className="text-[11px] font-bold rounded-full bg-amber-50 text-amber-700 px-2 py-0.5">
                          <i className="fa-solid fa-star mr-0.5"></i>{selected.rating}/5
                          {selected.ratingComment ? ` · ${selected.ratingComment}` : ""}
                        </span>
                      ) : null}
                    </span>
                  </p>
                  <button
                    type="button"
                    onClick={toggleStatus}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
                  >
                    {selected.status === "CLOSED" ? L("Reopen chat") : L("Close chat")}
                  </button>
                </div>
                <MessageList
                  messages={messages}
                  mineRole="ADMIN"
                  language={language}
                  L={L}
                  emptyText={L("No messages in this chat yet.")}
                />
                {isTyping(selected.typingUserAt) && (
                  <p className="text-xs text-slate-500 italic">{L("Passenger is typing…")}</p>
                )}
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_REPLIES.map((qr) => (
                    <button
                      key={qr.en}
                      type="button"
                      onClick={() => setDraft(language === "HI" ? qr.hi : qr.en)}
                      className="rounded-full border border-teal-200 bg-teal-50 text-teal-800 px-2.5 py-1 text-[11px] font-bold hover:bg-teal-100 text-left"
                      title={L("Tap to insert, then press Send")}
                    >
                      {language === "HI" ? qr.hi : qr.en}
                    </button>
                  ))}
                </div>
                <Composer
                  value={draft}
                  onChange={(value) => {
                    setDraft(value);
                    if (Date.now() - lastTypingRef.current > 4000) {
                      lastTypingRef.current = Date.now();
                      setTyping(selectedId, "ADMIN");
                    }
                  }}
                  onSend={send}
                  sending={sending}
                  L={L}
                  placeholder={L("Reply to the passenger…")}
                  onPhoto={sendPhoto}
                />
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

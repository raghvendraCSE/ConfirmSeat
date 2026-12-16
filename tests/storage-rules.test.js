// ConfirmSeats — Storage rules emulator tests (live chat photos).
// Run via npm run test:rules (firestore + storage emulators, CI).
// Added 17 Dec 2026 after admin chat photo sends failed live:
// storage rules must let the thread owner, a guest thread, and an
// admin upload chat photos, and nobody else.

import { describe, it, before, after } from "node:test";
import { readFileSync } from "node:fs";
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} from "@firebase/rules-unit-testing";
import { doc, setDoc } from "firebase/firestore";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";

const FIRESTORE_RULES = readFileSync(
  new URL("../firestore.rules", import.meta.url),
  "utf8",
);
const STORAGE_RULES = readFileSync(
  new URL("../storage.rules", import.meta.url),
  "utf8",
);
// Distinct from tests/rules.test.js: node --test runs files in
// parallel and that suite clears its Firestore between tests.
const PROJECT_ID = "confirmseat-storage-rules-test";
const GUEST_CHAT = "guest_0123456789abcdef0123456789abcdef";

const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

let testEnv;

function hostPort(envValue, fallback) {
  return (envValue || fallback).split(":");
}

before(async () => {
  const fs = hostPort(process.env.FIRESTORE_EMULATOR_HOST, "127.0.0.1:8080");
  const st = hostPort(process.env.FIREBASE_STORAGE_EMULATOR_HOST, "127.0.0.1:9199");
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules: FIRESTORE_RULES, host: fs[0], port: Number(fs[1]) },
    storage: { rules: STORAGE_RULES, host: st[0], port: Number(st[1]) },
  });
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, "admins", "admin1"), { enabled: true });
    await setDoc(doc(db, "supportChats", "user_passenger1"), {
      userId: "passenger1",
    });
    await setDoc(doc(db, "supportChats", GUEST_CHAT), { userId: "guest" });
  });
});

after(async () => {
  await testEnv.cleanup();
});

function upload(ctx, path, bytes = PNG, contentType = "image/png") {
  return uploadBytes(ref(ctx.storage(), path), bytes, { contentType });
}

describe("live chat photo storage rules", () => {
  it("thread owner can upload to own chat", async () => {
    const ctx = testEnv.authenticatedContext("passenger1", {
      email: "passenger@example.com",
      email_verified: true,
    });
    await assertSucceeds(
      upload(ctx, "support-chat-images/user_passenger1/a.png"),
    );
  });

  it("admin can upload to a passenger chat", async () => {
    const ctx = testEnv.authenticatedContext("admin1", {
      email: "admin@example.com",
      email_verified: true,
    });
    await assertSucceeds(
      upload(ctx, "support-chat-images/user_passenger1/admin_admin1_b.png"),
    );
  });

  it("admin can upload to a guest chat", async () => {
    const ctx = testEnv.authenticatedContext("admin1", {
      email: "admin@example.com",
      email_verified: true,
    });
    await assertSucceeds(upload(ctx, `support-chat-images/${GUEST_CHAT}/admin_admin1_c.png`));
  });

  it("guest can upload to own existing guest thread", async () => {
    const ctx = testEnv.unauthenticatedContext();
    await assertSucceeds(upload(ctx, `support-chat-images/${GUEST_CHAT}/d.png`));
  });

  it("another passenger cannot upload to someone else's chat", async () => {
    const ctx = testEnv.authenticatedContext("passenger2", {
      email: "passenger2@example.com",
      email_verified: true,
    });
    await assertFails(
      upload(ctx, "support-chat-images/user_passenger1/e.png"),
    );
  });

  it("guest cannot invent a thread to dump files", async () => {
    const ctx = testEnv.unauthenticatedContext();
    await assertFails(
      upload(
        ctx,
        "support-chat-images/guest_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/f.png",
      ),
    );
  });

  it("non-image upload is refused", async () => {
    const ctx = testEnv.authenticatedContext("passenger1", {
      email: "passenger@example.com",
      email_verified: true,
    });
    await assertFails(
      upload(
        ctx,
        "support-chat-images/user_passenger1/g.txt",
        new Uint8Array([104, 105]),
        "text/plain",
      ),
    );
  });

  it("owner can read back own chat photo", async () => {
    const ctx = testEnv.authenticatedContext("passenger1", {
      email: "passenger@example.com",
      email_verified: true,
    });
    await assertSucceeds(
      getDownloadURL(ref(ctx.storage(), "support-chat-images/user_passenger1/a.png")),
    );
  });
});

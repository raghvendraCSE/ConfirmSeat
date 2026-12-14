import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { auth, authReady, storage } from "./firebase.js";

// Firebase Storage uploads for operator documents (12 Dec 2026).
// Previously only {name, size} metadata was kept and the file itself was
// dropped. Files now go to private Storage paths and the download URL is
// stored in the operator application (operatorProfile.documents).

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const DOC_TYPES = ["dl", "rc", "permit", "fitness", "insurance", "dl-front", "dl-back", "driver-photo", "vehicle-photo"];

function sanitizedFileName(name) {
  const clean = String(name || "document").replace(/[^A-Za-z0-9._-]+/g, "_");
  return (clean.slice(0, 80) || "document");
}

export async function uploadOperatorDoc(uid, docType, file) {
  await authReady;

  if (!uid || auth.currentUser?.uid !== uid) {
    throw new Error("Please sign in again before uploading.");
  }
  if (!DOC_TYPES.includes(docType)) {
    throw new Error("Unknown document type.");
  }
  if (
    !file ||
    !(file.type.startsWith("image/") || file.type === "application/pdf")
  ) {
    throw new Error("Upload a PDF or an image (JPG, PNG).");
  }
  if (file.size > MAX_FILE_SIZE) {
    throw new Error("Document is larger than 5 MB.");
  }

  const path =
    "operator-docs/" +
    uid +
    "/" +
    docType +
    "/" +
    Date.now() +
    "-" +
    sanitizedFileName(file.name);
  const fileRef = ref(storage, path);
  await uploadBytes(fileRef, file, { contentType: file.type });
  const url = await getDownloadURL(fileRef);

  return {
    name: file.name,
    size: file.size,
    url,
    path,
    contentType: file.type,
  };
}

// Upload every attached operator document (skips types with no file).
// Returns { dl: {...} | undefined, rc: ... } keyed by document type.
export async function uploadOperatorDocs(uid, filesByKey) {
  const uploaded = {};
  for (const docType of DOC_TYPES) {
    const file = filesByKey ? filesByKey[docType] : null;
    if (file) {
      uploaded[docType] = await uploadOperatorDoc(uid, docType, file);
    }
  }
  return uploaded;
}

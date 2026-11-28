import { initializeApp, getApps, getApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import fs from "fs";
import path from "path";

let firebaseProjectId = "studio-6594275665-9cb0f";
let databaseId = "(default)";

try {
  const configPath = path.join(process.cwd(), "firebase-applet-config.json");
  if (fs.existsSync(configPath)) {
    const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
    if (config.projectId) firebaseProjectId = config.projectId;
    if (config.firestoreDatabaseId) databaseId = config.firestoreDatabaseId;
  }
} catch (e) {
  console.warn("[FirebaseAdmin] Failed reading config:", e);
}

const adminApp = getApps().length === 0 ? initializeApp({ projectId: firebaseProjectId }) : getApp();

export function getAdminFirestore() {
  try {
    return getFirestore(adminApp, databaseId);
  } catch (err) {
    console.warn("[FirebaseAdmin] getFirestore error:", err);
    return getFirestore(adminApp);
  }
}

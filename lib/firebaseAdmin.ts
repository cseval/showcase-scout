import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

function adminApp(): App {
  const existing = getApps();
  if (existing.length) return existing[0];
  return initializeApp({
    credential: cert({
      projectId: process.env.FIREBASE_ADMIN_PROJECT_ID,
      clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
      privateKey: (process.env.FIREBASE_ADMIN_PRIVATE_KEY ?? "").replace(/\\n/g, "\n"),
    }),
  });
}

export const adminDb = () => getFirestore(adminApp());

export const ACTIVE_EVENT_ID = process.env.NEXT_PUBLIC_ACTIVE_EVENT_ID ?? "summer-2026";

/**
 * Director endpoints are gated by a shared PIN (DIRECTOR_PIN env var) sent in
 * the x-director-pin header. Returns null when authorized, or an error
 * Response to send back.
 */
export function requirePin(request: Request): Response | null {
  const expected = process.env.DIRECTOR_PIN;
  if (!expected) {
    return new Response(JSON.stringify({ error: "DIRECTOR_PIN is not configured" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
  if (request.headers.get("x-director-pin") !== expected) {
    return new Response(JSON.stringify({ error: "Invalid PIN" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }
  return null;
}

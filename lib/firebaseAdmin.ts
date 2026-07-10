import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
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

export const adminAuth = () => getAuth(adminApp());
export const adminDb = () => getFirestore(adminApp());

export const ACTIVE_EVENT_ID = process.env.NEXT_PUBLIC_ACTIVE_EVENT_ID ?? "summer-2026";

/**
 * Verifies the Bearer token on a request and requires the director claim.
 * Returns the decoded token, or throws a Response-shaped error object.
 */
export async function requireDirector(request: Request) {
  const header = request.headers.get("authorization") ?? "";
  const match = header.match(/^Bearer (.+)$/);
  if (!match) {
    throw new Response(JSON.stringify({ error: "Missing bearer token" }), { status: 401 });
  }
  const decoded = await adminAuth()
    .verifyIdToken(match[1])
    .catch(() => {
      throw new Response(JSON.stringify({ error: "Invalid token" }), { status: 401 });
    });
  if (decoded.role !== "director") {
    throw new Response(JSON.stringify({ error: "Director role required" }), { status: 403 });
  }
  return decoded;
}

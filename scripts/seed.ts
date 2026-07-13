/**
 * Seeds the active event and its 16 teams. Idempotent — teams already present
 * (matched by name) are skipped.
 *
 * Usage: npm run seed
 * Requires FIREBASE_ADMIN_* env vars (reads .env.local).
 */
import "dotenv/config";
import { config } from "dotenv";
import { cert, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

config({ path: ".env.local" });

const TEAMS = [
  "Tribe TLT Gold",
  "Carolina Elite Foster",
  "Team Long Island Laird",
  "EC Bullets Moore",
  "Southern Heat National 2k11",
  "Connecticut Charge 14u Gold",
  "Unity Johnston",
  "Carolina Elite - Martens / Maddaluna",
  "TN Mojo 2029/2030 - Howard",
  "TN Mojo Griebe 29/30",
  "Empire State Huskies Hotle",
  "Polar Crush - Bilodeau",
  "NJ Batbusters Torres",
  "Thunder National 14U Falciglia",
  "SOX Fastpitch 14u National JB",
  "Texas Elite Premier 14U CTX",
];

async function main() {
  const eventId = process.env.NEXT_PUBLIC_ACTIVE_EVENT_ID ?? "summer-2026";

  initializeApp({
    credential: cert({
      projectId: process.env.FIREBASE_ADMIN_PROJECT_ID,
      clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
      privateKey: (process.env.FIREBASE_ADMIN_PRIVATE_KEY ?? "").replace(/\\n/g, "\n"),
    }),
  });
  const db = getFirestore();

  const eventRef = db.collection("events").doc(eventId);
  const eventSnap = await eventRef.get();
  if (!eventSnap.exists) {
    await eventRef.set({
      name: "Triple Crown Sports Showcase — Summer 2026",
      createdAt: FieldValue.serverTimestamp(),
    });
    console.log(`Created event ${eventId}`);
  } else {
    console.log(`Event ${eventId} already exists`);
  }

  const teamsRef = eventRef.collection("teams");
  const existing = await teamsRef.get();
  const existingNames = new Set(existing.docs.map((d) => d.data().name));

  for (const name of TEAMS) {
    if (existingNames.has(name)) {
      console.log(`Skip (exists): ${name}`);
      continue;
    }
    await teamsRef.add({
      name,
      nameLower: name.toLowerCase(),
      playerCount: 0,
    });
    console.log(`Seeded: ${name}`);
  }

  console.log("Done.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

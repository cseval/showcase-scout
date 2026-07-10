/**
 * Grants the director role to a user by email.
 * The user must have signed in to the app at least once.
 *
 * Usage: npm run set-director -- director@email.com
 */
import "dotenv/config";
import { config } from "dotenv";
import { cert, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

config({ path: ".env.local" });

async function main() {
  const email = process.argv[2];
  if (!email) {
    console.error("Usage: npm run set-director -- director@email.com");
    process.exit(1);
  }

  initializeApp({
    credential: cert({
      projectId: process.env.FIREBASE_ADMIN_PROJECT_ID,
      clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
      privateKey: (process.env.FIREBASE_ADMIN_PRIVATE_KEY ?? "").replace(/\\n/g, "\n"),
    }),
  });

  const auth = getAuth();
  const user = await auth.getUserByEmail(email);
  await auth.setCustomUserClaims(user.uid, { role: "director" });
  console.log(`Set role=director on ${email} (uid ${user.uid}).`);
  console.log("The user must sign out and back in (or refresh their token) to pick it up.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

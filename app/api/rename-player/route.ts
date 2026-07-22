import { NextResponse } from "next/server";
import { ACTIVE_EVENT_ID, adminDb } from "@/lib/firebaseAdmin";
import { renamePlayerRequestSchema } from "@/lib/schemas";

// Fixes a player's jersey number/name and rolls the change onto every
// evaluation's denormalized display snapshot (dashboard rows, CSV export,
// other coaches' "Your evaluations" list). Not PIN-gated: Firestore rules
// already let any coach edit a player's own number/name directly, this just
// extends that same trust level to the eval cascade, which rules can't do
// client-side since an evaluation is only writable by its original coach.
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = renamePlayerRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const { teamId, playerId, jerseyNumber, name } = parsed.data;

  const db = adminDb();
  const eventRef = db.collection("events").doc(ACTIVE_EVENT_ID);
  const playerRef = eventRef.collection("teams").doc(teamId).collection("players").doc(playerId);

  const playerSnap = await playerRef.get();
  if (!playerSnap.exists) {
    return NextResponse.json({ error: "Player not found" }, { status: 404 });
  }

  const evalsSnap = await eventRef
    .collection("evaluations")
    .where("playerId", "==", playerId)
    .get();

  const batch = db.batch();
  batch.update(playerRef, { jerseyNumber, name });
  for (const evalDoc of evalsSnap.docs) {
    batch.update(evalDoc.ref, { playerNumber: jerseyNumber, playerName: name });
  }
  await batch.commit();

  return NextResponse.json({ ok: true, updatedEvaluations: evalsSnap.size });
}

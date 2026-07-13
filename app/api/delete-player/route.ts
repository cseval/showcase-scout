import { NextResponse } from "next/server";
import { ACTIVE_EVENT_ID, adminDb, requirePin } from "@/lib/firebaseAdmin";
import { deletePlayerRequestSchema } from "@/lib/schemas";

// Permanently removes a player: the player doc, ALL of their evaluations
// (both rubrics), and any showcase selections. Used by the director to clean
// up test entries, wrong-team adds, and junk data.
export async function POST(request: Request) {
  const denied = requirePin(request);
  if (denied) return denied;

  const body = await request.json().catch(() => null);
  const parsed = deletePlayerRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const { teamId, playerId } = parsed.data;

  const db = adminDb();
  const eventRef = db.collection("events").doc(ACTIVE_EVENT_ID);
  const playerRef = eventRef.collection("teams").doc(teamId).collection("players").doc(playerId);

  // No existence check: if the player doc was already removed (e.g. manually
  // in the console), still clean up the orphaned evaluations and selections.
  const evalsSnap = await eventRef
    .collection("evaluations")
    .where("playerId", "==", playerId)
    .get();

  const batch = db.batch();
  for (const evalDoc of evalsSnap.docs) batch.delete(evalDoc.ref);
  for (const type of ["position", "pitcher"]) {
    batch.delete(eventRef.collection("selections").doc(`${playerId}_${type}`));
  }
  batch.delete(playerRef);
  await batch.commit();

  return NextResponse.json({ ok: true, deletedEvaluations: evalsSnap.size });
}

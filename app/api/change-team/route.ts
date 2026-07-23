import { NextResponse } from "next/server";
import { ACTIVE_EVENT_ID, adminDb, requirePin } from "@/lib/firebaseAdmin";
import { changeTeamRequestSchema } from "@/lib/schemas";

// Moves a player to a different team: team membership is the Firestore path
// (teams/{teamId}/players/{playerId}), not a field, so this recreates the
// player doc under the new team with the same id and deletes the old one,
// then rolls the new team onto every evaluation's denormalized teamId/
// teamName (dashboard rows, CSV export, other coaches' "Your evaluations").
// Director-only: reassigning a player across teams is closer in weight to
// merge/delete than to the ungated number/name fix.
export async function POST(request: Request) {
  const denied = requirePin(request);
  if (denied) return denied;

  const body = await request.json().catch(() => null);
  const parsed = changeTeamRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const { teamId, playerId, newTeamId } = parsed.data;
  if (newTeamId === teamId) {
    return NextResponse.json({ error: "Player is already on that team" }, { status: 400 });
  }

  const db = adminDb();
  const eventRef = db.collection("events").doc(ACTIVE_EVENT_ID);
  const oldPlayerRef = eventRef.collection("teams").doc(teamId).collection("players").doc(playerId);
  const newTeamRef = eventRef.collection("teams").doc(newTeamId);

  const [playerSnap, newTeamSnap] = await Promise.all([oldPlayerRef.get(), newTeamRef.get()]);
  if (!playerSnap.exists) {
    return NextResponse.json({ error: "Player not found" }, { status: 404 });
  }
  if (!newTeamSnap.exists) {
    return NextResponse.json({ error: "Target team not found" }, { status: 404 });
  }
  const newTeam = newTeamSnap.data()!;

  const evalsSnap = await eventRef
    .collection("evaluations")
    .where("playerId", "==", playerId)
    .get();

  const batch = db.batch();
  batch.set(newTeamRef.collection("players").doc(playerId), playerSnap.data()!);
  batch.delete(oldPlayerRef);
  for (const evalDoc of evalsSnap.docs) {
    batch.update(evalDoc.ref, { teamId: newTeamId, teamName: newTeam.name });
  }
  await batch.commit();

  return NextResponse.json({ ok: true, movedEvaluations: evalsSnap.size });
}

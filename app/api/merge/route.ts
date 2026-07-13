import { NextResponse } from "next/server";
import { ACTIVE_EVENT_ID, adminDb, requirePin } from "@/lib/firebaseAdmin";
import { mergeRequestSchema } from "@/lib/schemas";

export async function POST(request: Request) {
  const denied = requirePin(request);
  if (denied) return denied;

  const body = await request.json().catch(() => null);
  const parsed = mergeRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const { teamId, losingPlayerId, winningPlayerId } = parsed.data;
  if (losingPlayerId === winningPlayerId) {
    return NextResponse.json({ error: "Cannot merge a player into itself" }, { status: 400 });
  }

  const db = adminDb();
  const eventRef = db.collection("events").doc(ACTIVE_EVENT_ID);
  const teamRef = eventRef.collection("teams").doc(teamId);
  const losingRef = teamRef.collection("players").doc(losingPlayerId);
  const winningRef = teamRef.collection("players").doc(winningPlayerId);

  const [losingSnap, winningSnap] = await Promise.all([losingRef.get(), winningRef.get()]);
  if (!losingSnap.exists || !winningSnap.exists) {
    return NextResponse.json({ error: "Player not found" }, { status: 404 });
  }
  if (winningSnap.data()?.mergedInto != null) {
    return NextResponse.json(
      { error: "Target player was already merged away" },
      { status: 400 }
    );
  }

  const winner = winningSnap.data()!;
  const evalsSnap = await eventRef
    .collection("evaluations")
    .where("playerId", "==", losingPlayerId)
    .get();

  const batch = db.batch();
  // Repoint evaluations at the winning player, refreshing the denormalized
  // display snapshot so the dashboard and CSV show the canonical identity.
  // Each evaluation keeps its own playerType (pitcher/position rubrics stay
  // separate rollup rows).
  for (const evalDoc of evalsSnap.docs) {
    batch.update(evalDoc.ref, {
      playerId: winningPlayerId,
      playerNumber: winner.jerseyNumber ?? null,
      playerName: winner.name ?? null,
    });
  }
  batch.update(losingRef, { mergedInto: winningPlayerId });
  // Selections are keyed {playerId}_{playerType}; move any for the loser.
  for (const type of ["position", "pitcher"]) {
    const sel = await eventRef.collection("selections").doc(`${losingPlayerId}_${type}`).get();
    if (sel.exists) {
      batch.set(eventRef.collection("selections").doc(`${winningPlayerId}_${type}`), sel.data()!);
      batch.delete(sel.ref);
    }
  }
  await batch.commit();

  return NextResponse.json({ ok: true, movedEvaluations: evalsSnap.size });
}

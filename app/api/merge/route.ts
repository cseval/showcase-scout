import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { ACTIVE_EVENT_ID, adminDb, requireDirector } from "@/lib/firebaseAdmin";
import { mergeRequestSchema } from "@/lib/schemas";

export async function POST(request: Request) {
  try {
    await requireDirector(request);
  } catch (resp) {
    if (resp instanceof Response) return resp;
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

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
  for (const evalDoc of evalsSnap.docs) {
    batch.update(evalDoc.ref, {
      playerId: winningPlayerId,
      playerNumber: winner.jerseyNumber ?? null,
      playerName: winner.name ?? null,
    });
  }
  batch.update(losingRef, { mergedInto: winningPlayerId });
  batch.update(teamRef, { playerCount: FieldValue.increment(-1) });
  // A selection for the losing player moves to the winner.
  const losingSelection = await eventRef.collection("selections").doc(losingPlayerId).get();
  if (losingSelection.exists) {
    batch.set(eventRef.collection("selections").doc(winningPlayerId), losingSelection.data()!);
    batch.delete(losingSelection.ref);
  }
  await batch.commit();

  return NextResponse.json({ ok: true, movedEvaluations: evalsSnap.size });
}

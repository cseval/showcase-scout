import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { ACTIVE_EVENT_ID, adminDb, requirePin } from "@/lib/firebaseAdmin";
import { voidEvalRequestSchema } from "@/lib/schemas";

// Soft-void (or restore) a single evaluation. A voided eval is excluded from
// all rankings, averages, and CSV export but stays in the database so the
// director can restore it. The player and their other evaluations are
// untouched. Runs via the Admin SDK (PIN-gated), which bypasses the
// client-side "no delete" Firestore rule.
export async function POST(request: Request) {
  const denied = requirePin(request);
  if (denied) return denied;

  const body = await request.json().catch(() => null);
  const parsed = voidEvalRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const { evalId, voided } = parsed.data;

  const ref = adminDb()
    .collection("events")
    .doc(ACTIVE_EVENT_ID)
    .collection("evaluations")
    .doc(evalId);

  const snap = await ref.get();
  if (!snap.exists) {
    return NextResponse.json({ error: "Evaluation not found" }, { status: 404 });
  }

  await ref.update({
    voided,
    voidedAt: voided ? FieldValue.serverTimestamp() : null,
  });

  return NextResponse.json({ ok: true, evalId, voided });
}

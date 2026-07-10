import { NextResponse } from "next/server";
import { ACTIVE_EVENT_ID, adminDb, requireDirector } from "@/lib/firebaseAdmin";

const csvField = (value: unknown): string =>
  `"${String(value ?? "").replace(/"/g, '""')}"`;

export async function GET(request: Request) {
  try {
    await requireDirector(request);
  } catch (resp) {
    if (resp instanceof Response) return resp;
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const snap = await adminDb()
    .collection("events")
    .doc(ACTIVE_EVENT_ID)
    .collection("evaluations")
    .get();

  const header = [
    "Team",
    "Number",
    "Name",
    "Type",
    "Category",
    "Skill",
    "Score",
    "Composite",
    "Notes",
    "CoachEmail",
    "Timestamp",
  ];
  const rows: string[] = [header.map(csvField).join(",")];

  for (const doc of snap.docs) {
    const e = doc.data();
    const createdAt = e.createdAt?.toDate?.()?.toISOString() ?? "";
    const scores: Record<string, Record<string, number>> = e.scores ?? {};
    // One row per skill score.
    for (const [category, skills] of Object.entries(scores)) {
      for (const [skill, score] of Object.entries(skills)) {
        rows.push(
          [
            e.teamName,
            e.playerNumber,
            e.playerName,
            e.playerType,
            category,
            skill,
            score,
            typeof e.composite === "number" ? e.composite.toFixed(2) : "",
            (e.notes ?? "").replace(/\n/g, " "),
            e.coachEmail,
            createdAt,
          ]
            .map(csvField)
            .join(",")
        );
      }
    }
  }

  return new NextResponse(rows.join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="showcase-evaluations.csv"',
    },
  });
}

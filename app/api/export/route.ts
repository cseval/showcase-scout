import { NextResponse } from "next/server";
import { ACTIVE_EVENT_ID, adminDb, requirePin } from "@/lib/firebaseAdmin";

const csvField = (value: unknown): string =>
  `"${String(value ?? "").replace(/"/g, '""')}"`;

// Mountain time (America/Denver handles MST/MDT automatically).
const formatMountain = (d: Date): string =>
  d.toLocaleString("en-US", {
    timeZone: "America/Denver",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

export async function GET(request: Request) {
  const denied = requirePin(request);
  if (denied) return denied;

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
    "FB mph",
    "CH mph",
    "Grade (20-80)",
    "Notes",
    "Coach",
    "College",
    "Timestamp (MT)",
  ];
  const rows: string[] = [header.map(csvField).join(",")];

  for (const doc of snap.docs) {
    const e = doc.data();
    if (e.voided === true) continue; // voided evals are excluded from export
    const createdDate = e.createdAt?.toDate?.();
    const createdAt = createdDate ? formatMountain(createdDate) : "";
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
            e.velocity?.highMph ?? "",
            e.velocity?.lowMph ?? "",
            typeof e.composite === "number" ? e.composite.toFixed(1) : "",
            (e.notes ?? "").replace(/\n/g, " "),
            e.coachName || e.coachEmail || e.coachId,
            e.coachCollege ?? "",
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

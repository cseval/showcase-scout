import { NextResponse } from "next/server";

// Verifies the director PIN so the dashboard can unlock client-side.
export async function POST(request: Request) {
  const expected = process.env.DIRECTOR_PIN;
  if (!expected) {
    return NextResponse.json({ error: "DIRECTOR_PIN is not configured" }, { status: 500 });
  }
  const body = await request.json().catch(() => null);
  if (typeof body?.pin !== "string" || body.pin !== expected) {
    return NextResponse.json({ error: "Invalid PIN" }, { status: 401 });
  }
  return NextResponse.json({ ok: true });
}

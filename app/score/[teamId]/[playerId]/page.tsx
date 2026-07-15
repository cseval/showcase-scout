"use client";

import {
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import AppBar from "@/components/AppBar";
import { RequireAuth, useAuth } from "@/components/AuthProvider";
import { TypeBadge } from "@/components/Badge";
import ScoreButtons from "@/components/ScoreButtons";
import StatCard from "@/components/StatCard";
import { db, eventPath } from "@/lib/firebase";
import { categoriesFor, SCORE_GUIDE, type PlayerType } from "@/lib/metrics";
import { trackWrite } from "@/lib/pendingSync";
import { evaluationCreateSchema } from "@/lib/schemas";
import {
  computeScores,
  fastballRating,
  fmt,
  fmt80,
  playerLabel,
  speedGapRating,
  type ScoresMap,
} from "@/lib/scoring";
import type { Player, Team } from "@/lib/types";

const parseMph = (s: string): number | null => {
  const n = parseFloat(s);
  return Number.isFinite(n) && n >= 20 && n <= 90 ? n : null;
};

function ScoreScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { teamId, playerId } = useParams<{ teamId: string; playerId: string }>();

  const [team, setTeam] = useState<Team | null>(null);
  const [player, setPlayer] = useState<Player | null>(null);
  // Rubric for THIS evaluation — defaults to how the player was added, but a
  // coach can score the same player as pitcher and position separately.
  const [evalType, setEvalType] = useState<PlayerType | null>(null);
  const [scores, setScores] = useState<ScoresMap>({});
  const [highMphStr, setHighMphStr] = useState("");
  const [lowMphStr, setLowMphStr] = useState("");
  const [notes, setNotes] = useState("");
  const [coachName, setCoachName] = useState("");
  const [coachCollege, setCoachCollege] = useState("");

  // Remembered per device so a coach types them once, not on every eval.
  useEffect(() => {
    queueMicrotask(() => {
      setCoachName(localStorage.getItem("coachName") ?? "");
      setCoachCollege(localStorage.getItem("coachCollege") ?? "");
    });
  }, []);

  const activeType: PlayerType = evalType ?? player?.playerType ?? "position";

  const switchType = (t: PlayerType) => {
    if (t === activeType) return;
    setEvalType(t);
    setScores({}); // different rubric — start clean
    setHighMphStr("");
    setLowMphStr("");
  };

  useEffect(() => {
    return onSnapshot(doc(db, eventPath("teams", teamId)), (snap) => {
      if (snap.exists()) setTeam({ id: snap.id, ...snap.data() } as Team);
    });
  }, [teamId]);

  useEffect(() => {
    return onSnapshot(doc(db, eventPath("teams", teamId, "players", playerId)), (snap) => {
      if (snap.exists()) setPlayer({ id: snap.id, ...snap.data() } as Player);
    });
  }, [teamId, playerId]);

  const highMph = parseMph(highMphStr);
  const lowMph = parseMph(lowMphStr);
  const velocity = activeType === "pitcher" ? { highMph, lowMph } : null;

  const live = useMemo(
    () => (player ? computeScores(activeType, scores, velocity) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [player, activeType, scores, highMph, lowMph]
  );

  const setSkill = (category: string, skill: string, value: number | null) => {
    setScores((prev) => {
      const cat = { ...(prev[category] ?? {}) };
      if (value == null) delete cat[skill];
      else cat[skill] = value;
      const next = { ...prev, [category]: cat };
      if (Object.keys(cat).length === 0) delete next[category];
      return next;
    });
  };

  const coachComplete = coachName.trim() !== "" && coachCollege.trim() !== "";
  const canSave = live?.composite != null && coachComplete;

  const save = () => {
    if (!user || !player || !team || !canSave || live?.composite == null) return;
    const evalData = {
      teamId,
      teamName: team.name,
      playerId,
      playerNumber: player.jerseyNumber,
      playerName: player.name,
      playerType: activeType,
      coachId: user.uid,
      coachEmail: user.email ?? "",
      coachName: coachName.trim(),
      coachCollege: coachCollege.trim(),
      scores,
      velocity,
      categoryAverages: live.categoryAverages,
      composite: live.composite,
      notes,
    };
    const parsed = evaluationCreateSchema.safeParse(evalData);
    if (!parsed.success) return;

    // Fire-and-forget: local write success is success (offline-tolerant).
    const evalRef = doc(collection(db, eventPath("evaluations")));
    trackWrite(setDoc(evalRef, { ...parsed.data, createdAt: serverTimestamp() }));
    localStorage.setItem("coachName", coachName.trim());
    localStorage.setItem("coachCollege", coachCollege.trim());

    const label = playerLabel(player) || "player";
    router.push(`/teams/${teamId}?saved=${encodeURIComponent(label)}`);
  };

  if (!player) {
    return (
      <>
        <AppBar sub={team?.name} onBack={() => router.push(`/teams/${teamId}`)} />
        <div className="tcs-shell">
          <div className="loading">Loading player…</div>
        </div>
      </>
    );
  }

  return (
    <>
      <AppBar sub={team?.name} onBack={() => router.push(`/teams/${teamId}`)} />
      <div className="tcs-shell">
        <div className="page-header">
          <h1>{playerLabel(player) || "Player"}</h1>
          <TypeBadge type={activeType} />
        </div>

        <div className="card">
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label>Scoring as</label>
            <div className="type-toggle">
              <button
                className={activeType === "position" ? "active" : ""}
                onClick={() => switchType("position")}
              >
                Position player
              </button>
              <button
                className={activeType === "pitcher" ? "active" : ""}
                onClick={() => switchType("pitcher")}
              >
                Pitcher
              </button>
            </div>
            <div className="form-hint">
              Score the same player separately under each rubric — switching clears
              unsaved scores.
            </div>
          </div>
        </div>

        <StatCard
          label="Composite score (of 80)"
          value={fmt80(live?.composite)}
          style={{ marginBottom: 16 }}
        />
        <div className="form-hint" style={{ textAlign: "center", marginTop: -10, marginBottom: 14 }}>
          {SCORE_GUIDE}
        </div>

        {categoriesFor(activeType).map((cat) => {
          const ca = live?.catAvgs.find((c) => c.name === cat.name);
          const isVelocity = activeType === "pitcher" && cat.name === "Velocity";
          return (
            <div className="card" key={cat.name}>
              <div className="cat-head">
                <h2 style={{ margin: 0 }}>
                  {cat.name}{" "}
                  <span className="count" style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--text-muted)", fontWeight: 400 }}>
                    {Math.round(cat.weight * 100)}%
                  </span>
                </h2>
                <span className="avg">
                  {fmt(ca?.avg)}{" "}
                  <span className="count">
                    {ca?.scored ?? 0}/{ca?.total ?? cat.skills.length}
                  </span>
                </span>
              </div>

              {isVelocity && (
                <>
                  <div style={{ display: "flex", gap: 10 }}>
                    <div className="form-group" style={{ flex: 1 }}>
                      <label htmlFor="highMph">Fastball / rise (mph)</label>
                      <input
                        id="highMph"
                        inputMode="decimal"
                        value={highMphStr}
                        onChange={(e) => setHighMphStr(e.target.value)}
                        placeholder="—"
                      />
                    </div>
                    <div className="form-group" style={{ flex: 1 }}>
                      <label htmlFor="lowMph">Change up (mph)</label>
                      <input
                        id="lowMph"
                        inputMode="decimal"
                        value={lowMphStr}
                        onChange={(e) => setLowMphStr(e.target.value)}
                        placeholder="—"
                      />
                    </div>
                  </div>
                  <div className="form-hint" style={{ marginTop: -6, marginBottom: 8 }}>
                    {highMph != null
                      ? `Speed rating ${fastballRating(highMph)}/5` +
                        (lowMph != null
                          ? ` · gap ${(highMph - lowMph).toFixed(0)} mph rates ${speedGapRating(highMph, lowMph)}/5`
                          : "")
                      : "Speeds convert to 1–5 ratings automatically (<50=1 · 50–54=2 · 55–59=3 · 60–62=4 · 63+=5)."}
                  </div>
                </>
              )}

              {cat.skills.map((skill) => (
                <div className="skill-row" key={skill}>
                  <span className="sname">{skill}</span>
                  <ScoreButtons
                    value={scores[cat.name]?.[skill] ?? null}
                    onChange={(v) => setSkill(cat.name, skill, v)}
                  />
                </div>
              ))}
            </div>
          );
        })}

        <div className="card">
          <div style={{ display: "flex", gap: 10 }}>
            <div className="form-group" style={{ flex: 1 }}>
              <label htmlFor="coachName">Coach name *</label>
              <input
                id="coachName"
                value={coachName}
                onChange={(e) => setCoachName(e.target.value)}
                placeholder="e.g. Sarah Daniels"
                autoComplete="off"
              />
            </div>
            <div className="form-group" style={{ flex: 1 }}>
              <label htmlFor="coachCollege">College *</label>
              <input
                id="coachCollege"
                value={coachCollege}
                onChange={(e) => setCoachCollege(e.target.value)}
                placeholder="e.g. State University"
                autoComplete="off"
              />
            </div>
          </div>
          <div className="form-hint" style={{ marginTop: -6, marginBottom: 12 }}>
            Required — remembered on this device for your next evaluations.
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label htmlFor="notes">Notes for the event director</label>
            <textarea
              id="notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. plus arm from the hole, projectable frame…"
            />
          </div>
        </div>

        <div className="sticky-actions">
          <button className="btn btn-primary btn-block" disabled={!canSave} onClick={save}>
            {live?.composite == null
              ? "Save evaluation"
              : coachComplete
                ? "Save evaluation"
                : "Enter coach name & college to save"}
          </button>
        </div>
      </div>
    </>
  );
}

export default function ScorePage() {
  return (
    <RequireAuth>
      <ScoreScreen />
    </RequireAuth>
  );
}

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
import { categoriesFor, type PlayerType } from "@/lib/metrics";
import { trackWrite } from "@/lib/pendingSync";
import { evaluationCreateSchema } from "@/lib/schemas";
import { computeScores, fmt, playerLabel, type ScoresMap } from "@/lib/scoring";
import type { Player, Team } from "@/lib/types";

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
  const [notes, setNotes] = useState("");
  const [coachName, setCoachName] = useState("");

  // Remembered per device so a coach types it once, not on every eval.
  useEffect(() => {
    queueMicrotask(() => {
      setCoachName(localStorage.getItem("coachName") ?? "");
    });
  }, []);

  const activeType: PlayerType = evalType ?? player?.playerType ?? "position";

  const switchType = (t: PlayerType) => {
    if (t === activeType) return;
    setEvalType(t);
    setScores({}); // different rubric — start clean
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

  const live = useMemo(
    () => (player ? computeScores(activeType, scores) : null),
    [player, activeType, scores]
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

  const save = () => {
    if (!user || !player || !team || live?.composite == null) return;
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
      scores,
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
          label="Composite score"
          value={fmt(live?.composite)}
          style={{ marginBottom: 16 }}
        />

        {categoriesFor(activeType).map((cat) => {
          const ca = live?.catAvgs.find((c) => c.name === cat.name);
          return (
            <div className="card" key={cat.name}>
              <div className="cat-head">
                <h2 style={{ margin: 0 }}>{cat.name}</h2>
                <span className="avg">
                  {fmt(ca?.avg)}{" "}
                  <span className="count">
                    {ca?.scored ?? 0}/{ca?.total ?? cat.skills.length}
                  </span>
                </span>
              </div>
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
          <div className="form-group">
            <label htmlFor="coachName">Coach or school (optional)</label>
            <input
              id="coachName"
              value={coachName}
              onChange={(e) => setCoachName(e.target.value)}
              placeholder="e.g. Coach Daniels — State U"
              autoComplete="off"
            />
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
          <button
            className="btn btn-primary btn-block"
            disabled={live?.composite == null}
            onClick={save}
          >
            Save evaluation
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

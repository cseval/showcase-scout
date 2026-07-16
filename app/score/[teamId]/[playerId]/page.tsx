"use client";

import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import AppBar from "@/components/AppBar";
import { RequireAuth, useAuth } from "@/components/AuthProvider";
import { TypeBadge } from "@/components/Badge";
import ScoreButtons from "@/components/ScoreButtons";
import ScoreSlider from "@/components/ScoreSlider";
import StatCard from "@/components/StatCard";
import { db, eventPath } from "@/lib/firebase";
import { categoriesFor, SCORE_GUIDE, type PlayerType } from "@/lib/metrics";
import { trackWrite } from "@/lib/pendingSync";
import { evaluationCreateSchema } from "@/lib/schemas";
import {
  computeScores,
  fiveToSlider,
  fmt,
  fmt80,
  playerLabel,
  type ScoresMap,
} from "@/lib/scoring";
import type { Evaluation, Player, Team } from "@/lib/types";

const parseMph = (s: string): number | null => {
  const n = parseFloat(s);
  return Number.isFinite(n) && n >= 20 && n <= 90 ? n : null;
};

function ScoreScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { teamId, playerId } = useParams<{ teamId: string; playerId: string }>();
  const searchParams = useSearchParams();
  // Editing an existing evaluation (opened from "Your evaluations").
  const editId = searchParams.get("edit");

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
  // Player identity, editable right on the scoring screen (fixes "forgot the
  // number/name" after the fact).
  const [pNum, setPNum] = useState("");
  const [pName, setPName] = useState("");
  const identitySeeded = useRef(false);
  const [origEval, setOrigEval] = useState<Evaluation | null>(null);

  // Remembered per device so a coach types them once, not on every eval.
  useEffect(() => {
    queueMicrotask(() => {
      setCoachName((prev) => prev || (localStorage.getItem("coachName") ?? ""));
      setCoachCollege((prev) => prev || (localStorage.getItem("coachCollege") ?? ""));
    });
  }, []);

  useEffect(() => {
    return onSnapshot(doc(db, eventPath("teams", teamId)), (snap) => {
      if (snap.exists()) setTeam({ id: snap.id, ...snap.data() } as Team);
    });
  }, [teamId]);

  useEffect(() => {
    return onSnapshot(doc(db, eventPath("teams", teamId, "players", playerId)), (snap) => {
      if (!snap.exists()) return;
      const p = { id: snap.id, ...snap.data() } as Player;
      setPlayer(p);
      if (!identitySeeded.current) {
        identitySeeded.current = true;
        setPNum(p.jerseyNumber ?? "");
        setPName(p.name ?? "");
      }
    });
  }, [teamId, playerId]);

  // Edit mode: prefill everything from the saved evaluation.
  useEffect(() => {
    if (!editId) return;
    getDoc(doc(db, eventPath("evaluations", editId))).then((snap) => {
      if (!snap.exists()) return;
      const e = { id: snap.id, ...snap.data() } as Evaluation;
      setOrigEval(e);
      setEvalType(e.playerType);
      setScores(e.scores ?? {});
      setHighMphStr(e.velocity?.highMph != null ? String(e.velocity.highMph) : "");
      setLowMphStr(e.velocity?.lowMph != null ? String(e.velocity.lowMph) : "");
      setNotes(e.notes ?? "");
      if (e.coachName) setCoachName(e.coachName);
      if (e.coachCollege) setCoachCollege(e.coachCollege);
    });
  }, [editId]);

  const activeType: PlayerType = evalType ?? player?.playerType ?? "position";

  // An evaluation's rubric is fixed. When opened from "Your evaluations", the
  // toggle switches between editing that saved eval (its own rubric) and
  // drafting a NEW eval for the other role — flipping back re-attaches and
  // restores the saved scores, so it can never create a duplicate.
  const editingSaved = origEval != null && activeType === origEval.playerType;

  const switchType = (t: PlayerType) => {
    if (t === activeType) return;
    setEvalType(t);
    if (origEval && t === origEval.playerType) {
      // Back to the saved eval's rubric — restore what was saved.
      setScores(origEval.scores ?? {});
      setHighMphStr(origEval.velocity?.highMph != null ? String(origEval.velocity.highMph) : "");
      setLowMphStr(origEval.velocity?.lowMph != null ? String(origEval.velocity.lowMph) : "");
      setNotes(origEval.notes ?? "");
    } else {
      setScores({}); // different rubric — start clean
      setHighMphStr("");
      setLowMphStr("");
      if (origEval) setNotes("");
    }
  };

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

  const identityComplete = pNum.trim() !== "" || pName.trim() !== "";
  const coachComplete = coachName.trim() !== "" && coachCollege.trim() !== "";
  const canSave = live?.composite != null && coachComplete && identityComplete;

  const save = () => {
    if (!user || !player || !team || !canSave || live?.composite == null) return;
    const jerseyNumber = pNum.trim() || null;
    const name = pName.trim() || null;

    const evalData = {
      teamId,
      teamName: team.name,
      playerId,
      playerNumber: jerseyNumber,
      playerName: name,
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
    if (jerseyNumber !== player.jerseyNumber || name !== player.name) {
      trackWrite(
        updateDoc(doc(db, eventPath("teams", teamId, "players", playerId)), {
          jerseyNumber,
          name,
        })
      );
    }
    const evalRef =
      editingSaved && editId
        ? doc(db, eventPath("evaluations", editId))
        : doc(collection(db, eventPath("evaluations")));
    trackWrite(
      setDoc(evalRef, {
        ...parsed.data,
        createdAt: (editingSaved && origEval?.createdAt) || serverTimestamp(),
      })
    );
    localStorage.setItem("coachName", coachName.trim());
    localStorage.setItem("coachCollege", coachCollege.trim());

    const label = playerLabel({ jerseyNumber, name }) || "player";
    router.push(`/teams/${teamId}?saved=${encodeURIComponent(label)}`);
  };

  if (!player || (editId && !origEval)) {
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
          <h1>{playerLabel({ jerseyNumber: pNum.trim() || null, name: pName.trim() || null }) || "Player"}</h1>
          <TypeBadge type={activeType} />
        </div>
        {origEval && (
          <div className="page-sub">
            {editingSaved
              ? "Editing your saved evaluation — changes overwrite it."
              : "New evaluation for her other role — your saved one stays as is."}
          </div>
        )}

        <div className="card">
          <div style={{ display: "flex", gap: 10 }}>
            <div className="form-group" style={{ width: 90 }}>
              <label htmlFor="pnum">Number</label>
              <input
                id="pnum"
                value={pNum}
                onChange={(e) => setPNum(e.target.value)}
                placeholder="—"
                inputMode="numeric"
              />
            </div>
            <div className="form-group" style={{ flex: 1 }}>
              <label htmlFor="pname">Name</label>
              <input
                id="pname"
                value={pName}
                onChange={(e) => setPName(e.target.value)}
                placeholder="If known"
              />
            </div>
          </div>
          <div className="form-hint" style={{ marginTop: -6 }}>
            Fix or fill these any time — at least one is required.
          </div>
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
              {origEval
                ? "Your saved evaluation keeps its role — the other side of this toggle is a new evaluation."
                : "Score the same player separately under each rubric — switching clears unsaved scores."}
            </div>
          </div>
        </div>

        <StatCard
          label="Scout grade (20–80)"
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
                <h2 style={{ margin: 0 }}>{cat.name}</h2>
                <span className="avg">
                  {cat.slider && cat.skills.length === 1 && ca?.avg != null
                    ? `${fiveToSlider(ca.avg).toFixed(1)} / 10`
                    : fmt(ca?.avg)}{" "}
                  <span className="count">
                    {ca?.scored ?? 0}/{ca?.total ?? cat.skills.length}
                  </span>
                </span>
              </div>

              {isVelocity && (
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
              )}

              {cat.skills.map((skill) =>
                cat.slider?.skill === skill ? (
                  <div className="skill-row-slider" key={skill}>
                    <span className="sname">{skill}</span>
                    <ScoreSlider
                      value={scores[cat.name]?.[skill] ?? null}
                      onChange={(v) => setSkill(cat.name, skill, v)}
                      minLabel={cat.slider.minLabel}
                      maxLabel={cat.slider.maxLabel}
                    />
                  </div>
                ) : (
                  <div className="skill-row" key={skill}>
                    <span className="sname">{skill}</span>
                    <ScoreButtons
                      value={scores[cat.name]?.[skill] ?? null}
                      onChange={(v) => setSkill(cat.name, skill, v)}
                    />
                  </div>
                )
              )}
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
            {live?.composite != null && !coachComplete
              ? "Enter coach name & college to save"
              : editingSaved
                ? "Update evaluation"
                : "Save evaluation"}
          </button>
        </div>
      </div>
    </>
  );
}

export default function ScorePage() {
  return (
    <RequireAuth>
      <Suspense fallback={<div className="loading">Loading…</div>}>
        <ScoreScreen />
      </Suspense>
    </RequireAuth>
  );
}

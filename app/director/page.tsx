"use client";

import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from "firebase/firestore";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useMemo, useState } from "react";
import AppBar from "@/components/AppBar";
import { RequireAuth, useAuth } from "@/components/AuthProvider";
import { TypeBadge } from "@/components/Badge";
import StatCard from "@/components/StatCard";
import { db, eventPath } from "@/lib/firebase";
import type { PlayerType } from "@/lib/metrics";
import { fmt80, playerLabel } from "@/lib/scoring";
import type { Evaluation, Player, Team } from "@/lib/types";

const PIN_KEY = "directorPin";

type CoachEval = {
  id: string; // evaluation doc id — used to void/restore this exact eval
  coachName: string;
  coachCollege: string;
  composite: number;
  voided: boolean;
};

type RollupRow = {
  key: string; // `${playerId}_${playerType}` — a player scored under both rubrics gets two rows
  playerId: string;
  teamId: string;
  teamName: string;
  playerNumber: string | null;
  playerName: string | null;
  playerType: PlayerType;
  count: number; // active (non-voided) evaluations
  skillCount: number; // total skill scores across active evaluations
  avgComposite: number | null; // null when every eval in the row is voided
  coaches: CoachEval[]; // one entry per evaluation (voided included), active first
};

const countSkills = (scores: Evaluation["scores"]): number =>
  Object.values(scores ?? {}).reduce((sum, cat) => sum + Object.keys(cat).length, 0);

function PinGate({ onUnlock }: { onUnlock: (pin: string) => void }) {
  const router = useRouter();
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setChecking(true);
    setError("");
    try {
      const res = await fetch("/api/director-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? "Invalid PIN");
      }
      sessionStorage.setItem(PIN_KEY, pin);
      onUnlock(pin);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid PIN");
    } finally {
      setChecking(false);
    }
  };

  return (
    <>
      <AppBar sub="Event Director" onBack={() => router.push("/teams")} />
      <div className="tcs-shell">
        <div className="page-header">
          <h1>Director access</h1>
        </div>
        <div className="page-sub">Enter the event director PIN to view the rankings.</div>
        <div className="card">
          {error && <div className="status-note status-note-error">{error}</div>}
          <form onSubmit={submit}>
            <div className="form-group">
              <label htmlFor="pin">PIN</label>
              <input
                id="pin"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="••••"
              />
            </div>
            <button
              type="submit"
              className="btn btn-primary btn-block"
              disabled={pin.trim() === "" || checking}
            >
              {checking ? "Checking…" : "Unlock"}
            </button>
          </form>
        </div>
      </div>
    </>
  );
}

function DirectorScreen({ pin }: { pin: string }) {
  const router = useRouter();
  const { user } = useAuth();

  const [evals, setEvals] = useState<Evaluation[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [hideSingle, setHideSingle] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [mergeRow, setMergeRow] = useState<RollupRow | null>(null);
  const [mergeCandidates, setMergeCandidates] = useState<Player[] | null>(null);
  const [mergeTarget, setMergeTarget] = useState<string>("");
  const [deleteRow, setDeleteRow] = useState<RollupRow | null>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [editRow, setEditRow] = useState<RollupRow | null>(null);
  const [editNum, setEditNum] = useState("");
  const [editName, setEditName] = useState("");
  const [editTeamId, setEditTeamId] = useState("");

  useEffect(() => {
    return onSnapshot(collection(db, eventPath("evaluations")), (snap) => {
      setEvals(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Evaluation));
    });
  }, []);

  useEffect(() => {
    return onSnapshot(collection(db, eventPath("selections")), (snap) => {
      setSelected(new Set(snap.docs.map((d) => d.id)));
    });
  }, []);

  useEffect(() => {
    const q = query(collection(db, eventPath("teams")), orderBy("name"));
    return onSnapshot(q, (snap) => {
      setTeams(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Team));
    });
  }, []);

  const rollup = useMemo<RollupRow[]>(() => {
    const map: Record<
      string,
      {
        comps: number[];
        latest: Evaluation;
        count: number;
        skillCount: number;
        coaches: CoachEval[];
      }
    > = {};
    for (const e of evals) {
      const key = `${e.playerId}_${e.playerType}`;
      const entry = (map[key] ??= {
        comps: [],
        latest: e,
        count: 0,
        skillCount: 0,
        coaches: [],
      });
      const voided = e.voided === true;
      entry.coaches.push({
        id: e.id,
        coachName: e.coachName,
        coachCollege: e.coachCollege,
        composite: e.composite,
        voided,
      });
      // Voided evals are listed for restore but excluded from all grade math.
      if (!voided) {
        entry.comps.push(e.composite);
        entry.count += 1;
        entry.skillCount += countSkills(e.scores);
        entry.latest = e; // prefer an active eval for the denormalized name/number
      }
    }
    return Object.entries(map)
      .map(([key, r]) => ({
        key,
        playerId: r.latest.playerId,
        teamId: r.latest.teamId,
        teamName: r.latest.teamName,
        playerNumber: r.latest.playerNumber,
        playerName: r.latest.playerName,
        playerType: r.latest.playerType,
        count: r.count,
        skillCount: r.skillCount,
        avgComposite: r.comps.length
          ? r.comps.reduce((a, b) => a + b, 0) / r.comps.length
          : null,
        // Active evals first (by grade), voided ones sink to the bottom.
        coaches: r.coaches
          .slice()
          .sort((a, b) =>
            a.voided === b.voided ? b.composite - a.composite : a.voided ? 1 : -1
          ),
      }))
      .sort((a, b) => (b.avgComposite ?? -Infinity) - (a.avgComposite ?? -Infinity));
  }, [evals]);

  const visibleRollup = useMemo(
    () => (hideSingle ? rollup.filter((r) => r.count >= 2) : rollup),
    [rollup, hideSingle]
  );

  const toggleExpand = (key: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  // Soft-void or restore a single evaluation. The onSnapshot listener refreshes
  // the UI once the write lands, so no local state juggling is needed.
  const setVoided = async (evalId: string, voided: boolean) => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/void-eval", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-director-pin": pin },
        body: JSON.stringify({ evalId, voided }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? `Request failed (${res.status})`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update the evaluation.");
    } finally {
      setBusy(false);
    }
  };

  const toggleSelect = (row: RollupRow) => {
    if (!user) return;
    const ref = doc(db, eventPath("selections", row.key));
    if (selected.has(row.key)) {
      deleteDoc(ref);
    } else {
      setDoc(ref, { selectedBy: user.uid, selectedAt: serverTimestamp() });
    }
  };

  const openMerge = async (row: RollupRow) => {
    setMergeRow(row);
    setMergeTarget("");
    setMergeCandidates(null);
    setError("");
    const q = query(
      collection(db, eventPath("teams", row.teamId, "players")),
      where("mergedInto", "==", null)
    );
    const snap = await getDocs(q);
    setMergeCandidates(
      snap.docs
        .map((d) => ({ id: d.id, ...d.data() }) as Player)
        .filter((p) => p.id !== row.playerId)
    );
  };

  const doMerge = async () => {
    if (!mergeRow || !mergeTarget) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/merge", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-director-pin": pin },
        body: JSON.stringify({
          teamId: mergeRow.teamId,
          losingPlayerId: mergeRow.playerId,
          winningPlayerId: mergeTarget,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? `Merge failed (${res.status})`);
      }
      setMergeRow(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Merge failed.");
    } finally {
      setBusy(false);
    }
  };

  const openEdit = (row: RollupRow) => {
    setEditRow(row);
    setEditNum(row.playerNumber ?? "");
    setEditName(row.playerName ?? "");
    setEditTeamId(row.teamId);
    setError("");
  };

  // Fixes the player's number/name and rolls it onto every evaluation for
  // them (both rubrics, every coach) — same cascade the roster page's own
  // "Edit" uses, just reachable from the director rollup too. Team
  // reassignment is director-only (PIN-gated), so it runs as a separate,
  // gated request before the ungated number/name update.
  const doEdit = async () => {
    if (!editRow) return;
    const jerseyNumber = editNum.trim() || null;
    const name = editName.trim() || null;
    if (!jerseyNumber && !name) {
      setError("At least one of number or name is required.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      let teamId = editRow.teamId;
      if (editTeamId !== editRow.teamId) {
        const res = await fetch("/api/change-team", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-director-pin": pin },
          body: JSON.stringify({
            teamId: editRow.teamId,
            playerId: editRow.playerId,
            newTeamId: editTeamId,
          }),
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error ?? `Team change failed (${res.status})`);
        }
        teamId = editTeamId;
      }

      const res = await fetch("/api/rename-player", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teamId,
          playerId: editRow.playerId,
          jerseyNumber,
          name,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? `Request failed (${res.status})`);
      }
      setEditRow(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save changes.");
    } finally {
      setBusy(false);
    }
  };

  const doDelete = async () => {
    if (!deleteRow) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/delete-player", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-director-pin": pin },
        body: JSON.stringify({ teamId: deleteRow.teamId, playerId: deleteRow.playerId }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? `Delete failed (${res.status})`);
      }
      setDeleteRow(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Delete failed.");
    } finally {
      setBusy(false);
    }
  };

  const exportCSV = async () => {
    setError("");
    try {
      const res = await fetch("/api/export", { headers: { "x-director-pin": pin } });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "showcase-evaluations.csv";
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export failed.");
    }
  };

  return (
    <>
      <AppBar sub="Event Director" onBack={() => router.push("/teams")} />
      <div className="tcs-shell tcs-shell-wide">
        <div className="page-header">
          <h1>Showcase selection</h1>
          <div className="dashboard-actions">
            <button
              className="btn btn-secondary btn-sm"
              disabled={evals.length === 0}
              onClick={() => router.push("/director/leaderboards")}
            >
              Leaderboards
            </button>
            <button
              className="btn btn-secondary btn-sm"
              disabled={evals.length === 0}
              onClick={() => router.push("/director/coaches")}
            >
              Coach calibration
            </button>
            <button
              className="btn btn-primary btn-sm"
              disabled={evals.length === 0}
              onClick={exportCSV}
            >
              Export CSV
            </button>
          </div>
        </div>
        <div className="page-sub">
          {evals.length} evaluation{evals.length === 1 ? "" : "s"} submitted · ranked by
          average composite across all coaches · pitcher and position scored separately
        </div>

        {error && <div className="status-note status-note-error">{error}</div>}

        <div className="stats-grid">
          <StatCard label="Selected" value={selected.size} />
          <StatCard label="Ranked rows" value={rollup.length} />
        </div>

        <label className="filter-toggle">
          <input
            type="checkbox"
            className="select-check"
            checked={hideSingle}
            onChange={(e) => setHideSingle(e.target.checked)}
          />
          Hide players with only 1 evaluation
          {hideSingle && rollup.length !== visibleRollup.length && (
            <span className="pill">{rollup.length - visibleRollup.length} hidden</span>
          )}
        </label>

        {visibleRollup.length === 0 ? (
          <div className="card">
            <div className="empty-state">
              {rollup.length === 0
                ? "No evaluations yet. Coach scores will roll up here for showcase-game selection."
                : "No players with 2+ evaluations yet."}
            </div>
          </div>
        ) : (
          <>
          {/* Phones: stacked cards (no horizontal scrolling) */}
          <div className="mobile-only">
            {visibleRollup.map((r, i) => (
              <div className="rank-card" key={r.key}>
                <div className="rc-top">
                  <span className="rc-rank">{i + 1}</span>
                  <input
                    type="checkbox"
                    className="select-check"
                    checked={selected.has(r.key)}
                    onChange={() => toggleSelect(r)}
                    aria-label={`Select ${playerLabel({ jerseyNumber: r.playerNumber, name: r.playerName })} for showcase`}
                  />
                  <span className="rc-player">
                    {playerLabel({ jerseyNumber: r.playerNumber, name: r.playerName }) || "—"}
                  </span>
                  <span className="rc-comp">{fmt80(r.avgComposite)}</span>
                </div>
                <div className="rc-meta">
                  <TypeBadge type={r.playerType} short />
                  <span>{r.teamName}</span>
                  <span>
                    {r.count} eval{r.count === 1 ? "" : "s"} · {r.skillCount} skill
                    {r.skillCount === 1 ? "" : "s"}
                  </span>
                </div>
                <div className="rc-actions">
                  <button
                    className="btn btn-secondary btn-sm"
                    onClick={() => toggleExpand(r.key)}
                    aria-expanded={expanded.has(r.key)}
                  >
                    {expanded.has(r.key)
                      ? "Hide evaluations"
                      : `Evaluations (${r.coaches.length})`}
                  </button>
                  <button className="btn btn-secondary btn-sm" onClick={() => openEdit(r)}>
                    Edit
                  </button>
                  <button className="btn btn-secondary btn-sm" onClick={() => openMerge(r)}>
                    Merge
                  </button>
                  <button className="btn btn-danger btn-sm" onClick={() => setDeleteRow(r)}>
                    Delete
                  </button>
                </div>
                {expanded.has(r.key) && (
                  <div style={{ marginTop: 8, display: "grid", gap: 8 }}>
                    {r.coaches.map((c) => (
                      <div
                        key={c.id}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 8,
                          fontSize: 13,
                          opacity: c.voided ? 0.55 : 1,
                        }}
                      >
                        <span style={{ textDecoration: c.voided ? "line-through" : "none" }}>
                          <span style={{ fontWeight: 600 }}>{c.coachName || "—"}</span>
                          <span style={{ color: "var(--text-secondary)" }}>
                            {" · "}
                            {c.coachCollege || "—"}
                          </span>
                        </span>
                        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span
                            className="mono"
                            style={{ textDecoration: c.voided ? "line-through" : "none" }}
                          >
                            {fmt80(c.composite)}
                          </span>
                          {c.voided ? (
                            <button
                              className="btn btn-secondary btn-sm"
                              disabled={busy}
                              onClick={() => setVoided(c.id, false)}
                            >
                              Restore
                            </button>
                          ) : (
                            <button
                              className="btn btn-danger btn-sm"
                              disabled={busy}
                              onClick={() => setVoided(c.id, true)}
                            >
                              Void
                            </button>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Desktop: full table */}
          <div className="card desktop-only">
            <div className="table-container">
              <table>
                <thead>
                  <tr>
                    <th>Rank</th>
                    <th>Sel</th>
                    <th>Player</th>
                    <th>Team</th>
                    <th>Type</th>
                    <th>Evals</th>
                    <th>Skills</th>
                    <th>Grade</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRollup.map((r, i) => (
                    <Fragment key={r.key}>
                    <tr>
                      <td className="mono">{i + 1}</td>
                      <td>
                        <input
                          type="checkbox"
                          className="select-check"
                          checked={selected.has(r.key)}
                          onChange={() => toggleSelect(r)}
                          aria-label={`Select ${playerLabel({ jerseyNumber: r.playerNumber, name: r.playerName })} for showcase`}
                        />
                      </td>
                      <td style={{ fontWeight: 600 }}>
                        <button
                          onClick={() => toggleExpand(r.key)}
                          aria-expanded={expanded.has(r.key)}
                          aria-label={
                            expanded.has(r.key) ? "Hide evaluations" : "Show evaluations"
                          }
                          style={{
                            background: "none",
                            border: "none",
                            cursor: "pointer",
                            padding: "0 6px 0 0",
                            color: "var(--text-secondary)",
                            font: "inherit",
                          }}
                        >
                          {expanded.has(r.key) ? "▾" : "▸"}
                        </button>
                        {playerLabel({ jerseyNumber: r.playerNumber, name: r.playerName }) || "—"}
                      </td>
                      <td style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                        {r.teamName}
                      </td>
                      <td>
                        <TypeBadge type={r.playerType} short />
                      </td>
                      <td
                        className="mono"
                        title={
                          r.coaches.length > r.count
                            ? `${r.coaches.length - r.count} voided`
                            : undefined
                        }
                      >
                        {r.count}
                        {r.coaches.length > r.count ? "*" : ""}
                      </td>
                      <td className="mono">{r.skillCount}</td>
                      <td className="mono">{fmt80(r.avgComposite)}</td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        <button
                          className="btn btn-secondary btn-sm"
                          style={{ marginRight: 6 }}
                          onClick={() => openEdit(r)}
                        >
                          Edit
                        </button>
                        <button
                          className="btn btn-secondary btn-sm"
                          style={{ marginRight: 6 }}
                          onClick={() => openMerge(r)}
                        >
                          Merge
                        </button>
                        <button
                          className="btn btn-danger btn-sm"
                          onClick={() => setDeleteRow(r)}
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                    {expanded.has(r.key) && (
                      <tr>
                        <td colSpan={9} style={{ padding: "6px 14px 12px 40px" }}>
                          <div
                            style={{
                              display: "flex",
                              gap: 12,
                              fontSize: 11,
                              textTransform: "uppercase",
                              letterSpacing: ".04em",
                              color: "var(--text-secondary)",
                              marginBottom: 4,
                            }}
                          >
                            <span style={{ minWidth: 200 }}>Coach</span>
                            <span style={{ flex: 1 }}>School</span>
                            <span style={{ width: 56, textAlign: "right" }}>Grade</span>
                            <span style={{ width: 84 }} />
                          </div>
                          <div style={{ display: "grid", gap: 6 }}>
                            {r.coaches.map((c) => (
                              <div
                                key={c.id}
                                style={{
                                  display: "flex",
                                  gap: 12,
                                  fontSize: 13,
                                  alignItems: "center",
                                  opacity: c.voided ? 0.55 : 1,
                                }}
                              >
                                <span
                                  style={{
                                    minWidth: 200,
                                    fontWeight: 600,
                                    textDecoration: c.voided ? "line-through" : "none",
                                  }}
                                >
                                  {c.coachName || "—"}
                                  {c.voided && (
                                    <span
                                      style={{
                                        marginLeft: 6,
                                        fontWeight: 400,
                                        fontStyle: "italic",
                                        textDecoration: "none",
                                        color: "var(--text-secondary)",
                                      }}
                                    >
                                      voided
                                    </span>
                                  )}
                                </span>
                                <span
                                  style={{
                                    flex: 1,
                                    color: "var(--text-secondary)",
                                    textDecoration: c.voided ? "line-through" : "none",
                                  }}
                                >
                                  {c.coachCollege || "—"}
                                </span>
                                <span
                                  className="mono"
                                  style={{
                                    width: 56,
                                    textAlign: "right",
                                    textDecoration: c.voided ? "line-through" : "none",
                                  }}
                                >
                                  {fmt80(c.composite)}
                                </span>
                                <span style={{ width: 84, textAlign: "right" }}>
                                  {c.voided ? (
                                    <button
                                      className="btn btn-secondary btn-sm"
                                      disabled={busy}
                                      onClick={() => setVoided(c.id, false)}
                                    >
                                      Restore
                                    </button>
                                  ) : (
                                    <button
                                      className="btn btn-danger btn-sm"
                                      disabled={busy}
                                      onClick={() => setVoided(c.id, true)}
                                    >
                                      Void
                                    </button>
                                  )}
                                </span>
                              </div>
                            ))}
                          </div>
                        </td>
                      </tr>
                    )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          </>
        )}
      </div>

      {mergeRow && (
        <div className="modal-overlay" onClick={() => !busy && setMergeRow(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>Merge duplicate player</h2>
            <p style={{ fontSize: 14, color: "var(--text-secondary)", marginTop: 0 }}>
              Merge{" "}
              <strong>
                {playerLabel({ jerseyNumber: mergeRow.playerNumber, name: mergeRow.playerName }) || "this player"}
              </strong>{" "}
              ({mergeRow.teamName}) into the player it duplicates. All of its
              evaluations (both rubrics) move to the player you pick.
            </p>
            {mergeCandidates == null ? (
              <div className="loading">Loading teammates…</div>
            ) : mergeCandidates.length === 0 ? (
              <div className="empty-state">No other players on this team.</div>
            ) : (
              <div>
                {mergeCandidates.map((p) => (
                  <button
                    key={p.id}
                    className="player-row"
                    style={
                      mergeTarget === p.id
                        ? { borderColor: "var(--navy-600)", background: "var(--clay)" }
                        : undefined
                    }
                    onClick={() => setMergeTarget(p.id)}
                    aria-pressed={mergeTarget === p.id}
                  >
                    <span className="pnum">{p.jerseyNumber ? `#${p.jerseyNumber}` : "—"}</span>
                    <span className="pname">{p.name || <em>Name unknown</em>}</span>
                    <TypeBadge type={p.playerType} />
                  </button>
                ))}
              </div>
            )}
            <div className="modal-actions">
              <button
                className="btn btn-secondary"
                disabled={busy}
                onClick={() => setMergeRow(null)}
              >
                Cancel
              </button>
              <button
                className="btn btn-primary"
                disabled={!mergeTarget || busy}
                onClick={doMerge}
              >
                {busy ? "Merging…" : "Merge"}
              </button>
            </div>
          </div>
        </div>
      )}

      {editRow && (
        <div className="modal-overlay" onClick={() => !busy && setEditRow(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>Fix number or name</h2>
            <p style={{ fontSize: 14, color: "var(--text-secondary)", marginTop: 0 }}>
              Updates every evaluation already saved for{" "}
              <strong>
                {playerLabel({ jerseyNumber: editRow.playerNumber, name: editRow.playerName }) ||
                  "this player"}
              </strong>{" "}
              ({editRow.teamName}), from every coach.
            </p>
            <div style={{ display: "flex", gap: 10 }}>
              <div className="form-group" style={{ width: 90 }}>
                <label htmlFor="editNum">Number</label>
                <input
                  id="editNum"
                  value={editNum}
                  onChange={(e) => setEditNum(e.target.value)}
                  placeholder="—"
                  inputMode="numeric"
                />
              </div>
              <div className="form-group" style={{ flex: 1 }}>
                <label htmlFor="editName">Name</label>
                <input
                  id="editName"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder="If known"
                />
              </div>
            </div>
            <div className="form-group">
              <label htmlFor="editTeam">Team</label>
              <select
                id="editTeam"
                value={editTeamId}
                onChange={(e) => setEditTeamId(e.target.value)}
              >
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              {editTeamId !== editRow.teamId && (
                <div className="form-hint">
                  Moves the player and all of their evaluations to this team.
                </div>
              )}
            </div>
            <div className="modal-actions">
              <button
                className="btn btn-secondary"
                disabled={busy}
                onClick={() => setEditRow(null)}
              >
                Cancel
              </button>
              <button className="btn btn-primary" disabled={busy} onClick={doEdit}>
                {busy ? "Saving…" : "Save"}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteRow && (
        <div className="modal-overlay" onClick={() => !busy && setDeleteRow(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>Delete player</h2>
            <p style={{ fontSize: 14, color: "var(--text-secondary)", marginTop: 0 }}>
              Permanently delete{" "}
              <strong>
                {playerLabel({ jerseyNumber: deleteRow.playerNumber, name: deleteRow.playerName }) || "this player"}
              </strong>{" "}
              ({deleteRow.teamName}) and <strong>all</strong> of their evaluations —
              including both pitcher and position rows if they have them. This cannot
              be undone.
            </p>
            <div className="modal-actions">
              <button
                className="btn btn-secondary"
                disabled={busy}
                onClick={() => setDeleteRow(null)}
              >
                Cancel
              </button>
              <button className="btn btn-danger" disabled={busy} onClick={doDelete}>
                {busy ? "Deleting…" : "Delete player"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default function DirectorPage() {
  const [pin, setPin] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // Read after mount (not during render) to avoid SSR hydration mismatch.
    queueMicrotask(() => {
      setPin(sessionStorage.getItem(PIN_KEY));
      setReady(true);
    });
  }, []);

  if (!ready) return <div className="loading">Loading…</div>;

  return (
    <RequireAuth>
      {pin ? <DirectorScreen pin={pin} /> : <PinGate onUnlock={setPin} />}
    </RequireAuth>
  );
}

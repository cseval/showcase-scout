"use client";

import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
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
import type { Evaluation, Player } from "@/lib/types";

const PIN_KEY = "directorPin";

type CoachEval = {
  coachName: string;
  coachCollege: string;
  composite: number;
};

type RollupRow = {
  key: string; // `${playerId}_${playerType}` — a player scored under both rubrics gets two rows
  playerId: string;
  teamId: string;
  teamName: string;
  playerNumber: string | null;
  playerName: string | null;
  playerType: PlayerType;
  count: number;
  skillCount: number; // total skill scores across this row's evaluations
  avgComposite: number;
  coaches: CoachEval[]; // one entry per evaluation, highest grade first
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
      entry.comps.push(e.composite);
      entry.count += 1;
      entry.skillCount += countSkills(e.scores);
      entry.coaches.push({
        coachName: e.coachName,
        coachCollege: e.coachCollege,
        composite: e.composite,
      });
      entry.latest = e;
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
        avgComposite: r.comps.reduce((a, b) => a + b, 0) / r.comps.length,
        coaches: r.coaches.slice().sort((a, b) => b.composite - a.composite),
      }))
      .sort((a, b) => b.avgComposite - a.avgComposite);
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
                    {expanded.has(r.key) ? "Hide evaluations" : `Evaluations (${r.count})`}
                  </button>
                  <button className="btn btn-secondary btn-sm" onClick={() => openMerge(r)}>
                    Merge
                  </button>
                  <button className="btn btn-danger btn-sm" onClick={() => setDeleteRow(r)}>
                    Delete
                  </button>
                </div>
                {expanded.has(r.key) && (
                  <div style={{ marginTop: 8, display: "grid", gap: 6 }}>
                    {r.coaches.map((c, j) => (
                      <div
                        key={j}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          gap: 8,
                          fontSize: 13,
                        }}
                      >
                        <span>
                          <span style={{ fontWeight: 600 }}>{c.coachName || "—"}</span>
                          <span style={{ color: "var(--text-secondary)" }}>
                            {" · "}
                            {c.coachCollege || "—"}
                          </span>
                        </span>
                        <span className="mono">{fmt80(c.composite)}</span>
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
                      <td className="mono">{r.count}</td>
                      <td className="mono">{r.skillCount}</td>
                      <td className="mono">{fmt80(r.avgComposite)}</td>
                      <td style={{ whiteSpace: "nowrap" }}>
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
                            <span>Grade</span>
                          </div>
                          <div style={{ display: "grid", gap: 4 }}>
                            {r.coaches.map((c, j) => (
                              <div
                                key={j}
                                style={{ display: "flex", gap: 12, fontSize: 13 }}
                              >
                                <span style={{ minWidth: 200, fontWeight: 600 }}>
                                  {c.coachName || "—"}
                                </span>
                                <span style={{ flex: 1, color: "var(--text-secondary)" }}>
                                  {c.coachCollege || "—"}
                                </span>
                                <span className="mono">{fmt80(c.composite)}</span>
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

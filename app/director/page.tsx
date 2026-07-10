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
import { useEffect, useMemo, useState } from "react";
import AppBar from "@/components/AppBar";
import { RequireAuth, useAuth } from "@/components/AuthProvider";
import { TypeBadge } from "@/components/Badge";
import StatCard from "@/components/StatCard";
import { auth, db, eventPath } from "@/lib/firebase";
import { fmt, playerLabel } from "@/lib/scoring";
import type { Evaluation, Player } from "@/lib/types";

type RollupRow = {
  playerId: string;
  teamId: string;
  teamName: string;
  playerNumber: string | null;
  playerName: string | null;
  playerType: "position" | "pitcher";
  count: number;
  avgComposite: number;
};

function DirectorScreen() {
  const router = useRouter();
  const { user, isDirector, loading } = useAuth();

  const [evals, setEvals] = useState<Evaluation[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [mergeRow, setMergeRow] = useState<RollupRow | null>(null);
  const [mergeCandidates, setMergeCandidates] = useState<Player[] | null>(null);
  const [mergeTarget, setMergeTarget] = useState<string>("");
  const [merging, setMerging] = useState(false);
  const [error, setError] = useState("");

  // Non-directors are redirected away.
  useEffect(() => {
    if (!loading && user && !isDirector) router.replace("/teams");
  }, [loading, user, isDirector, router]);

  useEffect(() => {
    if (!isDirector) return;
    return onSnapshot(collection(db, eventPath("evaluations")), (snap) => {
      setEvals(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Evaluation));
    });
  }, [isDirector]);

  useEffect(() => {
    if (!isDirector) return;
    return onSnapshot(collection(db, eventPath("selections")), (snap) => {
      setSelected(new Set(snap.docs.map((d) => d.id)));
    });
  }, [isDirector]);

  const rollup = useMemo<RollupRow[]>(() => {
    const map: Record<string, { comps: number[]; latest: Evaluation; count: number }> = {};
    for (const e of evals) {
      const entry = (map[e.playerId] ??= { comps: [], latest: e, count: 0 });
      entry.comps.push(e.composite);
      entry.count += 1;
      entry.latest = e;
    }
    return Object.entries(map)
      .map(([playerId, r]) => ({
        playerId,
        teamId: r.latest.teamId,
        teamName: r.latest.teamName,
        playerNumber: r.latest.playerNumber,
        playerName: r.latest.playerName,
        playerType: r.latest.playerType,
        count: r.count,
        avgComposite: r.comps.reduce((a, b) => a + b, 0) / r.comps.length,
      }))
      .sort((a, b) => b.avgComposite - a.avgComposite);
  }, [evals]);

  const toggleSelect = (playerId: string) => {
    if (!user) return;
    const ref = doc(db, eventPath("selections", playerId));
    if (selected.has(playerId)) {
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
    setMerging(true);
    setError("");
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch("/api/merge", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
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
      setMerging(false);
    }
  };

  const exportCSV = async () => {
    setError("");
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch("/api/export", {
        headers: { Authorization: `Bearer ${token}` },
      });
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

  if (loading || !isDirector) return <div className="loading">Loading…</div>;

  return (
    <>
      <AppBar sub="Event Director" onBack={() => router.push("/teams")} />
      <div className="tcs-shell">
        <div className="page-header">
          <h1>Showcase selection</h1>
          <div className="dashboard-actions">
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
          average composite across all coaches
        </div>

        {error && <div className="status-note status-note-error">{error}</div>}

        <div className="stats-grid">
          <StatCard label="Selected" value={selected.size} />
          <StatCard label="Players evaluated" value={rollup.length} />
        </div>

        {rollup.length === 0 ? (
          <div className="card">
            <div className="empty-state">
              No evaluations yet. Coach scores will roll up here for showcase-game
              selection.
            </div>
          </div>
        ) : (
          <div className="card">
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
                    <th>Comp</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {rollup.map((r, i) => (
                    <tr key={r.playerId}>
                      <td className="mono">{i + 1}</td>
                      <td>
                        <input
                          type="checkbox"
                          className="select-check"
                          checked={selected.has(r.playerId)}
                          onChange={() => toggleSelect(r.playerId)}
                          aria-label={`Select ${playerLabel({ jerseyNumber: r.playerNumber, name: r.playerName })} for showcase`}
                        />
                      </td>
                      <td style={{ fontWeight: 600 }}>
                        {playerLabel({ jerseyNumber: r.playerNumber, name: r.playerName }) || "—"}
                      </td>
                      <td style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                        {r.teamName}
                      </td>
                      <td>
                        <TypeBadge type={r.playerType} short />
                      </td>
                      <td className="mono">{r.count}</td>
                      <td className="mono">{fmt(r.avgComposite)}</td>
                      <td>
                        <button
                          className="btn btn-secondary btn-sm"
                          onClick={() => openMerge(r)}
                        >
                          Merge
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {mergeRow && (
        <div className="modal-overlay" onClick={() => !merging && setMergeRow(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>Merge duplicate player</h2>
            <p style={{ fontSize: 14, color: "var(--text-secondary)", marginTop: 0 }}>
              Merge{" "}
              <strong>
                {playerLabel({ jerseyNumber: mergeRow.playerNumber, name: mergeRow.playerName }) || "this player"}
              </strong>{" "}
              ({mergeRow.teamName}) into the player it duplicates. All of its
              evaluations move to the player you pick.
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
                disabled={merging}
                onClick={() => setMergeRow(null)}
              >
                Cancel
              </button>
              <button
                className="btn btn-primary"
                disabled={!mergeTarget || merging}
                onClick={doMerge}
              >
                {merging ? "Merging…" : "Merge"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default function DirectorPage() {
  return (
    <RequireAuth>
      <DirectorScreen />
    </RequireAuth>
  );
}

"use client";

import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from "firebase/firestore";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import AppBar from "@/components/AppBar";
import { RequireAuth, useAuth } from "@/components/AuthProvider";
import { TypeBadge } from "@/components/Badge";
import PlayerRow from "@/components/PlayerRow";
import { fmt80 } from "@/lib/scoring";
import { db, eventPath } from "@/lib/firebase";
import type { PlayerType } from "@/lib/metrics";
import { trackWrite } from "@/lib/pendingSync";
import { playerCreateSchema } from "@/lib/schemas";
import type { Evaluation, Player, Team } from "@/lib/types";

function RosterScreen() {
  const router = useRouter();
  const params = useParams<{ teamId: string }>();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const teamId = params.teamId;

  const [team, setTeam] = useState<Team | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [myEvals, setMyEvals] = useState<Evaluation[]>([]);
  const [newNum, setNewNum] = useState("");
  const [newName, setNewName] = useState("");
  const [newType, setNewType] = useState<PlayerType>("position");
  const [toast, setToast] = useState("");

  const [editingPlayer, setEditingPlayer] = useState<Player | null>(null);
  const [editNum, setEditNum] = useState("");
  const [editName, setEditName] = useState("");
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState("");

  // Toast after saving an evaluation (passed back via ?saved=).
  useEffect(() => {
    const saved = searchParams.get("saved");
    if (!saved) return;
    queueMicrotask(() => {
      setToast(`Evaluation saved for ${saved}`);
      router.replace(`/teams/${teamId}`, { scroll: false });
      setTimeout(() => setToast(""), 2500);
    });
  }, [searchParams, router, teamId]);

  useEffect(() => {
    return onSnapshot(doc(db, eventPath("teams", teamId)), (snap) => {
      if (snap.exists()) setTeam({ id: snap.id, ...snap.data() } as Team);
    });
  }, [teamId]);

  // Live roster — merged-away players excluded.
  useEffect(() => {
    const q = query(
      collection(db, eventPath("teams", teamId, "players")),
      where("mergedInto", "==", null),
      orderBy("createdAt")
    );
    return onSnapshot(q, (snap) => {
      setPlayers(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Player));
    });
  }, [teamId]);

  // This coach's evaluations for this team (rules only allow reading own evals).
  useEffect(() => {
    if (!user) return;
    const q = query(
      collection(db, eventPath("evaluations")),
      where("coachId", "==", user.uid),
      where("teamId", "==", teamId)
    );
    return onSnapshot(q, (snap) => {
      setMyEvals(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Evaluation));
    });
  }, [user, teamId]);

  const evalCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const e of myEvals) counts[e.playerId] = (counts[e.playerId] ?? 0) + 1;
    return counts;
  }, [myEvals]);

  // Newest first; evals still awaiting server ack (null createdAt) on top.
  const myEvalsSorted = useMemo(
    () =>
      [...myEvals].sort(
        (a, b) => (b.createdAt?.toMillis() ?? Infinity) - (a.createdAt?.toMillis() ?? Infinity)
      ),
    [myEvals]
  );

  const canAdd = newNum.trim() !== "" || newName.trim() !== "";

  const addPlayer = () => {
    if (!canAdd || !user) return;
    const data = {
      jerseyNumber: newNum.trim() || null,
      name: newName.trim() || null,
      playerType: newType,
      createdBy: user.uid,
      mergedInto: null,
    };
    const parsed = playerCreateSchema.safeParse(data);
    if (!parsed.success) return;

    // Fire-and-forget: Firestore queues this offline; do not await server ack.
    const playerRef = doc(collection(db, eventPath("teams", teamId, "players")));
    trackWrite(setDoc(playerRef, { ...parsed.data, createdAt: serverTimestamp() }));

    setNewNum("");
    setNewName("");
    setNewType("position");
    router.push(`/score/${teamId}/${playerRef.id}`);
  };

  const openEdit = (p: Player) => {
    setEditingPlayer(p);
    setEditNum(p.jerseyNumber ?? "");
    setEditName(p.name ?? "");
    setEditError("");
  };

  const closeEdit = () => {
    if (editSaving) return;
    setEditingPlayer(null);
  };

  const saveEdit = async () => {
    if (!editingPlayer) return;
    const jerseyNumber = editNum.trim() || null;
    const name = editName.trim() || null;
    if (!jerseyNumber && !name) {
      setEditError("At least one of number or name is required.");
      return;
    }
    setEditSaving(true);
    setEditError("");
    try {
      const res = await fetch("/api/rename-player", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ teamId, playerId: editingPlayer.id, jerseyNumber, name }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error || "Failed to save changes");
      }
      setEditingPlayer(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "Failed to save changes");
    } finally {
      setEditSaving(false);
    }
  };

  return (
    <>
      <AppBar sub={team?.name} onBack={() => router.push("/teams")} />
      <div className="tcs-shell">
        {toast && (
          <div className="status-note status-note-success" style={{ marginTop: 16 }}>
            {toast}
          </div>
        )}
        <div className="page-header">
          <h1>Add a player</h1>
        </div>
        <div className="card">
          <div style={{ display: "flex", gap: 10 }}>
            <div className="form-group" style={{ width: 90 }}>
              <label htmlFor="pnum">Number</label>
              <input
                id="pnum"
                value={newNum}
                onChange={(e) => setNewNum(e.target.value)}
                placeholder="—"
                inputMode="numeric"
              />
            </div>
            <div className="form-group" style={{ flex: 1 }}>
              <label htmlFor="pname">Name</label>
              <input
                id="pname"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="If known"
              />
            </div>
          </div>
          <div className="form-hint" style={{ marginTop: -6, marginBottom: 12 }}>
            Enter a jersey number or a name — at least one is required.
          </div>
          <div className="form-group">
            <label>Player type</label>
            <div className="type-toggle">
              <button
                className={newType === "position" ? "active" : ""}
                onClick={() => setNewType("position")}
              >
                Position player
              </button>
              <button
                className={newType === "pitcher" ? "active" : ""}
                onClick={() => setNewType("pitcher")}
              >
                Pitcher
              </button>
            </div>
          </div>
          <button className="btn btn-primary btn-block" disabled={!canAdd} onClick={addPlayer}>
            Add player &amp; start scoring
          </button>
        </div>

        {players.length > 0 && (
          <div className="card">
            <h2>Players entered</h2>
            {players.map((p) => (
              <PlayerRow
                key={p.id}
                player={p}
                evalCount={evalCounts[p.id] ?? 0}
                onClick={() => router.push(`/score/${teamId}/${p.id}`)}
                onEdit={() => openEdit(p)}
              />
            ))}
          </div>
        )}

        {myEvalsSorted.length > 0 && (
          <div className="card">
            <h2>Your evaluations</h2>
            <div className="form-hint" style={{ marginTop: -8, marginBottom: 10 }}>
              Tap one to edit it — scores, notes, or the player&apos;s number/name.
            </div>
            {myEvalsSorted.map((e) => (
              <button
                key={e.id}
                className="player-row"
                onClick={() => router.push(`/score/${teamId}/${e.playerId}?edit=${e.id}`)}
              >
                <span className="pnum">{e.playerNumber ? `#${e.playerNumber}` : "—"}</span>
                <span className="pname">{e.playerName || <em>Name unknown</em>}</span>
                <TypeBadge type={e.playerType} />
                <span className="badge badge-success">{fmt80(e.composite)}</span>
              </button>
            ))}
          </div>
        )}

        {editingPlayer && (
          <div className="modal-overlay" onClick={closeEdit}>
            <div className="modal" onClick={(e) => e.stopPropagation()}>
              <h2>Fix number or name</h2>
              <div className="form-hint" style={{ marginTop: -4 }}>
                Updates every evaluation already saved for this player, from every coach.
              </div>
              <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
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
              {editError && <div className="status-note status-note-error">{editError}</div>}
              <div className="modal-actions">
                <button className="btn btn-secondary" onClick={closeEdit} disabled={editSaving}>
                  Cancel
                </button>
                <button className="btn btn-primary" onClick={saveEdit} disabled={editSaving}>
                  {editSaving ? "Saving…" : "Save"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}

export default function RosterPage() {
  return (
    <RequireAuth>
      <Suspense fallback={<div className="loading">Loading…</div>}>
        <RosterScreen />
      </Suspense>
    </RequireAuth>
  );
}

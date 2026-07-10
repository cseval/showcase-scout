"use client";

import { collection, onSnapshot, orderBy, query } from "firebase/firestore";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import AppBar from "@/components/AppBar";
import { RequireAuth, useAuth } from "@/components/AuthProvider";
import TeamRow from "@/components/TeamRow";
import { db, eventPath } from "@/lib/firebase";
import type { Team } from "@/lib/types";

function TeamsScreen() {
  const router = useRouter();
  const { isDirector } = useAuth();
  const [teams, setTeams] = useState<Team[] | null>(null);
  const [search, setSearch] = useState("");

  useEffect(() => {
    const q = query(collection(db, eventPath("teams")), orderBy("name"));
    return onSnapshot(q, (snap) => {
      setTeams(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Team));
    });
  }, []);

  const filtered = (teams ?? []).filter((t) =>
    t.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <>
      <AppBar
        right={
          isDirector ? (
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => router.push("/director")}
            >
              Director
            </button>
          ) : undefined
        }
      />
      <div className="tcs-shell">
        <div className="page-header">
          <h1>Select a team</h1>
        </div>
        <div className="page-sub">
          Tap the team you&apos;re watching, then add players as you evaluate them.
        </div>
        <div className="filters">
          <input
            placeholder="Search teams…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        {teams == null ? (
          <div className="loading">Loading teams…</div>
        ) : (
          <>
            {filtered.map((t) => (
              <TeamRow
                key={t.id}
                team={t}
                onClick={() => router.push(`/teams/${t.id}`)}
              />
            ))}
            {filtered.length === 0 && (
              <div className="empty-state">No teams match &quot;{search}&quot;.</div>
            )}
          </>
        )}
      </div>
    </>
  );
}

export default function TeamsPage() {
  return (
    <RequireAuth>
      <TeamsScreen />
    </RequireAuth>
  );
}

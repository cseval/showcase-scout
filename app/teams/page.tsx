"use client";

import { collection, onSnapshot, orderBy, query } from "firebase/firestore";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import AppBar from "@/components/AppBar";
import { RequireAuth } from "@/components/AuthProvider";
import TeamRow from "@/components/TeamRow";
import { db, eventPath } from "@/lib/firebase";
import type { Team } from "@/lib/types";

function WelcomeCard({ onDismiss }: { onDismiss: () => void }) {
  return (
    <div className="welcome-card">
      <h2>How it works</h2>
      <div className="w-step">
        <span className="w-num">1</span>
        <span>Tap the team you&apos;re watching</span>
      </div>
      <div className="w-step">
        <span className="w-num">2</span>
        <span>Add a player — a jersey number is enough</span>
      </div>
      <div className="w-step">
        <span className="w-num">3</span>
        <span>Tap 1–5 scores and save. That&apos;s it</span>
      </div>
      <button className="btn btn-primary btn-sm" onClick={onDismiss}>
        Got it
      </button>
    </div>
  );
}

function TeamsScreen() {
  const router = useRouter();
  const [teams, setTeams] = useState<Team[] | null>(null);
  const [search, setSearch] = useState("");
  const [showWelcome, setShowWelcome] = useState(false);

  // First-launch welcome card; dismissed once per device.
  useEffect(() => {
    queueMicrotask(() => {
      if (!localStorage.getItem("welcomeDismissed")) setShowWelcome(true);
    });
  }, []);

  const dismissWelcome = () => {
    localStorage.setItem("welcomeDismissed", "1");
    setShowWelcome(false);
  };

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
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => router.push("/director")}
          >
            Director
          </button>
        }
      />
      <div className="tcs-shell">
        {showWelcome && <WelcomeCard onDismiss={dismissWelcome} />}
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

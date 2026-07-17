"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

export default function Home() {
  const router = useRouter();

  useEffect(() => {
    // First open on this device: intro video. After that, straight to teams.
    const seen = localStorage.getItem("welcomeVideoSeen");
    router.replace(seen ? "/teams" : "/welcome");
  }, [router]);

  return <div className="loading">Loading…</div>;
}

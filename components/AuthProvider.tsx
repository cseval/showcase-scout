"use client";

import { onAuthStateChanged, signInAnonymously, type User } from "firebase/auth";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { auth } from "@/lib/firebase";

// No login required: every device is signed in anonymously behind the scenes,
// which gives each coach a stable uid for eval counts and keeps Firestore
// rules scoped to app traffic.

type AuthState = {
  user: User | null;
  loading: boolean;
};

const AuthContext = createContext<AuthState>({ user: null, loading: true });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    return onAuthStateChanged(auth, (u) => {
      if (u) {
        setUser(u);
        setLoading(false);
      } else {
        signInAnonymously(auth).catch((e) => {
          console.error("Anonymous sign-in failed", e);
          setLoading(false);
        });
      }
    });
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading }}>{children}</AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);

/** Renders children once the anonymous session is ready. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="loading">Loading…</div>;
  if (!user)
    return (
      <div className="empty-state">Could not connect. Check your signal and reload.</div>
    );
  return <>{children}</>;
}

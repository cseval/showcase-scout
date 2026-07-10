"use client";

import {
  isSignInWithEmailLink,
  sendSignInLinkToEmail,
  signInWithEmailLink,
} from "firebase/auth";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import AppBar from "@/components/AppBar";
import { useAuth } from "@/components/AuthProvider";
import { auth } from "@/lib/firebase";

const EMAIL_KEY = "emailForSignIn"; // the one permitted localStorage use (Firebase magic-link flow)

export default function SignInPage() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [completing, setCompleting] = useState(
    () => typeof window !== "undefined" && isSignInWithEmailLink(auth, window.location.href)
  );

  // Complete the magic-link round trip when the user returns from their email.
  useEffect(() => {
    if (!completing) return;
    (async () => {
      let storedEmail = window.localStorage.getItem(EMAIL_KEY);
      if (!storedEmail) {
        storedEmail = window.prompt("Confirm the email you used to sign in:");
      }
      if (!storedEmail) {
        setCompleting(false);
        return;
      }
      try {
        await signInWithEmailLink(auth, storedEmail, window.location.href);
        window.localStorage.removeItem(EMAIL_KEY);
        router.replace("/teams");
      } catch (e) {
        setCompleting(false);
        setError(e instanceof Error ? e.message : "Sign-in failed. Request a new link.");
      }
    })();
  }, [completing, router]);

  // Already signed in — go straight to teams.
  useEffect(() => {
    if (!loading && user) router.replace("/teams");
  }, [user, loading, router]);

  const sendLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await sendSignInLinkToEmail(auth, email.trim(), {
        url: `${window.location.origin}/signin`,
        handleCodeInApp: true,
      });
      window.localStorage.setItem(EMAIL_KEY, email.trim());
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send link.");
    }
  };

  return (
    <>
      <AppBar />
      <div className="tcs-shell">
        <div className="page-header">
          <h1>Coach sign-in</h1>
        </div>
        <div className="page-sub">
          No passwords — we&apos;ll email you a one-tap sign-in link.
        </div>
        <div className="card">
          {completing ? (
            <div className="loading">Signing you in…</div>
          ) : (
            <>
              {sent && (
                <div className="status-note status-note-success">
                  Check your email for a sign-in link.
                </div>
              )}
              {error && <div className="status-note status-note-error">{error}</div>}
              <form onSubmit={sendLink}>
                <div className="form-group">
                  <label htmlFor="email">Email</label>
                  <input
                    id="email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="coach@school.edu"
                    autoComplete="email"
                  />
                </div>
                <button
                  type="submit"
                  className="btn btn-primary btn-block"
                  disabled={email.trim() === ""}
                >
                  Send sign-in link
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </>
  );
}

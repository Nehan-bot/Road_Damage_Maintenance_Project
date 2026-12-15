"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, ShieldCheck } from "lucide-react";

import { signInWithGoogle } from "@/lib/firebase";

type FirebaseLoginFormProps = {
  role: "user" | "admin";
};

export default function FirebaseLoginForm({ role }: FirebaseLoginFormProps) {
  const router = useRouter();
  const [staySignedIn, setStaySignedIn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const isAdmin = role === "admin";

  async function handleSignIn() {
    setBusy(true);
    setError("");
    try {
      await signInWithGoogle(role, staySignedIn);
      router.replace("/dashboard");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Google sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-border bg-muted/50 p-4 text-sm text-muted-foreground">
        <div className="flex items-center gap-2 font-semibold text-foreground">
          <ShieldCheck className="size-4" />
          {isAdmin ? "Administrator access" : "RoadSight user access"}
        </div>
        <p className="mt-2 leading-6">
          {isAdmin
            ? "Your Google account must be approved as an administrator. Selecting this page does not grant admin permissions."
            : "Sign in to inspect roads, analyze complaints, and view authorized workspace data."}
        </p>
      </div>

      <label className="flex cursor-pointer items-start gap-3 text-sm text-muted-foreground">
        <input
          type="checkbox"
          checked={staySignedIn}
          onChange={(event) => setStaySignedIn(event.target.checked)}
          className="mt-0.5 size-4 accent-slate-700"
        />
        <span>
          <span className="block font-semibold text-foreground">Stay signed in</span>
          <span className="mt-1 block text-xs leading-5">
            {staySignedIn
              ? "Keep this device signed in for up to 14 days."
              : "End this session when you close your browser; the session expires after 8 hours."}
          </span>
        </span>
      </label>

      {error && (
        <p role="alert" className="rounded-lg border border-rose-500/25 bg-rose-500/10 p-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={() => void handleSignIn()}
        disabled={busy}
        className="flex w-full items-center justify-center gap-3 rounded-xl bg-foreground px-4 py-3 text-sm font-semibold text-background transition hover:opacity-90 disabled:cursor-wait disabled:opacity-60"
      >
        {busy ? <LoaderCircle className="size-4 animate-spin" /> : <GoogleMark />}
        {busy ? "Connecting to Google…" : "Continue with Google"}
      </button>
      <p className="text-center text-xs leading-5 text-muted-foreground">
        Your account and permissions are checked by the RoadSight server after Google sign-in.
      </p>
    </div>
  );
}

function GoogleMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 48" className="size-5">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.76 7.18l7.73 6C44.42 37.77 46.98 31.64 46.98 24.55Z" />
      <path fill="#FBBC05" d="M10.53 28.59a14.4 14.4 0 0 1 0-9.18l-7.98-6.2a23.94 23.94 0 0 0 0 21.58l7.98-6.2Z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.91-5.8l-7.73-6c-2.14 1.44-4.88 2.3-8.18 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.2C6.51 42.62 14.62 48 24 48Z" />
    </svg>
  );
}

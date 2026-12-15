"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  LoaderCircle,
  Mail,
  Phone,
  ShieldCheck,
} from "lucide-react";
import {
  RecaptchaVerifier,
  type ConfirmationResult,
} from "firebase/auth";

import {
  confirmPhoneCode,
  getFirebaseAuth,
  registerWithEmail,
  requestPhoneCode,
  resetEmailPassword,
  signInWithEmail,
  signInWithGoogle,
} from "@/lib/firebase";

type FirebaseLoginFormProps = {
  role: "user" | "admin";
};

type Method = "email" | "google" | "phone";

const inputClassName =
  "mt-1.5 w-full rounded-xl border border-input bg-background px-3.5 py-3 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus:border-ring focus:ring-2 focus:ring-ring/20";

export default function FirebaseLoginForm({ role }: FirebaseLoginFormProps) {
  const router = useRouter();
  const verifierRef = useRef<RecaptchaVerifier | null>(null);
  const [method, setMethod] = useState<Method>("email");
  const [staySignedIn, setStaySignedIn] = useState(false);
  const [isRegistering, setIsRegistering] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [smsCode, setSmsCode] = useState("");
  const [confirmation, setConfirmation] =
    useState<ConfirmationResult | null>(null);
  const isAdmin = role === "admin";

  useEffect(
    () => () => {
      verifierRef.current?.clear();
    },
    []
  );

  function showError(cause: unknown, fallback: string) {
    if (cause && typeof cause === "object" && "code" in cause) {
      const code = String((cause as { code?: unknown }).code || "");
      const messages: Record<string, string> = {
        "auth/operation-not-allowed": "This sign-in method is disabled in Firebase Console. Enable Email/Password, Google, or Phone under Authentication → Sign-in method.",
        "auth/admin-restricted-operation": "Firebase is not allowing this sign-in method. Check the provider settings in Firebase Console.",
        "auth/unauthorized-domain": "This website domain is not authorized. Add the current hostname under Firebase Authentication → Settings → Authorized domains.",
        "auth/invalid-api-key": "The Firebase web API key is invalid. Recheck the web app settings in frontend/.env.local, then restart Next.js.",
        "auth/network-request-failed": "Firebase could not be reached. Check your network connection and Firebase availability.",
        "auth/invalid-credential": "The email or password is incorrect, or the account uses a different sign-in method.",
        "auth/popup-blocked": "The browser blocked the Google sign-in popup. Allow popups for this site and try again.",
        "auth/popup-closed-by-user": "The Google sign-in window was closed before authentication finished.",
        "auth/too-many-requests": "Firebase temporarily limited sign-in attempts. Wait a little, then try again.",
      };
      if (messages[code]) {
        setError(messages[code]);
        return;
      }
    }
    setError(cause instanceof Error ? cause.message : fallback);
  }

  function enterDashboard() {
    if (window.parent !== window) {
      window.parent.postMessage(
        { type: "roadsight-authenticated" },
        window.location.origin
      );
      return;
    }
    router.replace("/dashboard");
    router.refresh();
  }

  async function handleGoogleSignIn() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await signInWithGoogle(role, staySignedIn);
      enterDashboard();
    } catch (cause) {
      showError(cause, "Google sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleEmailSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (isRegistering) {
        await registerWithEmail(email.trim(), password);
        setIsRegistering(false);
        setPassword("");
        setNotice("Account created. Check your inbox and verify your email before signing in.");
      } else {
        await signInWithEmail(email.trim(), password, role, staySignedIn);
        enterDashboard();
      }
    } catch (cause) {
      showError(cause, "Email sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handlePasswordReset() {
    if (!email.trim()) {
      setError("Enter your email address first, then choose Forgot password.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await resetEmailPassword(email.trim());
      setNotice("If an account exists for that email, Firebase will send a password reset link.");
    } catch (cause) {
      showError(cause, "Could not send a password reset email.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRequestCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (!/^\+[1-9]\d{7,14}$/.test(phone.trim())) {
        throw new Error("Enter the phone number in international format, such as +14155550123.");
      }
      verifierRef.current?.clear();
      const verifier = new RecaptchaVerifier(getFirebaseAuth(), "roadsight-recaptcha", {
        size: "normal",
      });
      verifierRef.current = verifier;
      const result = await requestPhoneCode(phone.trim(), verifier);
      setConfirmation(result);
      setNotice("Verification code sent. Check your phone and enter the code below.");
    } catch (cause) {
      verifierRef.current?.clear();
      verifierRef.current = null;
      showError(cause, "Could not send a verification code.");
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!confirmation) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await confirmPhoneCode(confirmation, smsCode.trim(), role, staySignedIn);
      enterDashboard();
    } catch (cause) {
      showError(cause, "Phone verification failed. Check the code and try again.");
    } finally {
      setBusy(false);
    }
  }

  function selectMethod(nextMethod: Method) {
    setMethod(nextMethod);
    setError("");
    setNotice("");
    setConfirmation(null);
    setSmsCode("");
    verifierRef.current?.clear();
    verifierRef.current = null;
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
            ? "Administrator access is granted only to accounts approved by the server. Choosing this page does not grant admin permissions."
            : "Sign in to inspect roads, analyze complaints, and view authorized workspace data."}
        </p>
      </div>

      <div className="grid grid-cols-3 rounded-xl border border-border bg-muted/40 p-1" role="tablist" aria-label="Sign-in method">
        <MethodButton active={method === "email"} label="Email" onClick={() => selectMethod("email")} icon={<Mail className="size-4" />} />
        <MethodButton active={method === "google"} label="Google" onClick={() => selectMethod("google")} icon={<GoogleMark />} />
        <MethodButton active={method === "phone"} label="Phone" onClick={() => selectMethod("phone")} icon={<Phone className="size-4" />} />
      </div>

      {method === "email" && (
        <form className="space-y-4" onSubmit={(event) => void handleEmailSubmit(event)}>
          <label className="block text-sm font-medium text-foreground">
            Email address
            <input className={inputClassName} type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" />
          </label>
          <label className="block text-sm font-medium text-foreground">
            Password
            <input className={inputClassName} type="password" autoComplete={isRegistering ? "new-password" : "current-password"} minLength={6} required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 6 characters" />
          </label>
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <button type="button" className="font-medium text-primary hover:underline disabled:opacity-50" disabled={busy || isRegistering} onClick={() => void handlePasswordReset()}>Forgot password?</button>
            <button type="button" className="font-medium text-primary hover:underline" onClick={() => { setIsRegistering((value) => !value); setError(""); setNotice(""); }}>
              {isRegistering ? "I already have an account" : "Create an account"}
            </button>
          </div>
          <button type="submit" disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-xl bg-foreground px-4 py-3 text-sm font-semibold text-background transition hover:opacity-90 disabled:cursor-wait disabled:opacity-60">
            {busy && <LoaderCircle className="size-4 animate-spin" />}
            {isRegistering ? "Create account" : "Sign in with email"}
          </button>
          {isRegistering && <p className="text-xs leading-5 text-muted-foreground">We’ll email a verification link before the new account can sign in.</p>}
        </form>
      )}

      {method === "google" && (
        <button type="button" onClick={() => void handleGoogleSignIn()} disabled={busy} className="flex w-full items-center justify-center gap-3 rounded-xl bg-foreground px-4 py-3 text-sm font-semibold text-background transition hover:opacity-90 disabled:cursor-wait disabled:opacity-60">
          {busy ? <LoaderCircle className="size-4 animate-spin" /> : <GoogleMark />}
          {busy ? "Connecting to Google…" : "Continue with Google"}
        </button>
      )}

      {method === "phone" && (
        <form className="space-y-4" onSubmit={(event) => void (confirmation ? handleConfirmCode(event) : handleRequestCode(event))}>
          <label className="block text-sm font-medium text-foreground">
            Phone number
            <input className={inputClassName} type="tel" autoComplete="tel" required value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="+14155550123" disabled={Boolean(confirmation)} />
          </label>
          {!confirmation ? (
            <>
              <div id="roadsight-recaptcha" className="min-h-0" />
              <button type="submit" disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-xl bg-foreground px-4 py-3 text-sm font-semibold text-background transition hover:opacity-90 disabled:cursor-wait disabled:opacity-60">
                {busy && <LoaderCircle className="size-4 animate-spin" />}
                Send verification code
              </button>
              <p className="text-xs leading-5 text-muted-foreground">Use international format. SMS delivery and standard carrier rates may apply.</p>
            </>
          ) : (
            <>
              <label className="block text-sm font-medium text-foreground">
                Verification code
                <input className={inputClassName} type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={smsCode} onChange={(event) => setSmsCode(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6-digit code" />
              </label>
              <button type="submit" disabled={busy || smsCode.length !== 6} className="flex w-full items-center justify-center gap-2 rounded-xl bg-foreground px-4 py-3 text-sm font-semibold text-background transition hover:opacity-90 disabled:cursor-wait disabled:opacity-60">
                {busy && <LoaderCircle className="size-4 animate-spin" />}
                Verify and sign in
              </button>
              <button type="button" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline" onClick={() => selectMethod("phone")}><ArrowLeft className="size-3.5" /> Use a different number</button>
            </>
          )}
        </form>
      )}

      <label className="flex cursor-pointer items-start gap-3 text-sm text-muted-foreground">
        <input type="checkbox" checked={staySignedIn} onChange={(event) => setStaySignedIn(event.target.checked)} className="mt-0.5 size-4 accent-slate-700" />
        <span>
          <span className="block font-semibold text-foreground">Stay signed in</span>
          <span className="mt-1 block text-xs leading-5">{staySignedIn ? "Keep this device signed in for up to 14 days." : "End this session when you close your browser; the session expires after 8 hours."}</span>
        </span>
      </label>

      {error && <p role="alert" className="rounded-lg border border-rose-500/25 bg-rose-500/10 p-3 text-sm text-rose-700 dark:text-rose-300">{error}</p>}
      {notice && <p role="status" className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 p-3 text-sm text-emerald-800 dark:text-emerald-300">{notice}</p>}
      <p className="text-center text-xs leading-5 text-muted-foreground">The RoadSight server verifies your account and permissions after authentication.</p>
    </div>
  );
}

function MethodButton({ active, label, icon, onClick }: { active: boolean; label: string; icon: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" role="tab" aria-selected={active} onClick={onClick} className={`flex min-h-10 items-center justify-center gap-2 rounded-lg px-2 text-sm font-semibold transition ${active ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
      {icon}{label}
    </button>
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

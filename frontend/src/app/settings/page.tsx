
"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  Check, Monitor, Moon, Palette, RefreshCw, Server,
  Settings as SettingsIcon, ShieldCheck, Sun, Info,
} from "lucide-react";

import AppShell from "@/components/app-shell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

type Theme = "light" | "dark" | "system";

const THEME_KEY = "roadsight-theme";
const REFRESH_KEY = "roadsight-dashboard-refresh";
const MOTION_KEY = "roadsight-reduced-motion";

function subscribeTheme(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener("roadsight-theme-change", onStoreChange);

  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener("roadsight-theme-change", onStoreChange);
  };
}

function getThemeSnapshot(): Theme {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "light" || saved === "dark" || saved === "system") {
      return saved;
    }
  } catch {
    // Fall back to system if storage is unavailable.
  }

  return "system";
}

function getServerThemeSnapshot(): Theme {
  return "system";
}

function applyThemeToDom(selected: Theme) {
  const dark =
    selected === "dark" ||
    (selected === "system" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);

  document.documentElement.classList.toggle("dark", dark);
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
}

function subscribePreferences(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener("roadsight-refresh-change", onStoreChange);
  window.addEventListener("roadsight-motion-change", onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener("roadsight-refresh-change", onStoreChange);
    window.removeEventListener("roadsight-motion-change", onStoreChange);
  };
}

function getRefreshSnapshot() {
  const value = localStorage.getItem(REFRESH_KEY) || "0";
  return ["0", "30", "60", "300"].includes(value) ? value : "0";
}

function getMotionSnapshot() {
  return localStorage.getItem(MOTION_KEY) === "true";
}

export default function SettingsPage() {
  const theme = useSyncExternalStore(
    subscribeTheme,
    getThemeSnapshot,
    getServerThemeSnapshot
  );
  const [apiStatus, setApiStatus] = useState<"checking" | "online" | "offline">("checking");
  const refreshSeconds = useSyncExternalStore(subscribePreferences, getRefreshSnapshot, () => "0");
  const reducedMotion = useSyncExternalStore(subscribePreferences, getMotionSnapshot, () => false);

  const apiUrl = "/api/backend";

  useEffect(() => {
    applyThemeToDom(theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.classList.toggle("reduced-motion", reducedMotion);
  }, [reducedMotion]);

  const checkApi = useCallback(async () => {
    setApiStatus("checking");
    try {
      const response = await fetch(`${apiUrl}/ready`, { cache: "no-store" });
      setApiStatus(response.ok ? "online" : "offline");
    } catch {
      setApiStatus("offline");
    }
  }, [apiUrl]);

  useEffect(() => {
    let cancelled = false;
    fetch(`${apiUrl}/ready`, { cache: "no-store" })
      .then((response) => { if (!cancelled) setApiStatus(response.ok ? "online" : "offline"); })
      .catch(() => { if (!cancelled) setApiStatus("offline"); });
    return () => { cancelled = true; };
  }, [apiUrl]);

  function chooseTheme(selected: Theme) {
    applyThemeToDom(selected);

    try {
      localStorage.setItem(THEME_KEY, selected);
    } catch {
      // Ignore storage errors.
    }

    window.dispatchEvent(
      new CustomEvent("roadsight-theme-change", {
        detail: { theme: selected },
      })
    );
  }

  function chooseRefreshInterval(value: string) {
    localStorage.setItem(REFRESH_KEY, value);
    window.dispatchEvent(new Event("roadsight-refresh-change"));
  }

  function chooseReducedMotion(enabled: boolean) {
    localStorage.setItem(MOTION_KEY, String(enabled));
    window.dispatchEvent(new Event("roadsight-motion-change"));
  }

  const themes = [
    { id: "light" as const, label: "Light", description: "Bright surfaces and crisp contrast", icon: Sun },
    { id: "dark" as const, label: "Dark", description: "Deep surfaces and reduced brightness", icon: Moon },
    { id: "system" as const, label: "System", description: "Follow your device appearance", icon: Monitor },
  ];

  return (
    <AppShell>
      <div className="mx-auto max-w-5xl space-y-8 p-5 sm:p-8">
        <section>
          <div className="mb-2 flex items-center gap-2 text-primary">
            <SettingsIcon className="size-5" />
            <span className="text-xs font-bold uppercase tracking-[0.18em]">Preferences</span>
          </div>
          <h2 className="text-3xl font-bold tracking-tight">Make RoadSight yours.</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Manage the appearance and connection preferences for your workspace.
          </p>
        </section>

        <div className="grid gap-6 md:grid-cols-[210px_1fr]">
          <aside className="space-y-1">
            <a href="#general" className="flex items-center gap-3 rounded-xl bg-primary/10 px-3 py-3 text-sm font-semibold text-primary"><SettingsIcon className="size-4" /> General</a>
            <a href="#appearance" className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm text-muted-foreground hover:bg-muted"><Palette className="size-4" /> Appearance</a>
            <a href="#connection" className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm text-muted-foreground hover:bg-muted"><Server className="size-4" /> Connection</a>
            <a href="#behavior" className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm text-muted-foreground hover:bg-muted"><RefreshCw className="size-4" /> Behavior</a>
            <a href="#about" className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm text-muted-foreground hover:bg-muted"><Info className="size-4" /> About</a>
          </aside>

          <div className="space-y-6">
            <Card id="general" className="dashboard-card scroll-mt-24">
              <CardHeader>
                <CardTitle>General</CardTitle>
                <CardDescription>Workspace information and application preferences.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between gap-4 rounded-xl bg-muted/60 p-4">
                  <div>
                    <p className="text-sm font-semibold">Workspace name</p>
                    <p className="mt-1 text-xs text-muted-foreground">Your road intelligence workspace</p>
                  </div>
                  <Badge variant="outline">RoadSight AI</Badge>
                </div>
                <div className="flex items-center justify-between gap-4 rounded-xl bg-muted/60 p-4">
                  <div>
                    <p className="text-sm font-semibold">Dashboard</p>
                    <p className="mt-1 text-xs text-muted-foreground">Overview and monitoring workspace</p>
                  </div>
                  <Link href="/dashboard" className="text-sm font-semibold text-primary hover:underline">Open</Link>
                </div>
              </CardContent>
            </Card>

            <Card id="appearance" className="dashboard-card scroll-mt-24">
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><Palette className="size-5 text-primary" /> Appearance</CardTitle>
                <CardDescription>Choose how RoadSight AI looks across the dashboard.</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid gap-3 sm:grid-cols-3">
                  {themes.map((item) => {
                    const Icon = item.icon;
                    const selected = theme === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => chooseTheme(item.id)}
                        className={`rounded-2xl border p-4 text-left transition ${
                          selected
                            ? "border-primary bg-primary/5 ring-2 ring-primary/15"
                            : "border-border bg-card hover:bg-muted/60"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <Icon className="size-5 text-primary" />
                          {selected && <Check className="size-4 text-primary" />}
                        </div>
                        <p className="mt-4 text-sm font-bold">{item.label}</p>
                        <p className="mt-1 text-xs leading-5 text-muted-foreground">{item.description}</p>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-4 text-xs text-muted-foreground">
                  Your appearance preference is saved in this browser and shared with the dashboard.
                </p>
              </CardContent>
            </Card>

            <Card id="behavior" className="dashboard-card scroll-mt-24">
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><RefreshCw className="size-5 text-primary" /> Workspace behavior</CardTitle>
                <CardDescription>Control dashboard refresh traffic and motion effects on this device.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <label className="flex flex-col justify-between gap-3 rounded-xl bg-muted/60 p-4 sm:flex-row sm:items-center">
                  <span><span className="block text-sm font-semibold">Dashboard auto-refresh</span><span className="mt-1 block text-xs text-muted-foreground">Refreshes dashboard and model monitoring data while the page is open.</span></span>
                  <select value={refreshSeconds} onChange={(event) => chooseRefreshInterval(event.target.value)} className="rounded-lg border border-border bg-background px-3 py-2 text-sm">
                    <option value="0">Off</option><option value="30">Every 30 seconds</option><option value="60">Every minute</option><option value="300">Every 5 minutes</option>
                  </select>
                </label>
                <label className="flex items-center justify-between gap-4 rounded-xl bg-muted/60 p-4">
                  <span><span className="block text-sm font-semibold">Reduce animation</span><span className="mt-1 block text-xs text-muted-foreground">Reduce transitions and movement across the app.</span></span>
                  <input type="checkbox" checked={reducedMotion} onChange={(event) => chooseReducedMotion(event.target.checked)} className="size-4 accent-slate-600" />
                </label>
              </CardContent>
            </Card>

            <Card id="connection" className="dashboard-card scroll-mt-24">
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><Server className="size-5 text-primary" /> Connection</CardTitle>
                <CardDescription>Backend API connectivity information.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-col justify-between gap-3 rounded-xl bg-muted/60 p-4 sm:flex-row sm:items-center">
                  <div>
                    <p className="text-sm font-semibold">FastAPI backend</p>
                    <p className="mt-1 break-all text-xs text-muted-foreground">Same-origin secure API proxy</p>
                  </div>
                  <Badge variant="outline" className={
                    apiStatus === "online"
                      ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-700"
                      : apiStatus === "offline"
                        ? "border-rose-500/20 bg-rose-500/10 text-rose-600"
                        : ""
                  }>
                    {apiStatus === "checking" ? "Checking…" : apiStatus === "online" ? "Connected" : "Unavailable"}
                  </Badge>
                </div>
                <button type="button" onClick={() => void checkApi()} disabled={apiStatus === "checking"} className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-semibold transition hover:bg-muted disabled:opacity-60"><RefreshCw className={`size-4 ${apiStatus === "checking" ? "animate-spin" : ""}`} /> Retry connection check</button>
                <p className="text-xs leading-5 text-muted-foreground">
                  Backend address is configured server-side with BACKEND_INTERNAL_URL and is never exposed to the browser.
                </p>
              </CardContent>
            </Card>

            <Card id="about" className="dashboard-card scroll-mt-24">
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><Info className="size-5 text-primary" /> About RoadSight AI</CardTitle>
                <CardDescription>Application and model information.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex items-center gap-3 rounded-xl bg-muted/60 p-4">
                  <div className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground"><ShieldCheck className="size-5" /></div>
                  <div>
                    <p className="text-sm font-bold">RoadSight AI</p>
                    <p className="text-xs text-muted-foreground">Road damage detection and maintenance prioritization</p>
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-border p-4"><p className="text-xs text-muted-foreground">Detection model</p><p className="mt-1 text-sm font-semibold">YOLO26s</p></div>
                  <div className="rounded-xl border border-border p-4"><p className="text-xs text-muted-foreground">Priority estimator</p><p className="mt-1 text-sm font-semibold">Random Forest</p></div>
                  <div className="rounded-xl border border-border p-4"><p className="text-xs text-muted-foreground">Monitoring</p><p className="mt-1 text-sm font-semibold">MLflow</p></div>
                  <div className="rounded-xl border border-border p-4"><p className="text-xs text-muted-foreground">Backend</p><p className="mt-1 text-sm font-semibold">FastAPI</p></div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </AppShell>
  );
}

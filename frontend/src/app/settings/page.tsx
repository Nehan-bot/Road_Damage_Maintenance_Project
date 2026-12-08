
"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowLeft, Check, Monitor, Moon, Palette, Server,
  Settings as SettingsIcon, ShieldCheck, Sun, Info,
} from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

type Theme = "light" | "dark" | "system";

const THEME_KEY = "roadsight-theme";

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

export default function SettingsPage() {
  const theme = useSyncExternalStore(
    subscribeTheme,
    getThemeSnapshot,
    getServerThemeSnapshot
  );
  const [apiStatus, setApiStatus] = useState<"checking" | "online" | "offline">("checking");

  const apiUrl = (
    process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000"
  ).replace(/\/+$/, "");

  useEffect(() => {
    applyThemeToDom(theme);
  }, [theme]);

  useEffect(() => {
    let cancelled = false;

    fetch(`${apiUrl}/health`, { cache: "no-store" })
      .then((response) => {
        if (!cancelled) {
          setApiStatus(response.ok ? "online" : "offline");
        }
      })
      .catch(() => {
        if (!cancelled) {
          setApiStatus("offline");
        }
      });

    return () => {
      cancelled = true;
    };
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

  const themes = [
    { id: "light" as const, label: "Light", description: "Bright surfaces and crisp contrast", icon: Sun },
    { id: "dark" as const, label: "Dark", description: "Deep surfaces and reduced brightness", icon: Moon },
    { id: "system" as const, label: "System", description: "Follow your device appearance", icon: Monitor },
  ];

  return (
    <main className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-background/90 px-5 py-4 backdrop-blur-xl sm:px-8">
        <div className="mx-auto flex max-w-5xl items-center gap-3">
          <Link href="/dashboard" aria-label="Back to dashboard" className="rounded-xl border border-border p-2 hover:bg-muted">
            <ArrowLeft className="size-4" />
          </Link>
          <div className="flex items-center gap-3">
            <Image
              src="/Assets/wmremove-transformed.png"
              alt="RoadSight AI logo"
              width={40}
              height={40}
              className="size-10 rounded-xl bg-slate-900 object-cover mix-blend-screen"
            />
            <div>
              <p className="text-xs text-muted-foreground">RoadSight AI / Preferences</p>
              <h1 className="text-lg font-bold">Settings</h1>
            </div>
          </div>
        </div>
      </header>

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

            <Card id="connection" className="dashboard-card scroll-mt-24">
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><Server className="size-5 text-primary" /> Connection</CardTitle>
                <CardDescription>Backend API connectivity information.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-col justify-between gap-3 rounded-xl bg-muted/60 p-4 sm:flex-row sm:items-center">
                  <div>
                    <p className="text-sm font-semibold">FastAPI backend</p>
                    <p className="mt-1 break-all text-xs text-muted-foreground">{apiUrl}</p>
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
                <p className="text-xs leading-5 text-muted-foreground">
                  The frontend reads the backend address from NEXT_PUBLIC_API_URL.
                  If it is not configured, the default address shown above is used.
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
    </main>
  );
}

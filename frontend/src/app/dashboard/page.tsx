
"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  Activity, AlertTriangle, ArrowLeft, ArrowUpRight, Camera, CheckCircle2,
  ChevronRight, Clock3, Gauge, History, LayoutDashboard, MapPin,
  Menu, Moon, RefreshCw, Settings, ShieldCheck, Sun, Timer,
  TrendingUp, Upload, Wifi, WifiOff, X, XCircle,
} from "lucide-react";
import {
  Area, AreaChart, CartesianGrid, Cell, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";

import { Badge } from "@/components/ui/badge";
import {
  Card, CardContent, CardDescription, CardHeader, CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";

const API_URL = "/api/backend";

type DashboardSummary = {
  total_inspections: number;
  total_detections: number;
  priority_counts: Record<string, number>;
  class_counts: Record<string, number>;
  review_counts: Record<string, number>;
  recent_inspections: InspectionSummary[];
};

type Detection = {
  class_name: string;
  confidence: number;
};

type InspectionSummary = {
  id: number;
  filename: string;
  created_at: string;
  detection_count?: number;
  priority?: string | null;
  priority_confidence?: number | null;
};

type Inspection = InspectionSummary & {
  detections: Detection[];
};

type MonitoringRun = {
  run_id: string;
  run_name: string;
  inspection_id: string | null;
  status: string;
  start_time: string | null;
  model_version?: string;
  git_commit?: string;
  inference_time_ms: number | null;
  mean_confidence: number;
  max_confidence: number;
  total_detections: number;
  class_counts: Record<string, number>;
};

type MonitoringData = {
  experiment_name: string;
  total_runs: number;
  successful_runs: number;
  failed_runs: number;
  other_runs: number;
  average_inference_time_ms: number;
  average_confidence: number;
  total_detections: number;
  class_distribution: Record<string, number>;
  participating_users: number;
  total_interactions: number;
  recent_runs: MonitoringRun[];
};

const DAMAGE_CLASSES = [
  "longitudinal crack",
  "transverse crack",
  "alligator crack",
  "pothole",
];

const DAMAGE_COLORS: Record<string, string> = {
  "longitudinal crack": "#3b82f6",
  "transverse crack": "#8b5cf6",
  "alligator crack": "#f59e0b",
  pothole: "#f43f5e",
};

const PRIORITY_COLORS: Record<string, string> = {
  High: "#f43f5e",
  Medium: "#f59e0b",
  Low: "#10b981",
  Unknown: "#94a3b8",
};

const NAVIGATION = [
  { label: "Overview", href: "/dashboard", icon: LayoutDashboard },
  { label: "Road inspections", href: "/inspections", icon: Camera },
  { label: "Inspection history", href: "/history", icon: History },
  { label: "Priority overview", href: "/priority-map", icon: MapPin },
  { label: "Model monitoring", href: "/dashboard#monitoring", icon: Activity },
  { label: "Settings", href: "/settings", icon: Settings },
];

function formatDate(value?: string | null) {
  if (!value) return "Unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unavailable" : date.toLocaleString();
}

function priorityStyle(priority?: string | null) {
  switch (priority?.toLowerCase()) {
    case "high":
      return "border-rose-500/20 bg-rose-500/10 text-rose-600 dark:text-rose-400";
    case "medium":
      return "border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-400";
    case "low":
      return "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400";
    default:
      return "border-border bg-muted text-muted-foreground";
  }
}

function statusStyle(status: string) {
  switch (status.toUpperCase()) {
    case "FINISHED":
      return "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400";
    case "FAILED":
      return "border-rose-500/20 bg-rose-500/10 text-rose-600 dark:text-rose-400";
    default:
      return "border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-400";
  }
}

function SectionHeading({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
      <div>
        {eyebrow && (
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary">
            {eyebrow}
          </p>
        )}
        <h2 className="mt-1 text-xl font-bold tracking-tight sm:text-2xl">
          {title}
        </h2>
        {description && (
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        )}
      </div>
      {action}
    </div>
  );
}

function MetricCard({
  title,
  value,
  description,
  icon: Icon,
  tone,
  loading,
}: {
  title: string;
  value: string | number;
  description: string;
  icon: React.ElementType;
  tone: string;
  loading?: boolean;
}) {
  return (
    <Card className="dashboard-card group overflow-hidden transition-all duration-300 hover:-translate-y-1 hover:shadow-lg">
      <CardContent className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-medium text-muted-foreground">{title}</p>
            <p className="mt-3 text-3xl font-bold tracking-tight tabular-nums sm:text-4xl">
              {loading ? "—" : value}
            </p>
            <p className="mt-2 text-xs text-muted-foreground">{description}</p>
          </div>
          <div className={`flex size-11 shrink-0 items-center justify-center rounded-2xl transition-transform duration-300 group-hover:scale-110 ${tone}`}>
            <Icon className="size-5" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function LoadingLines() {
  return (
    <div className="space-y-4 py-3">
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="h-3 animate-pulse rounded-full bg-muted" />
      ))}
    </div>
  );
}

function EmptyChart({ message }: { message: string }) {
  return (
    <div className="flex h-[260px] flex-col items-center justify-center gap-2 text-center">
      <div className="flex size-12 items-center justify-center rounded-2xl bg-muted">
        <Activity className="size-5 text-muted-foreground" />
      </div>
      <p className="text-sm font-medium">{message}</p>
      <p className="text-xs text-muted-foreground">
        Chart data will appear when records are available.
      </p>
    </div>
  );
}

function ChartTooltip({
  active,
  payload,
  label,
  suffix = "",
}: {
  active?: boolean;
  payload?: Array<{ value: number; name?: string; color?: string }>;
  label?: string;
  suffix?: string;
}) {
  if (!active || !payload?.length) return null;

  return (
    <div className="rounded-xl border border-border bg-popover px-3 py-2.5 shadow-xl">
      <p className="mb-1 text-xs text-muted-foreground">{label}</p>
      {payload.map((item, index) => (
        <p key={index} className="text-sm font-bold tabular-nums">
          {Number(item.value).toFixed(1)}{suffix}
        </p>
      ))}
    </div>
  );
}

function subscribeTheme(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener("roadsight-theme-change", onStoreChange);

  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener("roadsight-theme-change", onStoreChange);
  };
}

function getDashboardThemeSnapshot(): "light" | "dark" {
  try {
    const saved = localStorage.getItem("roadsight-theme");
    if (saved === "dark" || saved === "light") return saved;
    return window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  } catch {
    return "light";
  }
}

function getServerDashboardThemeSnapshot(): "light" | "dark" {
  return "light";
}

export default function DashboardPage() {
  const [inspections, setInspections] = useState<Inspection[]>([]);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [monitoring, setMonitoring] = useState<MonitoringData | null>(null);
  const [loading, setLoading] = useState(true);
  const [monitoringLoading, setMonitoringLoading] = useState(true);
  const [apiError, setApiError] = useState("");
  const [monitoringError, setMonitoringError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [refreshSeconds, setRefreshSeconds] = useState(0);
  const theme = useSyncExternalStore(
    subscribeTheme,
    getDashboardThemeSnapshot,
    getServerDashboardThemeSnapshot
  );

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.documentElement.style.colorScheme = theme;
  }, [theme]);

  useEffect(() => {
    const readRefreshPreference = () => {
      const value = Number(localStorage.getItem("roadsight-dashboard-refresh"));
      setRefreshSeconds([0, 30, 60, 300].includes(value) ? value : 0);
    };
    readRefreshPreference();
    window.addEventListener("roadsight-refresh-change", readRefreshPreference);
    return () => window.removeEventListener("roadsight-refresh-change", readRefreshPreference);
  }, []);

  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.classList.toggle("dark", next === "dark");
    document.documentElement.style.colorScheme = next;
    try {
      localStorage.setItem("roadsight-theme", next);
    } catch {
      // Ignore storage errors.
    }
    window.dispatchEvent(
      new CustomEvent("roadsight-theme-change", { detail: { theme: next } })
    );
  };

  const fetchMonitoringData = useCallback(async (showLoading = false) => {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 8000);

    if (showLoading) setMonitoringLoading(true);

    try {
      const response = await fetch(`${API_URL}/monitoring/inference`, {
        cache: "no-store",
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error("Could not load MLflow monitoring data.");
      }

      const data: MonitoringData = await response.json();

      if (
        typeof data.total_runs !== "number" ||
        !Array.isArray(data.recent_runs) ||
        !data.class_distribution
      ) {
        throw new Error("Invalid monitoring API response.");
      }

      setMonitoringError("");
      setMonitoring(data);
    } catch (error) {
      setMonitoringError(
        controller.signal.aborted
          ? "MLflow monitoring did not respond within 8 seconds. Reconnecting automatically."
          : error instanceof Error
            ? error.message
            : "Monitoring connection failed. Reconnecting automatically."
      );
    } finally {
      window.clearTimeout(timeoutId);
      setMonitoringLoading(false);
    }
  }, []);

  const fetchDashboardData = useCallback(async () => {
    const loadInspections = async () => {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 15000);

      try {
        const response = await fetch(`${API_URL}/dashboard/summary`, {
          cache: "no-store",
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error("Could not load inspection history.");
        }

        const data: DashboardSummary = await response.json();

        if (!Array.isArray(data.recent_inspections)) {
          throw new Error("Unexpected inspection API response.");
        }

        setApiError("");
        setSummary(data);
        setInspections(data.recent_inspections.map((item) => ({ ...item, detections: [] })));
        setLastUpdated(new Date());
      } catch (error) {
        setApiError(
          controller.signal.aborted
            ? "Dashboard data did not load within 15 seconds. Check the FastAPI backend and retry."
            : error instanceof Error
              ? error.message
              : "Backend connection failed."
        );
      } finally {
        window.clearTimeout(timeoutId);
        setLoading(false);
      }
    };

    await Promise.all([loadInspections(), fetchMonitoringData()]);
  }, [fetchMonitoringData]);

  const loadDashboard = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);

    setLoading(true);
    setMonitoringLoading(true);
    setApiError("");
    setMonitoringError("");

    await fetchDashboardData();
    setRefreshing(false);
  }, [fetchDashboardData]);

  useEffect(() => {
    const initialLoad = window.setTimeout(() => {
      void fetchDashboardData();
    }, 0);
    return () => window.clearTimeout(initialLoad);
  }, [fetchDashboardData]);

  useEffect(() => {
    if (!refreshSeconds) return;
    const timer = window.setInterval(() => void fetchDashboardData(), refreshSeconds * 1000);
    return () => window.clearInterval(timer);
  }, [fetchDashboardData, refreshSeconds]);

  useEffect(() => {
    if (!monitoringError) return;
    const retryTimer = window.setInterval(() => {
      void fetchMonitoringData();
    }, 15000);
    return () => window.clearInterval(retryTimer);
  }, [fetchMonitoringData, monitoringError]);

  const analytics = useMemo(() => {
    const classCounts = summary?.class_counts ?? Object.fromEntries(DAMAGE_CLASSES.map((name) => [name, 0]));
    const high = summary?.priority_counts?.High ?? 0;
    const medium = summary?.priority_counts?.Medium ?? 0;
    const low = summary?.priority_counts?.Low ?? 0;

    const mostCommon = Object.entries(classCounts).sort(
      (a, b) => b[1] - a[1]
    )[0];

    return {
      totalInspections: summary?.total_inspections ?? 0,
      totalDetections: summary?.total_detections ?? 0,
      high,
      medium,
      low,
      classCounts,
      mostCommonClass: mostCommon?.[1] ? mostCommon[0] : "No detections yet",
      mostCommonCount: mostCommon?.[1] ?? 0,
      pendingReviews: summary?.review_counts?.pending ?? 0,
    };
  }, [summary]);

  const priorityChartData = [
    { name: "High", value: analytics.high },
    { name: "Medium", value: analytics.medium },
    { name: "Low", value: analytics.low },
  ].filter((item) => item.value > 0);

  const damageChartData = DAMAGE_CLASSES.map((name) => ({
    name,
    count: analytics.classCounts[name],
    fill: DAMAGE_COLORS[name],
  }));

  const monitoringRuns = monitoring?.recent_runs ?? [];

  const latencyData = [...monitoringRuns]
    .filter(
      (run) =>
        run.inference_time_ms !== null &&
        Number.isFinite(run.inference_time_ms)
    )
    .reverse()
    .map((run, index) => ({
      name: run.inspection_id
        ? `#${run.inspection_id}`
        : `Run ${index + 1}`,
      latency: run.inference_time_ms ?? 0,
    }));

  const confidenceData = [...monitoringRuns]
    .filter(
      (run) =>
        run.total_detections > 0 &&
        Number.isFinite(run.mean_confidence)
    )
    .reverse()
    .map((run, index) => ({
      name: run.inspection_id
        ? `#${run.inspection_id}`
        : `Run ${index + 1}`,
      confidence: Math.max(
        0,
        Math.min(100, run.mean_confidence * 100)
      ),
    }));

  const monitoringClassData = DAMAGE_CLASSES.map((name) => ({
    name,
    count: monitoring?.class_distribution?.[name] ?? 0,
    fill: DAMAGE_COLORS[name],
  }));

  const apiConnected = !apiError;

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="flex min-h-screen">
        {/* Sidebar */}
        <aside className="sticky top-0 hidden h-screen w-[260px] shrink-0 flex-col overflow-y-auto border-r border-sidebar-border bg-sidebar p-5 text-sidebar-foreground md:flex">
          <Link href="/dashboard" className="flex items-center gap-3 px-2 py-3">
            <div className="flex size-11 items-center justify-center overflow-hidden rounded-2xl bg-sidebar-accent">
              <Image
                src="/Assets/wmremove-transformed.png"
                alt="RoadSight AI logo"
                width={44}
                height={44}
                className="size-full object-contain"
              />
            </div>
            <div>
              <p className="text-lg font-bold tracking-tight">RoadSight AI</p>
              <p className="text-[10px] font-semibold tracking-[0.18em] text-sidebar-foreground/50">
                ROAD INTELLIGENCE
              </p>
            </div>
          </Link>

          <p className="mb-3 mt-10 px-3 text-[10px] font-bold uppercase tracking-[0.2em] text-sidebar-foreground/45">
            Workspace
          </p>

          <nav className="space-y-1">
            {NAVIGATION.map((item, index) => {
              const Icon = item.icon;

              return (
                <Link
                  key={item.label}
                  href={item.href}
                  className={`group flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition-all duration-200 ${
                    index === 0
                      ? "bg-sidebar-primary text-sidebar-primary-foreground shadow-md"
                      : "text-sidebar-foreground/70 hover:translate-x-0.5 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                  }`}
                >
                  <Icon className="size-[17px]" />
                  {item.label}
                  {index === 0 && (
                    <span className="ml-auto size-1.5 rounded-full bg-current" />
                  )}
                </Link>
              );
            })}
          </nav>

          <div className="mt-auto rounded-2xl border border-sidebar-border bg-sidebar-accent/40 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <span
                className={`size-2 rounded-full ${
                  apiConnected ? "bg-emerald-400" : "bg-rose-400"
                }`}
              />
              System status
            </div>
            <p className="mt-2 text-xs leading-5 text-sidebar-foreground/55">
              {apiConnected
                ? "Backend connection available."
                : "Backend API unavailable. Start FastAPI to load inspection data."}
            </p>
          </div>
        </aside>

        <section className="relative isolate min-w-0 flex-1">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0 bg-[url('/Assets/dashboard-forest-road.jpg')] bg-cover bg-center bg-fixed brightness-110 contrast-110 saturate-110 opacity-[0.38]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-[1] bg-gradient-to-b from-background/40 via-background/55 to-background/80"
          />
          {/* Header */}
          <header className="sticky top-0 z-30 flex min-h-[68px] items-center justify-between border-b border-border bg-background/85 px-4 backdrop-blur-xl sm:px-7 lg:px-9">
            <div className="flex items-center gap-3">
              <Link
                href="/"
                aria-label="Back to landing page"
                title="Back to landing page"
                className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground transition hover:bg-muted hover:text-foreground"
              >
                <ArrowLeft className="size-4" />
              </Link>
              <button
                type="button"
                onClick={() => setMobileMenu(true)}
                aria-label="Open navigation"
                className="rounded-xl p-2 hover:bg-muted md:hidden"
              >
                <Menu className="size-5" />
              </button>
              <div>
                <p className="hidden text-[11px] text-muted-foreground sm:block">
                  Workspace / Overview
                </p>
                <h1 className="text-base font-bold tracking-tight sm:text-lg">
                  Road condition dashboard
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="hidden items-center gap-2 rounded-full border border-border bg-card px-3 py-2 text-xs sm:flex">
                {apiConnected ? (
                  <Wifi className="size-3.5 text-emerald-500" />
                ) : (
                  <WifiOff className="size-3.5 text-rose-500" />
                )}
                <span className="text-muted-foreground">
                  {apiConnected ? "API connected" : "API disconnected"}
                </span>
              </div>

              <button
                type="button"
                onClick={toggleTheme}
                aria-label="Toggle theme"
                className="flex size-9 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground transition hover:bg-muted"
              >
                {theme === "dark" ? (
                  <Sun className="size-4" />
                ) : (
                  <Moon className="size-4" />
                )}
              </button>

              <button
                type="button"
                onClick={() => void loadDashboard(true)}
                disabled={refreshing}
                aria-label="Refresh dashboard"
                className="flex size-9 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground transition hover:bg-muted disabled:opacity-50"
              >
                <RefreshCw
                  className={`size-4 ${refreshing ? "animate-spin" : ""}`}
                />
              </button>

              <Link
                href="/settings"
                aria-label="Settings"
                className="hidden size-9 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground transition hover:bg-muted sm:flex"
              >
                <Settings className="size-4" />
              </Link>
            </div>
          </header>

          <div className="relative z-10 mx-auto max-w-[1600px] space-y-10 p-4 sm:p-7 lg:p-9">
            {/* Hero */}
            <section className="animate-fade-in relative overflow-hidden rounded-[28px] border border-primary/15 bg-gradient-to-br from-primary/[0.12] via-card to-card p-6 shadow-sm sm:p-8 lg:p-10">
              <div className="pointer-events-none absolute -right-16 -top-24 size-72 rounded-full bg-primary/10 blur-3xl" />
              <div className="pointer-events-none absolute bottom-[-100px] right-[25%] size-56 rounded-full bg-cyan-500/10 blur-3xl" />

              <div className="relative flex flex-col justify-between gap-7 lg:flex-row lg:items-end">
                <div className="max-w-2xl">
                  <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-background/70 px-3 py-1.5 text-[11px] font-semibold text-primary">
                    <span className="size-1.5 animate-pulse rounded-full bg-emerald-500" />
                    ROAD OPERATIONS INTELLIGENCE
                  </div>

                  <h2 className="text-3xl font-bold tracking-tight sm:text-4xl lg:text-[42px]">
                    See the road ahead.
                    <span className="block text-primary">
                      Prioritize what matters.
                    </span>
                  </h2>

                  <p className="mt-4 max-w-xl text-sm leading-6 text-muted-foreground sm:text-base">
                    A unified view of road damage detection, inspection activity
                    and maintenance priority estimates.
                  </p>

                  <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
                    <Clock3 className="size-3.5" />
                    {lastUpdated
                      ? `Updated ${lastUpdated.toLocaleTimeString()}`
                      : "Waiting for dashboard data"}
                  </p>
                </div>

                <div className="flex flex-wrap gap-3">
                  <Link
                    href="/inspections"
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/20 transition hover:-translate-y-0.5 hover:shadow-xl"
                  >
                    <Upload className="size-4" />
                    New inspection
                    <ArrowUpRight className="size-4" />
                  </Link>

                  <Link
                    href="/history"
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-background/80 px-4 py-3 text-sm font-semibold transition hover:bg-muted"
                  >
                    <History className="size-4" />
                    View history
                  </Link>
                </div>
              </div>
            </section>

            {apiError && (
              <div className="flex flex-col justify-between gap-3 rounded-2xl border border-rose-500/20 bg-rose-500/5 p-4 sm:flex-row sm:items-center">
                <div className="flex items-start gap-3">
                  <WifiOff className="mt-0.5 size-5 text-rose-500" />
                  <div>
                    <p className="text-sm font-semibold">
                      Inspection API unavailable
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {apiError}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Backend: {API_URL}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => void loadDashboard(true)}
                  className="rounded-xl border border-border bg-card px-4 py-2 text-sm font-semibold hover:bg-muted"
                >
                  Retry connection
                </button>
              </div>
            )}

            {/* KPI cards */}
            <section className="space-y-4">
              <SectionHeading
                eyebrow="Live overview"
                title="Operational summary"
                description="Key indicators calculated from saved inspection records."
              />

              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <MetricCard
                  title="Total inspections"
                  value={analytics.totalInspections.toLocaleString()}
                  description="Saved road image assessments"
                  icon={Camera}
                  tone="bg-blue-500/10 text-blue-600 dark:text-blue-400"
                  loading={loading}
                />
                <MetricCard
                  title="Damage detections"
                  value={analytics.totalDetections.toLocaleString()}
                  description="YOLO detected damage instances"
                  icon={AlertTriangle}
                  tone="bg-amber-500/10 text-amber-700 dark:text-amber-400"
                  loading={loading}
                />
                <MetricCard
                  title="High priority"
                  value={analytics.high.toLocaleString()}
                  description={`${analytics.pendingReviews.toLocaleString()} awaiting human review`}
                  icon={ShieldCheck}
                  tone="bg-rose-500/10 text-rose-600 dark:text-rose-400"
                  loading={loading}
                />
                <MetricCard
                  title="Average inference"
                  value={
                    monitoring
                      ? `${monitoring.average_inference_time_ms.toFixed(1)} ms`
                      : "—"
                  }
                  description="Recorded MLflow latency"
                  icon={Timer}
                  tone="bg-violet-500/10 text-violet-600 dark:text-violet-400"
                  loading={monitoringLoading}
                />
              </div>
            </section>

            {/* Priority and damage charts */}
            <section className="space-y-4">
              <SectionHeading
                eyebrow="Maintenance intelligence"
                title="Road condition analytics"
                description="Explore the priority mix and detected damage categories."
              />

              <div className="grid gap-5 xl:grid-cols-[0.9fr_1.1fr]">
                <Card className="dashboard-card">
                  <CardHeader>
                    <CardTitle>Priority distribution</CardTitle>
                    <CardDescription>
                      Inspection records grouped by estimated priority.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    {loading ? (
                      <LoadingLines />
                    ) : priorityChartData.length === 0 ? (
                      <EmptyChart message="No priority records available" />
                    ) : (
                      <div className="grid items-center gap-5 sm:grid-cols-[1fr_1fr]">
                        <div className="relative mx-auto h-[230px] w-full max-w-[260px]">
                          <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                              <Pie
                                data={priorityChartData}
                                dataKey="value"
                                nameKey="name"
                                innerRadius={67}
                                outerRadius={96}
                                paddingAngle={4}
                                stroke="none"
                                animationDuration={900}
                              >
                                {priorityChartData.map((item) => (
                                  <Cell
                                    key={item.name}
                                    fill={PRIORITY_COLORS[item.name]}
                                  />
                                ))}
                              </Pie>
                              <Tooltip
                                formatter={(value) => [
                                  `${value} inspections`,
                                  "Count",
                                ]}
                                contentStyle={{
                                  borderRadius: 12,
                                  border: "1px solid var(--border)",
                                  background: "var(--popover)",
                                  color: "var(--popover-foreground)",
                                }}
                              />
                            </PieChart>
                          </ResponsiveContainer>
                          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                            <span className="text-3xl font-bold tabular-nums">
                              {analytics.totalInspections}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              inspections
                            </span>
                          </div>
                        </div>

                        <div className="space-y-4">
                          {[
                            ["High", analytics.high],
                            ["Medium", analytics.medium],
                            ["Low", analytics.low],
                          ].map(([label, value]) => (
                            <div
                              key={String(label)}
                              className="flex items-center justify-between gap-3"
                            >
                              <div className="flex items-center gap-2">
                                <span
                                  className="size-2.5 rounded-full"
                                  style={{
                                    backgroundColor:
                                      PRIORITY_COLORS[String(label)],
                                  }}
                                />
                                <span className="text-sm text-muted-foreground">
                                  {label}
                                </span>
                              </div>
                              <span className="text-sm font-bold tabular-nums">
                                {value}
                              </span>
                            </div>
                          ))}
                          <Separator />
                          <Link
                            href="/priority-map"
                            className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
                          >
                            View priority overview
                            <ChevronRight className="size-4" />
                          </Link>
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card className="dashboard-card">
                  <CardHeader>
                    <CardTitle>Damage category breakdown</CardTitle>
                    <CardDescription>
                      Saved detections by road damage class.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    {loading ? (
                      <LoadingLines />
                    ) : analytics.totalDetections === 0 ? (
                      <EmptyChart message="No damage detections recorded" />
                    ) : (
                      <div className="h-[250px]">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={damageChartData.filter(
                                (item) => item.count > 0
                              )}
                              dataKey="count"
                              nameKey="name"
                              cx="50%"
                              cy="50%"
                              outerRadius={95}
                              paddingAngle={3}
                              stroke="none"
                              animationDuration={1000}
                            >
                              {damageChartData
                                .filter((item) => item.count > 0)
                                .map((item) => (
                                  <Cell key={item.name} fill={item.fill} />
                                ))}
                            </Pie>
                            <Tooltip
                              formatter={(value) => [
                                `${value} detections`,
                                "Count",
                              ]}
                              contentStyle={{
                                borderRadius: 12,
                                border: "1px solid var(--border)",
                                background: "var(--popover)",
                                color: "var(--popover-foreground)",
                              }}
                            />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                    )}

                    <div className="mt-3 grid grid-cols-2 gap-3">
                      {damageChartData.map((item) => (
                        <div
                          key={item.name}
                          className="flex min-w-0 items-center gap-2"
                        >
                          <span
                            className="size-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: item.fill }}
                          />
                          <span className="truncate text-xs text-muted-foreground">
                            {item.name}
                          </span>
                          <span className="ml-auto text-xs font-bold tabular-nums">
                            {item.count}
                          </span>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              </div>
            </section>

            {/* MLflow monitoring */}
            <section id="monitoring" className="scroll-mt-24 space-y-5">
              <SectionHeading
                eyebrow="YOLO26s · MLFLOW"
                title="Model performance"
                description="Runtime metrics recorded by the inference monitoring experiment."
                action={
                  <Badge variant="outline" className="w-fit rounded-full px-3 py-1.5">
                    {monitoringLoading
                      ? "Connecting"
                      : monitoringError
                        ? "Reconnecting"
                        : monitoring
                          ? "Monitoring connected"
                          : "Unavailable"}
                  </Badge>
                }
              />

              {monitoringError && (
                <div className="rounded-2xl border border-amber-500/20 bg-amber-500/5 p-4 text-sm">
                  <p className="font-semibold">
                    MLflow monitoring unavailable
                  </p>
                  <p className="mt-1 text-muted-foreground">
                    {monitoringError}
                  </p>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <MetricCard
                  title="Total inference runs"
                  value={monitoring?.total_runs ?? 0}
                  description="Shared count across all users"
                  icon={Activity}
                  tone="bg-blue-500/10 text-blue-600 dark:text-blue-400"
                  loading={monitoringLoading}
                />
                <MetricCard
                  title="Participating users"
                  value={monitoring?.participating_users ?? 0}
                  description="Accounts with an inspection or complaint"
                  icon={History}
                  tone="bg-cyan-500/10 text-cyan-700 dark:text-cyan-400"
                  loading={monitoringLoading}
                />
                <MetricCard
                  title="Total interactions"
                  value={monitoring?.total_interactions ?? 0}
                  description="Inspections plus complaint analyses"
                  icon={TrendingUp}
                  tone="bg-indigo-500/10 text-indigo-700 dark:text-indigo-400"
                  loading={monitoringLoading}
                />
                <MetricCard
                  title="Successful runs"
                  value={monitoring?.successful_runs ?? 0}
                  description="Runs marked FINISHED"
                  icon={CheckCircle2}
                  tone="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                  loading={monitoringLoading}
                />
                <MetricCard
                  title="Failed logging runs"
                  value={monitoring?.failed_runs ?? 0}
                  description="Historical MLflow failures"
                  icon={XCircle}
                  tone="bg-rose-500/10 text-rose-600 dark:text-rose-400"
                  loading={monitoringLoading}
                />
                <MetricCard
                  title="Average confidence"
                  value={
                    monitoring
                      ? `${(monitoring.average_confidence * 100).toFixed(1)}%`
                      : "—"
                  }
                  description="Average recorded confidence"
                  icon={Gauge}
                  tone="bg-violet-500/10 text-violet-600 dark:text-violet-400"
                  loading={monitoringLoading}
                />
              </div>

              {/* Trend charts */}
              <div className="grid gap-5 xl:grid-cols-2">
                <Card className="dashboard-card">
                  <CardHeader>
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <CardTitle>Inference latency</CardTitle>
                        <CardDescription>
                          Runtime trend across recent recorded runs.
                        </CardDescription>
                      </div>
                      <div className="rounded-xl bg-blue-500/10 p-2 text-blue-600 dark:text-blue-400">
                        <Timer className="size-4" />
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    {monitoringLoading ? (
                      <LoadingLines />
                    ) : latencyData.length === 0 ? (
                      <EmptyChart message="No latency measurements available" />
                    ) : (
                      <div className="h-[280px] w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart
                            data={latencyData}
                            margin={{ top: 12, right: 8, left: -18, bottom: 0 }}
                          >
                            <defs>
                              <linearGradient
                                id="latencyGradient"
                                x1="0"
                                y1="0"
                                x2="0"
                                y2="1"
                              >
                                <stop
                                  offset="0%"
                                  stopColor="#3b82f6"
                                  stopOpacity={0.32}
                                />
                                <stop
                                  offset="95%"
                                  stopColor="#3b82f6"
                                  stopOpacity={0.01}
                                />
                              </linearGradient>
                            </defs>
                            <CartesianGrid
                              stroke="var(--border)"
                              strokeDasharray="4 5"
                              vertical={false}
                            />
                            <XAxis
                              dataKey="name"
                              tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                              tickLine={false}
                              axisLine={false}
                            />
                            <YAxis
                              tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                              tickLine={false}
                              axisLine={false}
                              width={48}
                            />
                            <Tooltip
                              content={<ChartTooltip suffix=" ms" />}
                              cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "4 4" }}
                            />
                            <Area
                              type="monotone"
                              dataKey="latency"
                              stroke="#3b82f6"
                              strokeWidth={2.5}
                              fill="url(#latencyGradient)"
                              activeDot={{
                                r: 5,
                                stroke: "var(--background)",
                                strokeWidth: 2,
                              }}
                              dot={{ r: 3, fill: "#3b82f6" }}
                              animationDuration={1000}
                            />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card className="dashboard-card">
                  <CardHeader>
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <CardTitle>Detection confidence</CardTitle>
                        <CardDescription>
                          Mean confidence for runs containing detections.
                        </CardDescription>
                      </div>
                      <div className="rounded-xl bg-emerald-500/10 p-2 text-emerald-600 dark:text-emerald-400">
                        <TrendingUp className="size-4" />
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    {monitoringLoading ? (
                      <LoadingLines />
                    ) : confidenceData.length === 0 ? (
                      <EmptyChart message="No confidence measurements available" />
                    ) : (
                      <div className="h-[280px] w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart
                            data={confidenceData}
                            margin={{ top: 12, right: 8, left: -18, bottom: 0 }}
                          >
                            <defs>
                              <linearGradient
                                id="confidenceGradient"
                                x1="0"
                                y1="0"
                                x2="0"
                                y2="1"
                              >
                                <stop
                                  offset="0%"
                                  stopColor="#10b981"
                                  stopOpacity={0.3}
                                />
                                <stop
                                  offset="95%"
                                  stopColor="#10b981"
                                  stopOpacity={0.01}
                                />
                              </linearGradient>
                            </defs>
                            <CartesianGrid
                              stroke="var(--border)"
                              strokeDasharray="4 5"
                              vertical={false}
                            />
                            <XAxis
                              dataKey="name"
                              tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                              tickLine={false}
                              axisLine={false}
                            />
                            <YAxis
                              domain={[0, 100]}
                              tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                              tickLine={false}
                              axisLine={false}
                              width={48}
                              tickFormatter={(value) => `${value}%`}
                            />
                            <Tooltip
                              content={<ChartTooltip suffix="%" />}
                              cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "4 4" }}
                            />
                            <Area
                              type="monotone"
                              dataKey="confidence"
                              stroke="#10b981"
                              strokeWidth={2.5}
                              fill="url(#confidenceGradient)"
                              activeDot={{
                                r: 5,
                                stroke: "var(--background)",
                                strokeWidth: 2,
                              }}
                              dot={{ r: 3, fill: "#10b981" }}
                              animationDuration={1000}
                            />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>

              {/* MLflow damage distribution */}
              <div className="grid gap-5 xl:grid-cols-[1.1fr_0.9fr]">
                <Card className="dashboard-card">
                  <CardHeader>
                    <CardTitle>MLflow damage distribution</CardTitle>
                    <CardDescription>
                      Detection counts recorded in inference runs.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    {monitoringLoading ? (
                      <LoadingLines />
                    ) : (
                      <div className="space-y-5">
                        {monitoringClassData.map((item) => {
                          const maximum = Math.max(
                            1,
                            ...monitoringClassData.map((i) => i.count)
                          );
                          const width = (item.count / maximum) * 100;

                          return (
                            <div key={item.name} className="space-y-2">
                              <div className="flex items-center justify-between gap-3 text-sm">
                                <span className="capitalize text-muted-foreground">
                                  {item.name}
                                </span>
                                <span className="font-bold tabular-nums">
                                  {item.count}
                                </span>
                              </div>
                              <div className="h-2.5 overflow-hidden rounded-full bg-muted">
                                <div
                                  className="h-full rounded-full transition-all duration-700"
                                  style={{
                                    width: `${width}%`,
                                    backgroundColor: item.fill,
                                  }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card className="dashboard-card">
                  <CardHeader>
                    <CardTitle>Runtime summary</CardTitle>
                    <CardDescription>
                      Aggregate measurements from MLflow.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {[
                      ["Total detections", monitoring?.total_detections ?? 0],
                      ["Other run statuses", monitoring?.other_runs ?? 0],
                      [
                        "Average latency",
                        monitoring
                          ? `${monitoring.average_inference_time_ms.toFixed(1)} ms`
                          : "—",
                      ],
                    ].map(([label, value]) => (
                      <div
                        key={String(label)}
                        className="flex items-center justify-between rounded-xl bg-muted/60 p-4"
                      >
                        <span className="text-sm font-medium">{label}</span>
                        <span className="text-xl font-bold tabular-nums">
                          {monitoringLoading ? "—" : value}
                        </span>
                      </div>
                    ))}

                    <Separator />

                    <p className="text-xs leading-5 text-muted-foreground">
                      Confidence is prediction confidence, not measured
                      validation accuracy. Historical failed MLflow runs
                      represent logging failures and do not necessarily
                      indicate failed road inspections.
                    </p>
                  </CardContent>
                </Card>
              </div>

              {/* Recent runs */}
              <Card className="dashboard-card">
                <CardHeader>
                  <CardTitle>Recent inference runs</CardTitle>
                  <CardDescription>
                    Individual runs are private. Shared monitoring above shows aggregate activity only.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {monitoringLoading ? (
                    <LoadingLines />
                  ) : !monitoringRuns.length ? (
                    <EmptyChart message="Individual run details are private to each user's history." />
                  ) : (
                    <div className="space-y-2">
                      {monitoringRuns.slice(0, 8).map((run) => (
                        <div
                          key={run.run_id}
                          className="flex flex-col justify-between gap-3 rounded-xl border border-border p-4 transition-colors hover:bg-muted/50 sm:flex-row sm:items-center"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold">
                              {run.run_name || "Inference run"}
                            </p>
                            <p className="mt-1 text-xs text-muted-foreground">
                              {run.inspection_id
                                ? `Inspection #${run.inspection_id}`
                                : "Inspection ID unavailable"}
                            </p>
                            <p className="mt-1 text-xs text-muted-foreground">
                              {formatDate(run.start_time)}
                            </p>
                            <p className="mt-1 text-xs text-muted-foreground">
                              Model {run.model_version || "unversioned"} · Commit {run.git_commit || "unknown"}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-3">
                            <span className="text-xs text-muted-foreground">
                              {run.total_detections} detections
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {run.inference_time_ms == null
                                ? "No latency"
                                : `${run.inference_time_ms.toFixed(1)} ms`}
                            </span>
                            <Badge
                              variant="outline"
                              className={`rounded-full ${statusStyle(run.status)}`}
                            >
                              {run.status}
                            </Badge>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>

              <p className="text-xs text-muted-foreground">
                MLflow experiment:{" "}
                {monitoring?.experiment_name ??
                  "RoadSight AI - Inference Monitoring"}
              </p>
            </section>

            {/* Recent inspections */}
            <section className="space-y-4">
              <SectionHeading
                eyebrow="Latest activity"
                title="Recent inspections"
                description="Open an inspection to view its saved results and details."
                action={
                  <Link
                    href="/history"
                    className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
                  >
                    All history <ChevronRight className="size-4" />
                  </Link>
                }
              />

              <Card className="dashboard-card">
                <CardContent className="p-3 sm:p-5">
                  {loading ? (
                    <LoadingLines />
                  ) : inspections.length === 0 ? (
                    <div className="py-10 text-center">
                      <Camera className="mx-auto size-8 text-muted-foreground" />
                      <p className="mt-3 font-semibold">
                        No inspections recorded yet
                      </p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Upload a road image to create your first inspection.
                      </p>
                      <Link
                        href="/inspections"
                        className="mt-4 inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground"
                      >
                        <Upload className="size-4" />
                        Start inspection
                      </Link>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      {inspections.slice(0, 6).map((item) => (
                        <Link
                          key={item.id}
                          href={`/history/${item.id}`}
                          className="group flex items-center gap-3 rounded-xl p-3 transition-all duration-200 hover:translate-x-1 hover:bg-muted/70"
                        >
                          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                            <Camera className="size-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold">
                              {item.filename}
                            </p>
                            <p className="mt-1 text-xs text-muted-foreground">
                              {formatDate(item.created_at)}
                            </p>
                            <p className="mt-1 text-xs text-muted-foreground">
                              {item.detection_count ?? 0} detections
                            </p>
                          </div>
                          <Badge
                            variant="outline"
                            className={`rounded-full ${priorityStyle(item.priority)}`}
                          >
                            {item.priority ?? "Unknown"}
                          </Badge>
                          <ChevronRight className="size-4 text-muted-foreground transition group-hover:translate-x-1" />
                        </Link>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </section>

            <footer className="flex flex-col justify-between gap-2 border-t border-border pt-5 text-xs text-muted-foreground sm:flex-row">
              <span>
                RoadSight AI · Computer vision for smarter road maintenance
              </span>
              <span>YOLO26s · Random Forest · MLflow</span>
            </footer>
          </div>
        </section>
      </div>

      {/* Mobile navigation */}
      {mobileMenu && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button
            type="button"
            aria-label="Close menu overlay"
            onClick={() => setMobileMenu(false)}
            className="absolute inset-0 bg-black/55 backdrop-blur-sm"
          />
          <aside className="animate-slide-in-right absolute inset-y-0 left-0 flex w-[min(84vw,320px)] flex-col bg-sidebar p-5 text-sidebar-foreground shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex size-10 items-center justify-center overflow-hidden rounded-xl bg-sidebar-accent">
                  <Image
                    src="/Assets/wmremove-transformed.png"
                    alt="RoadSight AI logo"
                    width={40}
                    height={40}
                    className="size-full object-contain"
                  />
                </div>
                <div>
                  <p className="font-bold">RoadSight AI</p>
                  <p className="text-xs text-sidebar-foreground/55">
                    Road intelligence
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenu(false)}
                aria-label="Close navigation"
                className="rounded-lg p-2 hover:bg-sidebar-accent"
              >
                <X className="size-5" />
              </button>
            </div>

            <p className="mb-3 mt-9 px-3 text-[10px] font-bold uppercase tracking-widest text-sidebar-foreground/45">
              Workspace
            </p>

            <nav className="space-y-1">
              {NAVIGATION.map((item, index) => {
                const Icon = item.icon;

                return (
                  <Link
                    key={item.label}
                    href={item.href}
                    onClick={() => setMobileMenu(false)}
                    className={`flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium ${
                      index === 0
                        ? "bg-sidebar-primary text-sidebar-primary-foreground"
                        : "text-sidebar-foreground/70 hover:bg-sidebar-accent"
                    }`}
                  >
                    <Icon className="size-4" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </aside>
        </div>
      )}
    </main>
  );
}

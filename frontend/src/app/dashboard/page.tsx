"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";

import {
  Activity,
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronRight,
  Clock,
  LayoutDashboard,
  MapPin,
  Settings,
  ShieldCheck,
  Upload,
  RefreshCw,
  Timer,
  TrendingUp,
  XCircle,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

import { Separator } from "@/components/ui/separator";

// --------------------------------------------------
// API CONFIGURATION
// --------------------------------------------------

const API_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000"
).replace(/\/+$/, "");

// --------------------------------------------------
// TYPES
// --------------------------------------------------

type Detection = {
  class_id?: number;
  class_name: string;
  confidence: number;
};

type InspectionSummary = {
  id: number;
  filename: string;
  created_at: string;
  image_width?: number;
  image_height?: number;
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
  recent_runs: MonitoringRun[];
};

// --------------------------------------------------
// CONSTANTS
// --------------------------------------------------

const DAMAGE_CLASSES = [
  "longitudinal crack",
  "transverse crack",
  "alligator crack",
  "pothole",
];

const CLASS_COLORS: Record<string, string> = {
  "longitudinal crack": "bg-blue-600",
  "transverse crack": "bg-purple-600",
  "alligator crack": "bg-amber-500",
  pothole: "bg-red-500",
};

const navigation = [
  { label: "Overview", icon: LayoutDashboard, href: "/dashboard" },
  { label: "Road inspections", icon: Camera, href: "/inspections" },
  { label: "Inspection history", icon: Clock, href: "/history" },
  { label: "Priority map", icon: MapPin, href: "/history" },
  { label: "Model monitoring", icon: Activity, href: "/dashboard" },
  { label: "Settings", icon: Settings, href: "/dashboard" },
];

// --------------------------------------------------
// HELPERS
// --------------------------------------------------

function formatDate(dateString: string | null) {
  if (!dateString) return "Unavailable";

  const date = new Date(dateString);

  if (Number.isNaN(date.getTime())) {
    return "Unavailable";
  }

  return date.toLocaleString();
}

function formatNumber(value: number | null | undefined, decimals = 1) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }

  return value.toFixed(decimals);
}

function priorityClass(priority?: string | null) {
  switch (priority?.toLowerCase()) {
    case "high":
      return "bg-red-100 text-red-700";
    case "medium":
      return "bg-amber-100 text-amber-700";
    case "low":
      return "bg-emerald-100 text-emerald-700";
    default:
      return "bg-slate-100 text-slate-600";
  }
}

function statusClass(status: string) {
  switch (status.toUpperCase()) {
    case "FINISHED":
      return "bg-emerald-100 text-emerald-700";
    case "FAILED":
      return "bg-red-100 text-red-700";
    default:
      return "bg-amber-100 text-amber-700";
  }
}

const linkButtonClass =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-slate-700";

const outlineLinkClass =
  "inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50";

// --------------------------------------------------
// DISTRIBUTION BAR
// --------------------------------------------------

function DistributionBar({
  label,
  count,
  maxCount,
  colorClass,
}: {
  label: string;
  count: number;
  maxCount: number;
  colorClass: string;
}) {
  const width =
    maxCount > 0 ? Math.min(100, (count / maxCount) * 100) : 0;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="capitalize text-slate-600">{label}</span>
        <span className="font-semibold tabular-nums text-slate-900">
          {count}
        </span>
      </div>

      <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
        <div
          className={`h-full rounded-full transition-all duration-500 ${colorClass}`}
          style={{ width: `${width}%` }}
        />
      </div>
    </div>
  );
}

// --------------------------------------------------
// DASHBOARD COMPONENT
// --------------------------------------------------

export default function DashboardPage() {
  const [inspections, setInspections] = useState<Inspection[]>([]);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState("");

  const [monitoring, setMonitoring] = useState<MonitoringData | null>(null);
  const [monitoringLoading, setMonitoringLoading] = useState(true);
  const [monitoringError, setMonitoringError] = useState("");

  // ------------------------------------------------
  // LOAD INSPECTIONS
  // ------------------------------------------------

  useEffect(() => {
    let cancelled = false;

    async function loadInspections() {
      try {
        setLoading(true);
        setApiError("");

        const response = await fetch(`${API_URL}/inspections`);

        if (!response.ok) {
          throw new Error("Could not load inspection history.");
        }

        const summaries: InspectionSummary[] = await response.json();

        if (!Array.isArray(summaries)) {
          throw new Error("The API returned an unexpected response.");
        }

        const detailedInspections = await Promise.all(
          summaries.map(async (summary): Promise<Inspection> => {
            try {
              const detailResponse = await fetch(
                `${API_URL}/inspections/${summary.id}`
              );

              if (!detailResponse.ok) {
                return {
                  ...summary,
                  detections: [],
                };
              }

              const detail: { detections?: Detection[] } =
                await detailResponse.json();

              return {
                ...summary,
                detections: Array.isArray(detail.detections)
                  ? detail.detections
                  : [],
              };
            } catch {
              return {
                ...summary,
                detections: [],
              };
            }
          })
        );

        if (!cancelled) {
          setInspections(detailedInspections);
        }
      } catch (error) {
        if (!cancelled) {
          setApiError(
            error instanceof Error
              ? error.message
              : "Could not connect to the backend API."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadInspections();

    return () => {
      cancelled = true;
    };
  }, []);

  // ------------------------------------------------
  // LOAD MLFLOW MONITORING
  // ------------------------------------------------

  useEffect(() => {
    let cancelled = false;

    async function loadMonitoring() {
      try {
        setMonitoringLoading(true);
        setMonitoringError("");

        const response = await fetch(
          `${API_URL}/monitoring/inference`,
          { cache: "no-store" }
        );

        if (!response.ok) {
          throw new Error(
            "Could not load MLflow monitoring data. Check that MLflow is running."
          );
        }

        const data: MonitoringData = await response.json();

        if (
          typeof data.total_runs !== "number" ||
          !Array.isArray(data.recent_runs) ||
          !data.class_distribution
        ) {
          throw new Error("The monitoring API returned an invalid response.");
        }

        if (!cancelled) {
          setMonitoring(data);
        }
      } catch (error) {
        if (!cancelled) {
          setMonitoringError(
            error instanceof Error
              ? error.message
              : "Could not connect to MLflow monitoring."
          );
        }
      } finally {
        if (!cancelled) {
          setMonitoringLoading(false);
        }
      }
    }

    void loadMonitoring();

    return () => {
      cancelled = true;
    };
  }, []);

  // ------------------------------------------------
  // INSPECTION ANALYTICS
  // ------------------------------------------------

  const analytics = useMemo(() => {
    const classCounts: Record<string, number> = {};

    DAMAGE_CLASSES.forEach((className) => {
      classCounts[className] = 0;
    });

    let totalDetections = 0;

    inspections.forEach((inspection) => {
      totalDetections +=
        typeof inspection.detection_count === "number"
          ? inspection.detection_count
          : inspection.detections.length;

      inspection.detections.forEach((detection) => {
        const className = detection.class_name?.toLowerCase();

        if (className && className in classCounts) {
          classCounts[className] += 1;
        }
      });
    });

    const highPriority = inspections.filter(
      (inspection) => inspection.priority?.toLowerCase() === "high"
    ).length;

    const mediumPriority = inspections.filter(
      (inspection) => inspection.priority?.toLowerCase() === "medium"
    ).length;

    const lowPriority = inspections.filter(
      (inspection) => inspection.priority?.toLowerCase() === "low"
    ).length;

    const mostCommonClass = Object.entries(classCounts).sort(
      (a, b) => b[1] - a[1]
    )[0];

    return {
      totalInspections: inspections.length,
      totalDetections,
      highPriority,
      mediumPriority,
      lowPriority,
      classCounts,
      mostCommonClass:
        mostCommonClass && mostCommonClass[1] > 0
          ? mostCommonClass[0]
          : "No detections yet",
      mostCommonCount:
        mostCommonClass && mostCommonClass[1] > 0
          ? mostCommonClass[1]
          : 0,
    };
  }, [inspections]);

  const recentInspections = inspections.slice(0, 5);

  const maxDamageCount = Math.max(
    0,
    ...Object.values(analytics.classCounts)
  );

  const maxPriorityCount = Math.max(
    analytics.highPriority,
    analytics.mediumPriority,
    analytics.lowPriority,
    0
  );

  // ------------------------------------------------
  // MONITORING HELPERS
  // ------------------------------------------------

  const monitoringRuns = monitoring?.recent_runs ?? [];

  const latestRuns = monitoringRuns.slice(0, 10);

  const monitoringClasses = DAMAGE_CLASSES.map((className) => ({
    name: className,
    count: monitoring?.class_distribution?.[className] ?? 0,
  }));

  const maxMonitoringClassCount = Math.max(
    0,
    ...monitoringClasses.map((item) => item.count)
  );

  const latencyRuns = [...monitoringRuns]
    .filter(
      (run) =>
        run.inference_time_ms !== null &&
        Number.isFinite(run.inference_time_ms)
    )
    .reverse();

  const confidenceRuns = [...monitoringRuns]
    .filter(
      (run) =>
        run.total_detections > 0 &&
        Number.isFinite(run.mean_confidence)
    )
    .reverse();

  const maxLatency = Math.max(
    1,
    ...latencyRuns.map((run) => run.inference_time_ms ?? 0)
  );

  // ------------------------------------------------
  // RENDER
  // ------------------------------------------------

  return (
    <main className="min-h-screen bg-[#f6f7f9] text-slate-900">
      <div className="flex min-h-screen">

        {/* SIDEBAR */}
        <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white p-5 md:flex md:flex-col">
          <div className="flex items-center gap-3 px-2 py-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-slate-900 text-white">
              <ShieldCheck className="size-5" />
            </div>

            <div>
              <p className="text-lg font-bold tracking-tight">
                RoadSight AI
              </p>

              <p className="text-xs text-slate-500">
                Road intelligence
              </p>
            </div>
          </div>

          <p className="mb-3 mt-10 px-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
            Workspace
          </p>

          <nav className="space-y-1">
            {navigation.map((item) => {
              const Icon = item.icon;

              return (
                <Link
                  key={item.label}
                  href={item.href}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                    item.label === "Overview"
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  <Icon className="size-4" />
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="mt-auto rounded-2xl bg-slate-50 p-4">
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
              {apiError ? (
                <AlertTriangle className="size-4 text-amber-600" />
              ) : (
                <CheckCircle2 className="size-4 text-emerald-600" />
              )}

              System status
            </div>

            <p className="text-xs leading-5 text-slate-500">
              {apiError
                ? "Backend API is not reachable. Start FastAPI to load dashboard data."
                : "Dashboard connected to the inspection history API."}
            </p>
          </div>
        </aside>

        {/* MAIN CONTENT */}
        <section className="min-w-0 flex-1">

          {/* HEADER */}
          <header className="flex h-20 items-center justify-between border-b border-slate-200 bg-white px-6 md:px-10">
            <div>
              <p className="text-sm text-slate-500">
                Workspace / Overview
              </p>

              <h1 className="text-xl font-semibold tracking-tight">
                Road condition dashboard
              </h1>
            </div>

            <Badge
              variant="secondary"
              className="gap-2 rounded-full px-3 py-1.5"
            >
              <span
                className={`size-2 rounded-full ${
                  apiError ? "bg-amber-500" : "bg-emerald-500"
                }`}
              />

              {apiError ? "API disconnected" : "API connected"}
            </Badge>
          </header>

          <div className="mx-auto max-w-7xl space-y-8 p-6 md:p-10">

            {/* PAGE INTRODUCTION */}
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <p className="text-sm font-medium text-slate-500">
                  Road Operations
                </p>

                <h2 className="mt-2 text-3xl font-semibold tracking-tight">
                  Dashboard overview
                </h2>

                <p className="mt-2 text-slate-500">
                  Monitor detected road damage and review maintenance
                  priority estimates.
                </p>
              </div>

              <Link
                href="/inspections"
                className={linkButtonClass}
              >
                <Upload className="size-4" />
                New inspection
              </Link>
            </div>

            {/* API ERROR */}
            {apiError && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                {apiError}

                <p className="mt-1 text-xs">
                  Make sure the backend is running at {API_URL}.
                </p>
              </div>
            )}

            {/* INSPECTION SUMMARY CARDS */}
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">

              <Card className="rounded-2xl border-slate-200 shadow-sm">
                <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-3">
                  <div>
                    <CardDescription>Road inspections</CardDescription>

                    <CardTitle className="mt-2 text-3xl font-semibold">
                      {loading ? "—" : analytics.totalInspections}
                    </CardTitle>
                  </div>

                  <Camera className="size-5 text-slate-600" />
                </CardHeader>

                <CardContent>
                  <p className="text-sm font-medium text-slate-600">
                    Saved in database
                  </p>

                  <p className="mt-1 text-xs text-slate-500">
                    Total image inspections recorded
                  </p>
                </CardContent>
              </Card>

              <Card className="rounded-2xl border-slate-200 shadow-sm">
                <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-3">
                  <div>
                    <CardDescription>Damage detected</CardDescription>

                    <CardTitle className="mt-2 text-3xl font-semibold">
                      {loading ? "—" : analytics.totalDetections}
                    </CardTitle>
                  </div>

                  <AlertTriangle className="size-5 text-slate-600" />
                </CardHeader>

                <CardContent>
                  <p className="text-sm font-medium text-slate-600">
                    YOLO detections
                  </p>

                  <p className="mt-1 text-xs text-slate-500">
                    Total detected damage instances
                  </p>
                </CardContent>
              </Card>

              <Card className="rounded-2xl border-slate-200 shadow-sm">
                <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-3">
                  <div>
                    <CardDescription>High priority</CardDescription>

                    <CardTitle className="mt-2 text-3xl font-semibold">
                      {loading ? "—" : analytics.highPriority}
                    </CardTitle>
                  </div>

                  <ShieldCheck className="size-5 text-slate-600" />
                </CardHeader>

                <CardContent>
                  <p className="text-sm font-medium text-red-600">
                    Requires review
                  </p>

                  <p className="mt-1 text-xs text-slate-500">
                    Exploratory priority estimates
                  </p>
                </CardContent>
              </Card>

            </div>

            {/* ------------------------------------------------
                MLFLOW MODEL MONITORING
            ------------------------------------------------ */}

            <div className="space-y-5">

              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
                <div>
                  <p className="text-sm font-medium text-blue-700">
                    YOLO26s · MLflow
                  </p>

                  <h2 className="mt-1 text-2xl font-semibold tracking-tight">
                    Model inference monitoring
                  </h2>

                  <p className="mt-1 text-sm text-slate-500">
                    Runtime monitoring of saved inference runs.
                  </p>
                </div>

                <Badge variant="secondary">
                  {monitoringLoading
                    ? "Loading monitoring"
                    : monitoring
                      ? "Monitoring connected"
                      : "Monitoring unavailable"}
                </Badge>
              </div>

              {monitoringError && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                  <div className="flex items-center gap-2 font-medium">
                    <AlertTriangle className="size-4" />
                    MLflow monitoring unavailable
                  </div>

                  <p className="mt-1">{monitoringError}</p>

                  <p className="mt-2 text-xs">
                    Check the MLflow server on port 5000 and the FastAPI
                    monitoring endpoint.
                  </p>
                </div>
              )}

              {/* MONITORING SUMMARY */}
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">

                <Card className="rounded-2xl border-slate-200 shadow-sm">
                  <CardContent className="p-5">
                    <div className="flex items-center justify-between">
                      <p className="text-sm text-slate-500">
                        Total inference runs
                      </p>

                      <Activity className="size-5 text-slate-500" />
                    </div>

                    <p className="mt-3 text-3xl font-semibold">
                      {monitoringLoading
                        ? "—"
                        : monitoring?.total_runs ?? 0}
                    </p>

                    <p className="mt-1 text-xs text-slate-500">
                      Recorded MLflow runs
                    </p>
                  </CardContent>
                </Card>

                <Card className="rounded-2xl border-slate-200 shadow-sm">
                  <CardContent className="p-5">
                    <div className="flex items-center justify-between">
                      <p className="text-sm text-slate-500">
                        Successful runs
                      </p>

                      <CheckCircle2 className="size-5 text-emerald-600" />
                    </div>

                    <p className="mt-3 text-3xl font-semibold">
                      {monitoringLoading
                        ? "—"
                        : monitoring?.successful_runs ?? 0}
                    </p>

                    <p className="mt-1 text-xs text-slate-500">
                      MLflow runs marked FINISHED
                    </p>
                  </CardContent>
                </Card>

                <Card className="rounded-2xl border-slate-200 shadow-sm">
                  <CardContent className="p-5">
                    <div className="flex items-center justify-between">
                      <p className="text-sm text-slate-500">
                        Failed logging runs
                      </p>

                      <XCircle className="size-5 text-red-600" />
                    </div>

                    <p className="mt-3 text-3xl font-semibold">
                      {monitoringLoading
                        ? "—"
                        : monitoring?.failed_runs ?? 0}
                    </p>

                    <p className="mt-1 text-xs text-slate-500">
                      Historical MLflow failures
                    </p>
                  </CardContent>
                </Card>

                <Card className="rounded-2xl border-slate-200 shadow-sm">
                  <CardContent className="p-5">
                    <div className="flex items-center justify-between">
                      <p className="text-sm text-slate-500">
                        Average inference time
                      </p>

                      <Timer className="size-5 text-slate-500" />
                    </div>

                    <p className="mt-3 text-3xl font-semibold">
                      {monitoringLoading
                        ? "—"
                        : `${formatNumber(
                            monitoring?.average_inference_time_ms,
                            2
                          )} ms`}
                    </p>

                    <p className="mt-1 text-xs text-slate-500">
                      Average recorded latency
                    </p>
                  </CardContent>
                </Card>

              </div>

              {/* CLASS DISTRIBUTION AND PERFORMANCE */}
              <div className="grid gap-6 xl:grid-cols-2">

                <Card className="rounded-2xl border-slate-200 shadow-sm">
                  <CardHeader>
                    <CardTitle>MLflow damage-class distribution</CardTitle>

                    <CardDescription>
                      Detection counts recorded in successful inference runs.
                    </CardDescription>
                  </CardHeader>

                  <CardContent className="space-y-5">
                    {monitoringClasses.map((item) => (
                      <DistributionBar
                        key={item.name}
                        label={item.name}
                        count={
                          monitoringLoading ? 0 : item.count
                        }
                        maxCount={maxMonitoringClassCount}
                        colorClass={
                          CLASS_COLORS[item.name] ?? "bg-blue-600"
                        }
                      />
                    ))}

                    {!monitoringLoading &&
                      monitoring &&
                      monitoring.total_detections === 0 && (
                        <p className="text-xs text-slate-500">
                          No detections have been recorded in MLflow yet.
                        </p>
                      )}
                  </CardContent>
                </Card>

                <Card className="rounded-2xl border-slate-200 shadow-sm">
                  <CardHeader>
                    <CardTitle>Inference performance</CardTitle>

                    <CardDescription>
                      Runtime metrics collected by the monitoring experiment.
                    </CardDescription>
                  </CardHeader>

                  <CardContent className="space-y-5">

                    <div className="flex items-center justify-between rounded-xl bg-slate-50 p-4">
                      <div>
                        <p className="text-sm font-medium">
                          Average confidence
                        </p>

                        <p className="mt-1 text-xs text-slate-500">
                          Runs containing detections
                        </p>
                      </div>

                      <p className="text-2xl font-semibold tabular-nums">
                        {monitoringLoading
                          ? "—"
                          : monitoring
                            ? `${formatNumber(
                                monitoring.average_confidence * 100,
                                2
                              )}%`
                            : "—"}
                      </p>
                    </div>

                    <div className="flex items-center justify-between rounded-xl bg-slate-50 p-4">
                      <div>
                        <p className="text-sm font-medium">
                          Total detections
                        </p>

                        <p className="mt-1 text-xs text-slate-500">
                          Logged by inference runs
                        </p>
                      </div>

                      <p className="text-2xl font-semibold tabular-nums">
                        {monitoringLoading
                          ? "—"
                          : monitoring?.total_detections ?? 0}
                      </p>
                    </div>

                    <div className="flex items-center justify-between rounded-xl bg-slate-50 p-4">
                      <div>
                        <p className="text-sm font-medium">
                          Other run statuses
                        </p>

                        <p className="mt-1 text-xs text-slate-500">
                          Neither FINISHED nor FAILED
                        </p>
                      </div>

                      <p className="text-2xl font-semibold tabular-nums">
                        {monitoringLoading
                          ? "—"
                          : monitoring?.other_runs ?? 0}
                      </p>
                    </div>

                    <Separator />

                    <p className="text-xs leading-5 text-slate-500">
                      Confidence is the model's prediction confidence, not
                      measured accuracy. Average confidence is calculated
                      over runs containing detections and should not be
                      interpreted as validation accuracy.
                    </p>

                    <p className="text-xs leading-5 text-slate-500">
                      Historical failed MLflow runs represent logging
                      failures. They do not necessarily indicate failed
                      road inspections.
                    </p>

                  </CardContent>
                </Card>

              </div>

              {/* INFERENCE LATENCY TREND */}
              <Card className="rounded-2xl border-slate-200 shadow-sm">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <TrendingUp className="size-5" />
                    Inference latency trend
                  </CardTitle>

                  <CardDescription>
                    Recorded inference time in milliseconds, from older
                    runs to newer runs.
                  </CardDescription>
                </CardHeader>

                <CardContent>
                  {monitoringLoading ? (
                    <p className="py-8 text-center text-sm text-slate-500">
                      Loading latency data...
                    </p>
                  ) : latencyRuns.length === 0 ? (
                    <p className="py-8 text-center text-sm text-slate-500">
                      No latency measurements are available.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {latencyRuns.map((run, index) => {
                        const latency = run.inference_time_ms ?? 0;

                        return (
                          <div
                            key={run.run_id}
                            className="grid grid-cols-[90px_1fr_95px] items-center gap-3 text-xs"
                          >
                            <span className="truncate text-slate-500">
                              {run.inspection_id
                                ? `Inspection ${run.inspection_id}`
                                : `Run ${index + 1}`}
                            </span>

                            <div className="h-3 overflow-hidden rounded-full bg-slate-100">
                              <div
                                className="h-full rounded-full bg-blue-600"
                                style={{
                                  width: `${Math.min(
                                    100,
                                    (latency / maxLatency) * 100
                                  )}%`,
                                }}
                              />
                            </div>

                            <span className="text-right font-medium tabular-nums">
                              {formatNumber(latency, 1)} ms
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* CONFIDENCE TREND */}
              <Card className="rounded-2xl border-slate-200 shadow-sm">
                <CardHeader>
                  <CardTitle>Detection confidence trend</CardTitle>

                  <CardDescription>
                    Mean detection confidence per run, excluding runs with
                    no detections.
                  </CardDescription>
                </CardHeader>

                <CardContent>
                  {monitoringLoading ? (
                    <p className="py-8 text-center text-sm text-slate-500">
                      Loading confidence data...
                    </p>
                  ) : confidenceRuns.length === 0 ? (
                    <p className="py-8 text-center text-sm text-slate-500">
                      No detection confidence measurements are available.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {confidenceRuns.map((run, index) => {
                        const confidence = Math.max(
                          0,
                          Math.min(1, run.mean_confidence)
                        );

                        return (
                          <div
                            key={run.run_id}
                            className="grid grid-cols-[90px_1fr_65px] items-center gap-3 text-xs"
                          >
                            <span className="truncate text-slate-500">
                              {run.inspection_id
                                ? `Inspection ${run.inspection_id}`
                                : `Run ${index + 1}`}
                            </span>

                            <div className="h-3 overflow-hidden rounded-full bg-slate-100">
                              <div
                                className="h-full rounded-full bg-emerald-600"
                                style={{
                                  width: `${confidence * 100}%`,
                                }}
                              />
                            </div>

                            <span className="text-right font-medium tabular-nums">
                              {(confidence * 100).toFixed(1)}%
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* RECENT MLFLOW RUNS */}
              <Card className="rounded-2xl border-slate-200 shadow-sm">
                <CardHeader>
                  <CardTitle>Recent inference runs</CardTitle>

                  <CardDescription>
                    Latest records retrieved from the MLflow inference
                    monitoring experiment.
                  </CardDescription>
                </CardHeader>

                <CardContent>
                  {monitoringLoading ? (
                    <p className="py-8 text-center text-sm text-slate-500">
                      Loading inference history...
                    </p>
                  ) : latestRuns.length === 0 ? (
                    <p className="py-8 text-center text-sm text-slate-500">
                      No MLflow inference runs have been recorded yet.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {latestRuns.map((run) => (
                        <div
                          key={run.run_id}
                          className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold">
                              {run.run_name || "Inference run"}
                            </p>

                            <p className="mt-1 text-xs text-slate-500">
                              {run.inspection_id
                                ? `Inspection #${run.inspection_id}`
                                : "Inspection ID unavailable"}
                            </p>

                            <p className="mt-1 text-xs text-slate-500">
                              {formatDate(run.start_time)}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-3">
                            <span className="text-xs text-slate-500">
                              {run.total_detections} detections
                            </span>

                            <span className="text-xs text-slate-500">
                              {run.inference_time_ms !== null
                                ? `${formatNumber(
                                    run.inference_time_ms,
                                    1
                                  )} ms`
                                : "No latency"}
                            </span>

                            <Badge
                              className={statusClass(run.status)}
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

              <p className="text-xs text-slate-400">
                MLflow experiment:{" "}
                {monitoring?.experiment_name ??
                  "RoadSight AI - Inference Monitoring"}
              </p>

            </div>

            {/* ------------------------------------------------
                EXISTING INSPECTION ANALYTICS
            ------------------------------------------------ */}

            <div className="grid gap-6 xl:grid-cols-2">

              <Card className="rounded-2xl border-slate-200 shadow-sm">
                <CardHeader>
                  <CardTitle>Damage-class distribution</CardTitle>

                  <CardDescription>
                    Total detected instances by damage category.
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-5">
                  {DAMAGE_CLASSES.map((className) => (
                    <DistributionBar
                      key={className}
                      label={className}
                      count={
                        loading ? 0 : analytics.classCounts[className]
                      }
                      maxCount={maxDamageCount}
                      colorClass="bg-blue-600"
                    />
                  ))}

                  {!loading && analytics.totalDetections === 0 && (
                    <p className="pt-2 text-xs text-slate-500">
                      No damage detections have been recorded yet.
                    </p>
                  )}
                </CardContent>
              </Card>

              <Card className="rounded-2xl border-slate-200 shadow-sm">
                <CardHeader>
                  <CardTitle>Priority distribution</CardTitle>

                  <CardDescription>
                    Inspections grouped by model priority estimate.
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-5">
                  <DistributionBar
                    label="High"
                    count={loading ? 0 : analytics.highPriority}
                    maxCount={maxPriorityCount}
                    colorClass="bg-red-500"
                  />

                  <DistributionBar
                    label="Medium"
                    count={loading ? 0 : analytics.mediumPriority}
                    maxCount={maxPriorityCount}
                    colorClass="bg-amber-500"
                  />

                  <DistributionBar
                    label="Low"
                    count={loading ? 0 : analytics.lowPriority}
                    maxCount={maxPriorityCount}
                    colorClass="bg-emerald-500"
                  />

                  <Separator />

                  <p className="text-xs leading-5 text-slate-500">
                    Priority values are exploratory model estimates and
                    should be reviewed by maintenance personnel.
                  </p>
                </CardContent>
              </Card>

            </div>

            {/* INSPECTION INSIGHTS AND RECENT RECORDS */}
            <div className="grid gap-6 xl:grid-cols-[1fr_1.5fr]">

              <Card className="rounded-2xl border-slate-200 shadow-sm">
                <CardHeader>
                  <CardTitle>Inspection insights</CardTitle>

                  <CardDescription>
                    Summary of saved inspection results.
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-4">

                  <div className="rounded-xl bg-blue-50 p-4">
                    <p className="text-xs font-medium text-blue-700">
                      Most detected damage
                    </p>

                    <p className="mt-2 text-lg font-semibold capitalize text-slate-900">
                      {loading
                        ? "Loading..."
                        : analytics.mostCommonClass}
                    </p>

                    <p className="mt-1 text-sm text-slate-600">
                      {loading ? "—" : analytics.mostCommonCount} detections
                    </p>
                  </div>

                  <div className="flex items-center justify-between rounded-xl bg-slate-50 p-4">
                    <div>
                      <p className="text-sm font-medium">
                        Average detections per inspection
                      </p>

                      <p className="mt-1 text-xs text-slate-500">
                        Across saved records
                      </p>
                    </div>

                    <p className="text-xl font-semibold tabular-nums">
                      {loading || analytics.totalInspections === 0
                        ? "0.0"
                        : (
                            analytics.totalDetections /
                            analytics.totalInspections
                          ).toFixed(1)}
                    </p>
                  </div>

                  <div className="flex items-center justify-between rounded-xl bg-slate-50 p-4">
                    <div>
                      <p className="text-sm font-medium">
                        Inspections with detections
                      </p>

                      <p className="mt-1 text-xs text-slate-500">
                        At least one detected defect
                      </p>
                    </div>

                    <p className="text-xl font-semibold tabular-nums">
                      {loading
                        ? "—"
                        : inspections.filter(
                            (inspection) =>
                              (inspection.detection_count ?? 0) > 0
                          ).length}
                    </p>
                  </div>

                </CardContent>
              </Card>

              {/* RECENT INSPECTIONS */}
              <Card className="rounded-2xl border-slate-200 shadow-sm">
                <CardHeader>
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <CardTitle>Recent inspections</CardTitle>

                      <CardDescription>
                        Latest saved road assessment activity.
                      </CardDescription>
                    </div>

                    <Link
                      href="/history"
                      className={outlineLinkClass}
                    >
                      View history
                    </Link>
                  </div>
                </CardHeader>

                <CardContent>
                  {loading ? (
                    <p className="py-8 text-center text-sm text-slate-500">
                      Loading inspection records...
                    </p>
                  ) : recentInspections.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center">
                      <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-xl bg-slate-100">
                        <Camera className="size-5 text-slate-500" />
                      </div>

                      <p className="font-medium">
                        No inspections recorded yet
                      </p>

                      <p className="mt-1 text-sm text-slate-500">
                        Upload a road image to create your first inspection.
                      </p>

                      <Link
                        href="/inspections"
                        className={`${linkButtonClass} mt-4`}
                      >
                        Start inspection
                      </Link>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {recentInspections.map((inspection) => (
                        <Link
                          key={inspection.id}
                          href={`/history/${inspection.id}`}
                          className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 transition hover:bg-slate-50"
                        >
                          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-slate-100">
                            <Camera className="size-4 text-slate-600" />
                          </div>

                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium">
                              {inspection.filename}
                            </p>

                            <p className="mt-1 text-xs text-slate-500">
                              {formatDate(inspection.created_at)}
                            </p>

                            <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                              <Clock className="size-3" />
                              {inspection.detection_count ?? 0} detections
                            </p>
                          </div>

                          <Badge
                            className={priorityClass(inspection.priority)}
                          >
                            {inspection.priority ?? "Unknown"}
                          </Badge>

                          <ChevronRight className="size-4 shrink-0 text-slate-400" />
                        </Link>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>

            </div>

            <p className="text-center text-xs text-slate-400">
              RoadSight AI · Computer vision for smarter road maintenance
            </p>

          </div>
        </section>
      </div>
    </main>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Camera,
  Clock3,
  FileSearch,
  RefreshCw,
  Search,
  ShieldAlert,
} from "lucide-react";

import AppShell from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

const API_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000"
).replace(/\/+$/, "");

type Inspection = {
  id: number;
  filename: string;
  created_at: string;
  detections?: {
    class_name: string;
    confidence: number;
  }[];
  detection_count?: number;
  priority?: string | null;
};

type Filter = "All" | "High" | "Medium" | "Low";

function priorityStyle(priority?: string | null) {
  switch (priority?.toLowerCase()) {
    case "high":
      return "border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-400";
    case "medium":
      return "border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-400";
    case "low":
      return "border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400";
    default:
      return "border-border bg-muted text-muted-foreground";
  }
}

export default function HistoryPage() {
  const [inspections, setInspections] = useState<Inspection[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("All");

  const loadHistory = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);

    setError("");

    try {
      const response = await fetch(`${API_URL}/inspections`, {
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error("Unable to load inspection history.");
      }

      const data = await response.json();

      if (!Array.isArray(data)) {
        throw new Error("The API returned an unexpected history response.");
      }

      setInspections(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not connect to the backend."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function fetchInitialHistory() {
      try {
        const response = await fetch(`${API_URL}/inspections`, {
          cache: "no-store",
        });

        if (!response.ok) {
          throw new Error("Unable to load inspection history.");
        }

        const data = await response.json();

        if (!Array.isArray(data)) {
          throw new Error("The API returned an unexpected history response.");
        }

        if (!cancelled) {
          setInspections(data);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Could not connect to the backend."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void fetchInitialHistory();

    return () => {
      cancelled = true;
    };
  }, []);

  const filteredInspections = useMemo(() => {
    const query = search.trim().toLowerCase();

    return inspections.filter((item) => {
      const matchesSearch =
        !query ||
        item.filename?.toLowerCase().includes(query) ||
        String(item.id).includes(query);

      const matchesPriority =
        filter === "All" ||
        item.priority?.toLowerCase() === filter.toLowerCase();

      return matchesSearch && matchesPriority;
    });
  }, [inspections, search, filter]);

  const highCount = inspections.filter(
    (item) => item.priority?.toLowerCase() === "high"
  ).length;

  const totalDetections = inspections.reduce(
    (sum, item) =>
      sum + (item.detection_count ?? item.detections?.length ?? 0),
    0
  );

  return (
    <AppShell>
      <div className="mx-auto max-w-[1450px] space-y-8">

        {/* Page heading */}
        <section className="animate-slide-up space-y-5">
          <Link
            href="/dashboard"
            className="group inline-flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-semibold text-muted-foreground shadow-sm transition-all hover:-translate-x-0.5 hover:border-primary/40 hover:text-primary"
          >
            <ArrowLeft className="size-4 transition-transform group-hover:-translate-x-1" />
            Back to Dashboard
          </Link>

          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-primary">
                <span className="size-2 rounded-full bg-primary" />
                Inspection records
              </div>

              <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
                Inspection history
              </h1>

              <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
                Review previously analyzed road images, detected damage and
                estimated maintenance priorities.
              </p>
            </div>

            <Button
              variant="outline"
              onClick={() => void loadHistory(true)}
              disabled={loading || refreshing}
              className="gap-2"
            >
              <RefreshCw
                className={`size-4 ${refreshing ? "animate-spin" : ""}`}
              />
              Refresh records
            </Button>
          </div>
        </section>

        {/* Summary cards */}
        <section className="grid gap-4 sm:grid-cols-3">
          <Card className="dashboard-card">
            <CardContent className="flex items-center gap-4 p-5">
              <div className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Camera className="size-5" />
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  Total inspections
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums">
                  {loading ? "—" : inspections.length}
                </p>
              </div>
            </CardContent>
          </Card>

          <Card className="dashboard-card">
            <CardContent className="flex items-center gap-4 p-5">
              <div className="flex size-11 items-center justify-center rounded-xl bg-rose-500/10 text-rose-500">
                <ShieldAlert className="size-5" />
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  High-priority records
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums">
                  {loading ? "—" : highCount}
                </p>
              </div>
            </CardContent>
          </Card>

          <Card className="dashboard-card">
            <CardContent className="flex items-center gap-4 p-5">
              <div className="flex size-11 items-center justify-center rounded-xl bg-violet-500/10 text-violet-500">
                <Activity className="size-5" />
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  Total detections
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums">
                  {loading ? "—" : totalDetections}
                </p>
              </div>
            </CardContent>
          </Card>
        </section>

        {/* History list */}
        <Card className="dashboard-card overflow-hidden">
          <div className="flex flex-col gap-4 border-b border-border/70 p-5 sm:p-6">
            <div>
              <h2 className="font-bold">Saved inspections</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Select a record to view its complete analysis.
              </p>
            </div>

            <div className="flex flex-col gap-3 md:flex-row">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search filename or inspection ID..."
                  className="h-11 w-full rounded-xl border border-input bg-background pl-10 pr-4 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                {(["All", "High", "Medium", "Low"] as Filter[]).map(
                  (option) => (
                    <button
                      key={option}
                      type="button"
                      onClick={() => setFilter(option)}
                      className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all ${
                        filter === option
                          ? "border-primary bg-primary text-primary-foreground shadow-sm"
                          : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground"
                      }`}
                    >
                      {option}
                    </button>
                  )
                )}
              </div>
            </div>
          </div>

          <CardContent className="p-0">
            {loading && (
              <div className="space-y-3 p-6">
                {[1, 2, 3].map((item) => (
                  <div
                    key={item}
                    className="h-20 animate-pulse rounded-xl bg-muted"
                  />
                ))}
                <p className="text-center text-xs text-muted-foreground">
                  Loading inspection records...
                </p>
              </div>
            )}

            {!loading && error && (
              <div className="m-5 flex flex-col items-center rounded-2xl border border-rose-500/20 bg-rose-500/5 p-8 text-center">
                <ShieldAlert className="size-8 text-rose-500" />
                <p className="mt-3 font-semibold">Unable to load history</p>
                <p className="mt-1 text-sm text-muted-foreground">{error}</p>
                <Button
                  className="mt-4 gap-2"
                  variant="outline"
                  onClick={() => void loadHistory(true)}
                >
                  <RefreshCw className="size-4" />
                  Try again
                </Button>
              </div>
            )}

            {!loading && !error && filteredInspections.length === 0 && (
              <div className="flex flex-col items-center px-5 py-16 text-center">
                <div className="flex size-16 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
                  <FileSearch className="size-8" />
                </div>

                <h3 className="mt-4 font-bold">
                  {inspections.length === 0
                    ? "No inspections yet"
                    : "No matching inspections"}
                </h3>

                <p className="mt-2 max-w-sm text-sm text-muted-foreground">
                  {inspections.length === 0
                    ? "Analyze a road image to create your first saved inspection."
                    : "Try a different search term or priority filter."}
                </p>

                {inspections.length === 0 && (
                  <Link
                    href="/inspections"
                    className="mt-5 inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition hover:opacity-90"
                  >
                    Start an inspection
                    <ArrowRight className="size-4" />
                  </Link>
                )}
              </div>
            )}

            {!loading && !error && filteredInspections.length > 0 && (
              <div className="divide-y divide-border/70">
                {filteredInspections.map((inspection, index) => {
                  const detections =
                    inspection.detection_count ??
                    inspection.detections?.length ??
                    0;

                  return (
                    <Link
                      key={inspection.id}
                      href={`/history/${inspection.id}`}
                      className="group flex flex-col gap-4 p-5 transition-colors hover:bg-muted/35 sm:flex-row sm:items-center sm:px-6"
                      style={{ animationDelay: `${index * 35}ms` }}
                    >
                      <div className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-border bg-muted/60 text-muted-foreground transition-all group-hover:border-primary/30 group-hover:bg-primary/10 group-hover:text-primary">
                        <Camera className="size-5" />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="max-w-full truncate text-sm font-bold group-hover:text-primary">
                            {inspection.filename || `Inspection #${inspection.id}`}
                          </h3>
                          <span className="text-[10px] font-medium text-muted-foreground">
                            ID #{inspection.id}
                          </span>
                        </div>

                        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1.5">
                            <Activity className="size-3.5" />
                            {detections} detections
                          </span>

                          <span className="inline-flex items-center gap-1.5">
                            <CalendarDays className="size-3.5" />
                            {inspection.created_at &&
                            !Number.isNaN(Date.parse(inspection.created_at))
                              ? new Date(inspection.created_at).toLocaleDateString()
                              : "Date unavailable"}
                          </span>

                          <span className="inline-flex items-center gap-1.5">
                            <Clock3 className="size-3.5" />
                            {inspection.created_at &&
                            !Number.isNaN(Date.parse(inspection.created_at))
                              ? new Date(inspection.created_at).toLocaleTimeString()
                              : ""}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-3 sm:justify-end">
                        <Badge
                          variant="outline"
                          className={`rounded-full px-3 py-1 ${priorityStyle(inspection.priority)}`}
                        >
                          {inspection.priority ?? "Not available"} priority
                        </Badge>

                        <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-1 group-hover:text-primary" />
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <p className="border-t border-border/70 pt-5 text-center text-[11px] text-muted-foreground">
          RoadSight AI · Inspection records are retrieved from your existing backend database.
        </p>
      </div>
    </AppShell>
  );
}

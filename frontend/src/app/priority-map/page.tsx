
"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  MapPin,
  RefreshCw,
  Search,
} from "lucide-react";

import AppShell from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

import type { MapInspection } from "@/components/priority-map-view";

const PriorityMapView = dynamic(
  () => import("@/components/priority-map-view"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[570px] items-center justify-center rounded-2xl border border-border bg-muted/30 text-sm text-muted-foreground">
        Loading geographic map...
      </div>
    ),
  }
);

const API_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000"
).replace(/\/+$/, "");

type InspectionSummary = {
  id: number;
  filename: string;
  created_at: string;
  detection_count: number;
  priority: string | null;
  latitude: number | null;
  longitude: number | null;
};

type InspectionDetail = {
  detections?: {
    class_name: string;
    confidence: number;
  }[];
};

type Filter = "All" | "High" | "Medium" | "Low";

const DAMAGE_CLASSES = [
  "longitudinal crack",
  "transverse crack",
  "alligator crack",
  "pothole",
];

const DAMAGE_COLORS: Record<string, string> = {
  "longitudinal crack": "#3b82f6",
  "transverse crack": "#a78bfa",
  "alligator crack": "#f59e0b",
  pothole: "#f43f5e",
};

function getDominantDamage(
  detections: MapInspection["detections"]
) {
  if (!detections.length) return "unknown";

  const counts: Record<string, number> = {};

  detections.forEach((detection) => {
    const name = detection.class_name.toLowerCase();
    counts[name] = (counts[name] ?? 0) + 1;
  });

  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
}

export default function PriorityMapPage() {
  const [inspections, setInspections] = useState<MapInspection[]>([]);
  const [unlocatedCount, setUnlocatedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("All");
  const [search, setSearch] = useState("");
  const [damageFilter, setDamageFilter] = useState("All");

  const loadInspections = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 12000);

    try {
      const response = await fetch(`${API_URL}/inspections`, {
        cache: "no-store",
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error("Unable to load inspection records.");
      }

      const summaries: InspectionSummary[] = await response.json();

      if (!Array.isArray(summaries)) {
        throw new Error("Unexpected inspection API response.");
      }

      setError("");

      const located = summaries.filter(
        (item) =>
          typeof item.latitude === "number" &&
          typeof item.longitude === "number" &&
          Number.isFinite(item.latitude) &&
          Number.isFinite(item.longitude)
      );

      setUnlocatedCount(summaries.length - located.length);

      const detailed = await Promise.all(
        located.map(async (summary): Promise<MapInspection> => {
          let detections: MapInspection["detections"] = [];

          try {
            const detailResponse = await fetch(
              `${API_URL}/inspections/${summary.id}`,
              { cache: "no-store", signal: controller.signal }
            );

            if (detailResponse.ok) {
              const detail: InspectionDetail =
                await detailResponse.json();

              detections = Array.isArray(detail.detections)
                ? detail.detections
                : [];
            }
          } catch {
            // Keep the map marker, even if a detail request fails.
          }

          return {
            id: summary.id,
            filename: summary.filename,
            created_at: summary.created_at,
            priority: summary.priority,
            detection_count: summary.detection_count ?? detections.length,
            latitude: summary.latitude as number,
            longitude: summary.longitude as number,
            detections,
          };
        })
      );

      setInspections(detailed);
    } catch (err) {
      setError(
        controller.signal.aborted
          ? "Loading map data timed out. Check the FastAPI backend and try again."
          : err instanceof Error
            ? err.message
            : "Could not connect to the backend."
      );
    } finally {
      window.clearTimeout(timeoutId);
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    void Promise.resolve().then(() => {
      if (!cancelled) void loadInspections();
    });

    return () => {
      cancelled = true;
    };
  }, [loadInspections]);

  const highCount = inspections.filter(
    (item) => item.priority?.toLowerCase() === "high"
  ).length;

  const mediumCount = inspections.filter(
    (item) => item.priority?.toLowerCase() === "medium"
  ).length;

  const lowCount = inspections.filter(
    (item) => item.priority?.toLowerCase() === "low"
  ).length;

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();

    return inspections.filter((item) => {
      const matchesPriority =
        filter === "All" ||
        item.priority?.toLowerCase() === filter.toLowerCase();

      const dominantDamage = getDominantDamage(item.detections);

      const matchesDamage =
        damageFilter === "All" ||
        dominantDamage === damageFilter;

      const matchesSearch =
        !query ||
        item.filename.toLowerCase().includes(query) ||
        String(item.id).includes(query);

      return matchesPriority && matchesDamage && matchesSearch;
    });
  }, [inspections, filter, damageFilter, search]);

  const damageCounts = useMemo(() => {
    const counts: Record<string, number> = {};

    DAMAGE_CLASSES.forEach((name) => {
      counts[name] = inspections.reduce(
        (total, item) =>
          total +
          item.detections.filter(
            (detection) => detection.class_name.toLowerCase() === name
          ).length,
        0
      );
    });

    return counts;
  }, [inspections]);

  return (
    <AppShell>
      <div className="mx-auto max-w-[1550px] space-y-7">

        {/* PAGE HEADER */}
        <section className="animate-slide-up space-y-5">
          <Link
            href="/dashboard"
            className="group inline-flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-semibold text-muted-foreground shadow-sm transition hover:-translate-x-0.5 hover:border-primary/40 hover:text-primary"
          >
            <ArrowLeft className="size-4 transition-transform group-hover:-translate-x-1" />
            Back to Dashboard
          </Link>

          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
            <div>
              <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-primary">
                <span className="size-2 rounded-full bg-primary" />
                Geographic intelligence
              </div>

              <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
                Road damage map
              </h1>

              <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
                Explore inspection locations, identify damage categories
                and review maintenance priorities geographically.
              </p>
            </div>

            <Button
              variant="outline"
              onClick={() => void loadInspections(true)}
              disabled={loading || refreshing}
              className="gap-2"
            >
              <RefreshCw
                className={`size-4 ${refreshing ? "animate-spin" : ""}`}
              />
              Refresh locations
            </Button>
          </div>
        </section>

        {/* SUMMARY CARDS */}
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            {
              label: "Mapped inspections",
              value: inspections.length,
              icon: MapPin,
              color: "bg-primary/10 text-primary",
            },
            {
              label: "High priority",
              value: highCount,
              icon: AlertTriangle,
              color: "bg-rose-500/10 text-rose-500",
            },
            {
              label: "Medium priority",
              value: mediumCount,
              icon: Activity,
              color: "bg-amber-500/10 text-amber-500",
            },
            {
              label: "Low priority",
              value: lowCount,
              icon: CheckCircle2,
              color: "bg-emerald-500/10 text-emerald-500",
            },
          ].map((item) => {
            const Icon = item.icon;

            return (
              <Card key={item.label} className="dashboard-card">
                <CardContent className="flex items-center justify-between p-5">
                  <div>
                    <p className="text-xs font-medium text-muted-foreground">
                      {item.label}
                    </p>
                    <p className="mt-2 text-3xl font-bold tabular-nums">
                      {loading ? "—" : item.value}
                    </p>
                  </div>

                  <div className={`flex size-11 items-center justify-center rounded-xl ${item.color}`}>
                    <Icon className="size-5" />
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </section>

        {/* DAMAGE CATEGORY SUMMARY */}
        <Card className="dashboard-card">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              Detected damage categories
            </CardTitle>
            <CardDescription>
              Total detections across GPS-located inspections.
            </CardDescription>
          </CardHeader>

          <CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {DAMAGE_CLASSES.map((category) => (
              <button
                type="button"
                key={category}
                onClick={() =>
                  setDamageFilter(
                    damageFilter === category ? "All" : category
                  )
                }
                className={`flex items-center justify-between rounded-xl border p-4 text-left transition hover:-translate-y-0.5 ${
                  damageFilter === category
                    ? "border-primary bg-primary/5"
                    : "border-border bg-muted/20 hover:border-primary/30"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className="size-3 rounded-full"
                    style={{ backgroundColor: DAMAGE_COLORS[category] }}
                  />
                  <span className="text-xs font-semibold capitalize">
                    {category}
                  </span>
                </div>

                <span className="text-lg font-bold tabular-nums">
                  {loading ? "—" : damageCounts[category]}
                </span>
              </button>
            ))}
          </CardContent>
        </Card>

        {/* MAP SECTION */}
        <Card className="dashboard-card overflow-hidden">
          <CardHeader className="border-b border-border/70 bg-muted/20">
            <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <MapPin className="size-5 text-primary" />
                  Geographic inspection map
                </CardTitle>
                <CardDescription className="mt-1">
                  Numbered markers identify inspection records. Marker
                  colours represent their dominant damage category.
                </CardDescription>
              </div>

              <Badge variant="outline" className="w-fit rounded-full px-3 py-1.5">
                {filtered.length} visible markers
              </Badge>
            </div>
          </CardHeader>

          <CardContent className="space-y-4 p-4 sm:p-6">

            {/* FILTERS */}
            <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto_auto]">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />

                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search inspection ID or filename..."
                  className="h-11 w-full rounded-xl border border-input bg-background pl-10 pr-4 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                {(["All", "High", "Medium", "Low"] as Filter[]).map(
                  (option) => (
                    <button
                      type="button"
                      key={option}
                      onClick={() => setFilter(option)}
                      className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                        filter === option
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground"
                      }`}
                    >
                      {option}
                    </button>
                  )
                )}
              </div>

              <select
                value={damageFilter}
                onChange={(event) => setDamageFilter(event.target.value)}
                className="h-11 rounded-xl border border-input bg-background px-3 text-sm outline-none focus:border-primary"
              >
                <option value="All">All damage types</option>
                {DAMAGE_CLASSES.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            </div>

            {/* MAP */}
            {loading ? (
              <div className="flex h-[570px] items-center justify-center rounded-2xl border border-border bg-muted/30 text-sm text-muted-foreground">
                Loading inspection locations...
              </div>
            ) : error ? (
              <div className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-6 text-center">
                <p className="font-semibold">Unable to load map data</p>
                <p className="mt-2 text-sm text-muted-foreground">{error}</p>
                <Button
                  variant="outline"
                  className="mt-4 gap-2"
                  onClick={() => void loadInspections(true)}
                >
                  <RefreshCw className="size-4" />
                  Retry
                </Button>
              </div>
            ) : (
              <div className="relative overflow-hidden rounded-2xl">
                <PriorityMapView inspections={filtered} />
                {filtered.length === 0 && (
                  <div className="absolute left-3 top-3 z-[500] max-w-sm rounded-xl border border-border bg-background/95 p-4 shadow-lg backdrop-blur">
                    <p className="text-sm font-bold">
                      {inspections.length === 0
                        ? "Map ready · no GPS inspections yet"
                        : "No matching inspection markers"}
                    </p>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">
                      {inspections.length === 0
                        ? "The map is centered on India. Capture GPS during an inspection to add a damage marker."
                        : "Change the priority, damage category or search filters."}
                    </p>
                    {inspections.length === 0 && (
                      <Link
                        href="/inspections"
                        className="mt-3 inline-flex items-center gap-2 text-xs font-semibold text-primary hover:underline"
                      >
                        <Camera className="size-4" />
                        Create GPS inspection
                      </Link>
                    )}
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* RECORDS WITHOUT LOCATION */}
        {unlocatedCount > 0 && (
          <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-500" />
              <div>
                <p className="text-sm font-semibold">
                  {unlocatedCount} inspection record(s) have no GPS coordinates
                </p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                  These older inspections are preserved in history but
                  cannot be placed on the geographic map.
                </p>
                <Link
                  href="/history"
                  className="mt-2 inline-flex text-xs font-semibold text-primary hover:underline"
                >
                  View inspection history →
                </Link>
              </div>
            </div>
          </div>
        )}

        <p className="border-t border-border/70 pt-5 text-center text-[11px] text-muted-foreground">
          RoadSight AI · CARTO map tiles · Marker colours indicate dominant
          detected damage category, not inspection priority.
        </p>
      </div>
    </AppShell>
  );
}

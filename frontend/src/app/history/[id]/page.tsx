
"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  ImageIcon,
  Loader2,
  MapPin,
  ScanSearch,
  ShieldAlert,
  Save,
} from "lucide-react";

import AppShell from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const API_URL = "/api/backend";

type BoundingBox = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
};

type Detection = {
  class_id: number;
  class_name: string;
  confidence: number;
  bbox: BoundingBox;
};

type Inspection = {
  id: number;
  filename: string;
  created_at: string;
  image_width: number;
  image_height: number;
  detection_count: number;
  detections: Detection[];
  image_path?: string | null;
  priority: string | null;
  priority_confidence: number | null;
  priority_probabilities: Record<string, number> | null;
  latitude?: number | null;
  longitude?: number | null;
  review_status?: string;
  human_priority?: string | null;
  human_damage_types?: string[];
  review_note?: string | null;
  reviewed_by?: string | null;
};

type Props = {
  params: Promise<{ id: string }>;
};

function priorityStyle(priority: string | null) {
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

function probabilityValue(value: number | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export default function InspectionDetailPage({ params }: Props) {
  const [id, setId] = useState("");
  const [inspection, setInspection] = useState<Inspection | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reviewDecision, setReviewDecision] = useState("confirmed");
  const [reviewPriority, setReviewPriority] = useState("");
  const [reviewDamageTypes, setReviewDamageTypes] = useState<string[]>([]);
  const [reviewNote, setReviewNote] = useState("");
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewMessage, setReviewMessage] = useState("");

  async function submitReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!inspection) return;
    setReviewBusy(true);
    setReviewMessage("");
    try {
      const response = await fetch(`${API_URL}/inspections/${inspection.id}/review`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision: reviewDecision,
          human_priority: reviewPriority || null,
          human_damage_types: reviewDamageTypes,
          review_note: reviewNote || null,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Review could not be saved.");
      setInspection(data);
      setReviewMessage("Human review saved.");
    } catch (reviewError) {
      setReviewMessage(reviewError instanceof Error ? reviewError.message : "Review could not be saved.");
    } finally {
      setReviewBusy(false);
    }
  }

  useEffect(() => {
    let cancelled = false;

    async function resolveParams() {
      try {
        const resolved = await params;
        if (!cancelled) setId(resolved.id);
      } catch {
        if (!cancelled) {
          setError("Invalid inspection URL.");
          setLoading(false);
        }
      }
    }

    void resolveParams();

    return () => {
      cancelled = true;
    };
  }, [params]);

  useEffect(() => {
    if (!id) return;

    let cancelled = false;

    async function loadInspection() {
      setLoading(true);
      setError("");

      try {
        const response = await fetch(
          `${API_URL}/inspections/${encodeURIComponent(id)}`,
          { cache: "no-store" }
        );

        if (!response.ok) {
          throw new Error(
            response.status === 404
              ? "Inspection not found."
              : "Could not load inspection details."
          );
        }

        const data: Inspection = await response.json();

        if (!cancelled) setInspection(data);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load inspection details."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadInspection();

    return () => {
      cancelled = true;
    };
  }, [id]);

  const imageUrl = id
    ? `${API_URL}/inspections/${encodeURIComponent(id)}/image`
    : "";

  const confidence =
    inspection?.priority_confidence != null &&
    Number.isFinite(inspection.priority_confidence)
      ? Math.max(0, Math.min(1, inspection.priority_confidence)) * 100
      : null;

  const damageColors: Record<string, string> = {
    "longitudinal crack": "#3b82f6",
    "transverse crack": "#8b5cf6",
    "alligator crack": "#f59e0b",
    pothole: "#f43f5e",
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-[1450px] space-y-8">

        {/* Navigation and heading */}
        <section className="animate-slide-up space-y-5">
          <Link
            href="/history"
            className="group inline-flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-semibold text-muted-foreground shadow-sm transition-all hover:-translate-x-0.5 hover:border-primary/40 hover:text-primary"
          >
            <ArrowLeft className="size-4 transition-transform group-hover:-translate-x-1" />
            Back to Inspection History
          </Link>

          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-primary">
                <span className="size-2 rounded-full bg-primary" />
                Saved inspection · #{id || "..."}
              </div>

              <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
                Inspection details
              </h1>

              <p className="mt-2 text-sm text-muted-foreground">
                Review the saved image, YOLO detections and maintenance
                priority estimate.
              </p>
            </div>

            {inspection && (
              <Badge
                variant="outline"
                className={`w-fit rounded-full px-4 py-2 ${priorityStyle(inspection.priority)}`}
              >
                {inspection.priority ?? "Priority unavailable"} priority
              </Badge>
            )}
          </div>
        </section>

        {/* Loading */}
        {loading && (
          <Card className="dashboard-card">
            <CardContent className="flex flex-col items-center justify-center py-20 text-center">
              <Loader2 className="size-8 animate-spin text-primary" />
              <p className="mt-4 font-semibold">Loading inspection details</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Retrieving the saved inspection from your backend.
              </p>
            </CardContent>
          </Card>
        )}

        {/* Error */}
        {!loading && error && (
          <Card className="dashboard-card">
            <CardContent className="flex flex-col items-center py-14 text-center">
              <div className="flex size-14 items-center justify-center rounded-2xl bg-rose-500/10 text-rose-500">
                <ShieldAlert className="size-7" />
              </div>

              <h2 className="mt-4 font-bold">Unable to open inspection</h2>
              <p className="mt-2 text-sm text-muted-foreground">{error}</p>

              <Link
                href="/history"
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground"
              >
                <ArrowLeft className="size-4" />
                Return to history
              </Link>
            </CardContent>
          </Card>
        )}

        {/* Inspection content */}
        {!loading && !error && inspection && (
          <>
            {/* Summary metrics */}
            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
              <Card className="dashboard-card">
                <CardContent className="p-5">
                  <p className="text-xs font-medium text-muted-foreground">
                    Total detections
                  </p>
                  <p className="mt-2 text-3xl font-bold tabular-nums">
                    {inspection.detection_count}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Damage objects identified
                  </p>
                </CardContent>
              </Card>

              <Card className="dashboard-card">
                <CardContent className="p-5">
                  <p className="text-xs font-medium text-muted-foreground">
                    Image dimensions
                  </p>
                  <p className="mt-2 text-2xl font-bold tabular-nums">
                    {inspection.image_width} × {inspection.image_height}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Width × height in pixels
                  </p>
                </CardContent>
              </Card>

              <Card className="dashboard-card">
                <CardContent className="p-5">
                  <p className="text-xs font-medium text-muted-foreground">
                    Inspection ID
                  </p>
                  <p className="mt-2 text-3xl font-bold tabular-nums">
                    #{inspection.id}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Saved database record
                  </p>
                </CardContent>
              </Card>

              <Card className="dashboard-card">
                <CardContent className="p-5">
                  <p className="text-xs font-medium text-muted-foreground">
                    Estimated priority
                  </p>
                  <div className="mt-3">
                    <Badge
                      variant="outline"
                      className={`rounded-full px-3 py-1 ${priorityStyle(inspection.priority)}`}
                    >
                      {inspection.priority ?? "Unavailable"}
                    </Badge>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Random Forest estimate
                  </p>
                </CardContent>
              </Card>

              <Card className="dashboard-card">
                <CardContent className="p-5">
                  <p className="text-xs font-medium text-muted-foreground">
                    Priority confidence
                  </p>
                  <p className="mt-2 text-3xl font-bold tabular-nums">
                    {confidence === null ? "—" : `${confidence.toFixed(1)}%`}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Model probability for predicted class
                  </p>
                </CardContent>
              </Card>
            </section>

            {/* Image and inspection information */}
            <section className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(300px,0.8fr)]">
              <Card className="dashboard-card overflow-hidden">
                <CardHeader className="border-b border-border/70 bg-muted/20">
                  <CardTitle className="flex items-center gap-2">
                    <ImageIcon className="size-5 text-primary" />
                    Inspection image
                  </CardTitle>
                  <CardDescription>
                    Original image with YOLO detection bounding boxes.
                  </CardDescription>
                </CardHeader>

                <CardContent className="p-4 sm:p-6">
                  <div
                    className="relative w-full overflow-hidden rounded-2xl border border-border bg-muted/40"
                    style={{
                      aspectRatio:
                        inspection.image_width > 0 &&
                        inspection.image_height > 0
                          ? `${inspection.image_width} / ${inspection.image_height}`
                          : "16 / 9",
                    }}
                  >
                    <img
                      src={imageUrl}
                      alt={`Road inspection image: ${inspection.filename}`}
                      className="absolute inset-0 size-full object-contain"
                    />

                    {inspection.image_width > 0 &&
                      inspection.image_height > 0 && (
                        <svg
                          viewBox={`0 0 ${inspection.image_width} ${inspection.image_height}`}
                          preserveAspectRatio="none"
                          className="absolute inset-0 size-full"
                        >
                          {inspection.detections.map((detection, index) => {
                            const { x1, y1, x2, y2 } = detection.bbox;
                            const color =
                              damageColors[detection.class_name.toLowerCase()] ??
                              "#10b981";

                            return (
                              <g key={`${inspection.id}-box-${index}`}>
                                <rect
                                  x={x1}
                                  y={y1}
                                  width={Math.max(0, x2 - x1)}
                                  height={Math.max(0, y2 - y1)}
                                  fill={`${color}18`}
                                  stroke={color}
                                  strokeWidth={4}
                                  vectorEffect="non-scaling-stroke"
                                />
                                <text
                                  x={Math.max(4, x1)}
                                  y={Math.max(18, y1 - 8)}
                                  fill="#ffffff"
                                  fontSize={16}
                                  fontWeight="bold"
                                  paintOrder="stroke"
                                  stroke="#111827"
                                  strokeWidth={3}
                                  strokeLinejoin="round"
                                >
                                  {detection.class_name}{" "}
                                  {(detection.confidence * 100).toFixed(0)}%
                                </text>
                              </g>
                            );
                          })}
                        </svg>
                      )}
                  </div>

                  <p className="mt-3 break-all text-xs text-muted-foreground">
                    {inspection.filename}
                  </p>
                </CardContent>
              </Card>

              <div className="space-y-5">
                <Card className="dashboard-card">
                  <CardHeader>
                    <CardTitle className="text-base">
                      Inspection information
                    </CardTitle>
                    <CardDescription>
                      Details saved for this prediction.
                    </CardDescription>
                  </CardHeader>

                  <CardContent className="space-y-5">
                    <div>
                      <p className="text-xs text-muted-foreground">
                        Inspection date
                      </p>
                      <p className="mt-1 flex items-center gap-2 text-sm font-semibold">
                        <CalendarClock className="size-4 text-primary" />
                        {Number.isNaN(Date.parse(inspection.created_at))
                          ? "Date unavailable"
                          : new Date(inspection.created_at).toLocaleString()}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-muted-foreground">
                        Detected damage
                      </p>
                      <p className="mt-1 flex items-center gap-2 text-sm font-semibold">
                        <Activity className="size-4 text-primary" />
                        {inspection.detection_count} object(s)
                      </p>
                    </div>

                    <div className="rounded-xl border border-border bg-muted/30 p-4">
                      <div className="flex items-center gap-2 text-sm font-semibold">
                        <MapPin
                          className={`size-4 ${
                            inspection.latitude != null &&
                            inspection.longitude != null
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-muted-foreground"
                          }`}
                        />
                        Location
                      </div>
                      {inspection.latitude != null &&
                      inspection.longitude != null ? (
                        <div className="mt-2 space-y-1.5 text-xs text-muted-foreground">
                          <p>
                            Latitude:{" "}
                            <strong className="text-foreground tabular-nums">
                              {inspection.latitude.toFixed(6)}
                            </strong>
                          </p>
                          <p>
                            Longitude:{" "}
                            <strong className="text-foreground tabular-nums">
                              {inspection.longitude.toFixed(6)}
                            </strong>
                          </p>
                          <Link
                            href="/priority-map"
                            className="inline-block pt-1 font-semibold text-primary hover:underline"
                          >
                            View on Priority Map →
                          </Link>
                        </div>
                      ) : (
                        <p className="mt-2 text-xs leading-5 text-muted-foreground">
                          No GPS location is currently recorded for this image.
                        </p>
                      )}
                    </div>
                  </CardContent>
                </Card>

                <Card className="dashboard-card border-amber-500/20">
                  <CardContent className="p-5">
                    <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
                      <ShieldAlert className="size-4" />
                      <p className="text-sm font-bold">
                        Priority estimate limitation
                      </p>
                    </div>
                    <p className="mt-2 text-xs leading-6 text-muted-foreground">
                      This is an exploratory machine-learning estimate based
                      on detected damage counts and confidence values. It is
                      not a confirmed engineering severity assessment.
                    </p>
                  </CardContent>
                </Card>
              </div>
            </section>

            <Card className="dashboard-card border-primary/20">
              <CardHeader>
                <CardTitle>Human review</CardTitle>
                <CardDescription>
                  Confirm or correct this model estimate before using it for maintenance decisions.
                  Current status: {inspection.review_status ?? "pending"}.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={submitReview} className="grid gap-4 md:grid-cols-2">
                  <label className="space-y-1 text-sm">
                    <span className="font-medium">Decision</span>
                    <select value={reviewDecision} onChange={(event) => setReviewDecision(event.target.value)} className="w-full rounded-lg border border-border bg-background p-2.5">
                      <option value="confirmed">Confirm model assessment</option>
                      <option value="corrected">Correct assessment</option>
                      <option value="needs_follow_up">Needs follow-up</option>
                    </select>
                  </label>
                  <label className="space-y-1 text-sm">
                    <span className="font-medium">Human priority</span>
                    <select value={reviewPriority} onChange={(event) => setReviewPriority(event.target.value)} className="w-full rounded-lg border border-border bg-background p-2.5">
                      <option value="">No override</option>
                      <option value="High">High</option>
                      <option value="Medium">Medium</option>
                      <option value="Low">Low</option>
                    </select>
                  </label>
                  <fieldset className="space-y-2 text-sm md:col-span-2">
                    <legend className="font-medium">Human damage labels</legend>
                    <div className="flex flex-wrap gap-3">
                      {["longitudinal crack", "transverse crack", "alligator crack", "pothole"].map((damage) => (
                        <label key={damage} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2">
                          <input type="checkbox" checked={reviewDamageTypes.includes(damage)} onChange={(event) => setReviewDamageTypes((current) => event.target.checked ? [...current, damage] : current.filter((item) => item !== damage))} />
                          {damage}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <label className="space-y-1 text-sm md:col-span-2">
                    <span className="font-medium">Review note</span>
                    <textarea value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} maxLength={2000} rows={3} className="w-full rounded-lg border border-border bg-background p-3" placeholder="Add evidence or a field follow-up note" />
                  </label>
                  <div className="flex items-center gap-3 md:col-span-2">
                    <button disabled={reviewBusy} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-60">
                      {reviewBusy ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
                      Save review
                    </button>
                    {reviewMessage && <p role="status" className="text-sm text-muted-foreground">{reviewMessage}</p>}
                  </div>
                </form>
                {inspection.reviewed_by && <p className="mt-3 text-xs text-muted-foreground">Reviewed by {inspection.reviewed_by}</p>}
              </CardContent>
            </Card>

            {/* Priority probability breakdown */}
            <Card className="dashboard-card">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Activity className="size-5 text-primary" />
                  Priority probability breakdown
                </CardTitle>
                <CardDescription>
                  Random Forest class probabilities for this inspection.
                </CardDescription>
              </CardHeader>

              <CardContent>
                {inspection.priority_probabilities ? (
                  <div className="space-y-5">
                    {[
                      {
                        name: "High",
                        color: "bg-rose-500",
                      },
                      {
                        name: "Medium",
                        color: "bg-amber-500",
                      },
                      {
                        name: "Low",
                        color: "bg-emerald-500",
                      },
                    ].map((item) => {
                      const probability = probabilityValue(
                        inspection.priority_probabilities?.[item.name]
                      );

                      return (
                        <div key={item.name}>
                          <div className="mb-2 flex items-center justify-between">
                            <span className="text-sm font-semibold">
                              {item.name} priority
                            </span>
                            <span className="text-sm font-bold tabular-nums">
                              {(probability * 100).toFixed(1)}%
                            </span>
                          </div>

                          <div className="h-3 overflow-hidden rounded-full bg-muted">
                            <div
                              className={`h-full rounded-full transition-all duration-700 ${item.color}`}
                              style={{ width: `${probability * 100}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="rounded-xl bg-muted/40 p-5 text-sm text-muted-foreground">
                    No priority probability data is saved for this record.
                    This may be an inspection created before priority
                    integration.
                  </p>
                )}

                <p className="mt-5 text-xs leading-5 text-muted-foreground">
                  These values represent the model&apos;s estimated class
                  probabilities, not independently measured model accuracy.
                </p>
              </CardContent>
            </Card>

            {/* Individual detections */}
            <Card className="dashboard-card">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ScanSearch className="size-5 text-primary" />
                  Detection results
                </CardTitle>
                <CardDescription>
                  Damage category, confidence and bounding-box coordinates.
                </CardDescription>
              </CardHeader>

              <CardContent>
                {inspection.detections.length === 0 ? (
                  <div className="flex flex-col items-center py-12 text-center">
                    <div className="flex size-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
                      <CheckCircle2 className="size-7" />
                    </div>
                    <p className="mt-4 font-semibold">
                      No damage objects detected
                    </p>
                    <p className="mt-2 text-sm text-muted-foreground">
                      The model did not find damage above its configured
                      confidence threshold.
                    </p>
                  </div>
                ) : (
                  <div className="grid gap-3 lg:grid-cols-2">
                    {inspection.detections.map((detection, index) => {
                      const color =
                        damageColors[detection.class_name.toLowerCase()] ??
                        "#64748b";

                      return (
                        <div
                          key={`${inspection.id}-${index}`}
                          className="rounded-xl border border-border bg-card p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex min-w-0 items-center gap-3">
                              <span
                                className="size-3 shrink-0 rounded-full"
                                style={{ backgroundColor: color }}
                              />
                              <div className="min-w-0">
                                <p className="truncate text-sm font-bold capitalize">
                                  {detection.class_name}
                                </p>
                                <p className="mt-1 text-xs text-muted-foreground">
                                  Detection #{index + 1}
                                </p>
                              </div>
                            </div>

                            <Badge variant="outline" className="shrink-0">
                              {(detection.confidence * 100).toFixed(1)}%
                            </Badge>
                          </div>

                          <div className="mt-4 grid grid-cols-4 gap-2">
                            {(
                              [
                                ["X1", detection.bbox.x1],
                                ["Y1", detection.bbox.y1],
                                ["X2", detection.bbox.x2],
                                ["Y2", detection.bbox.y2],
                              ] as const
                            ).map(([label, value]) => (
                              <div
                                key={label}
                                className="rounded-lg bg-muted/60 p-2"
                              >
                                <p className="text-[10px] text-muted-foreground">
                                  {label}
                                </p>
                                <p className="mt-1 truncate text-xs font-semibold tabular-nums">
                                  {value.toFixed(1)}
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Navigation actions */}
            <div className="flex flex-wrap gap-3">
              <Link
                href="/history"
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-semibold transition hover:border-primary/40 hover:text-primary"
              >
                <ArrowLeft className="size-4" />
                Inspection History
              </Link>

              <Link
                href="/inspections"
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:opacity-90"
              >
                <ScanSearch className="size-4" />
                New Inspection
              </Link>
            </div>
          </>
        )}

        <p className="border-t border-border/70 pt-5 text-center text-[11px] text-muted-foreground">
          RoadSight AI · Model predictions require human review.
        </p>
      </div>
    </AppShell>
  );
}

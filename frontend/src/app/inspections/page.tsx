
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  ImagePlus,
  Loader2,
  LocateFixed,
  MapPin,
  Navigation,
  ShieldCheck,
  Upload,
  X,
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

const API_URL = "/api/backend";

type Detection = {
  class_id: number;
  class_name: string;
  confidence: number;
  bbox: {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  };
};

type PredictionResponse = {
  id: number;
  filename: string;
  created_at: string;
  image_width: number;
  image_height: number;
  detection_count: number;
  detections: Detection[];
  priority: string;
  priority_confidence: number;
  priority_probabilities: Record<string, number>;
  latitude: number | null;
  longitude: number | null;
};

export default function InspectionsPage() {
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [result, setResult] = useState<PredictionResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [locationLoading, setLocationLoading] = useState(false);
  const [locationError, setLocationError] = useState("");

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  function handleImageChange(
    event: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = event.target.files?.[0];

    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setError("Please select a valid image file.");
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setError("Image is too large. Maximum size is 10 MB.");
      return;
    }

    setPreview(URL.createObjectURL(file));
    setImage(file);
    setResult(null);
    setError("");
  }

  function clearImage() {
    setImage(null);
    setPreview(null);
    setResult(null);
    setError("");
  }

  function captureLocation() {
    setLocationError("");

    if (!navigator.geolocation) {
      setLocationError(
        "Geolocation is not supported by this browser."
      );
      return;
    }

    setLocationLoading(true);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLatitude(position.coords.latitude);
        setLongitude(position.coords.longitude);
        setLocationLoading(false);
      },
      (geoError) => {
        const messages: Record<number, string> = {
          1: "Location permission was denied. You can still inspect without GPS.",
          2: "Your location could not be determined. Please try again.",
          3: "Location request timed out. Please try again.",
        };

        setLocationError(
          messages[geoError.code] ??
            "Unable to capture your location."
        );

        setLocationLoading(false);
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0,
      }
    );
  }

  function clearLocation() {
    setLatitude(null);
    setLongitude(null);
    setLocationError("");
  }

  async function runDetection() {
    if (!image) return;

    setLoading(true);
    setError("");
    setResult(null);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 180000);

    try {
      const formData = new FormData();
      formData.append("file", image);

      if (latitude !== null && longitude !== null) {
        formData.append("latitude", String(latitude));
        formData.append("longitude", String(longitude));
      }

      const response = await fetch(`${API_URL}/predict`, {
        method: "POST",
        body: formData,
        signal: controller.signal,
      });

      if (!response.ok) {
        let message = "Prediction request failed.";

        try {
          const errorData = await response.json();
          message = errorData.detail || message;
        } catch {
          // Keep default error.
        }

        throw new Error(message);
      }

      const prediction: PredictionResponse = await response.json();
      setResult(prediction);
    } catch (err) {
      setError(
        controller.signal.aborted
          ? "Analysis timed out after 3 minutes. Check that the backend model loaded correctly, then try again."
          : err instanceof Error
          ? err.message.includes("Failed to fetch")
            ? "Cannot connect to the API. Make sure FastAPI is running."
            : err.message
          : "An unexpected error occurred."
      );
    } finally {
      window.clearTimeout(timeoutId);
      setLoading(false);
    }
  }

  const priorityColor =
    result?.priority?.toLowerCase() === "high"
      ? "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400"
      : result?.priority?.toLowerCase() === "medium"
        ? "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400"
        : "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400";

  return (
    <AppShell>
      <div className="mx-auto max-w-[1200px] space-y-8">

        <section className="animate-slide-up space-y-5">
          <Link
            href="/dashboard"
            className="group inline-flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-semibold text-muted-foreground shadow-sm transition hover:-translate-x-0.5 hover:border-primary/40 hover:text-primary"
          >
            <ArrowLeft className="size-4 transition-transform group-hover:-translate-x-1" />
            Back to Dashboard
          </Link>

          <div>
            <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-primary">
              <span className="size-2 rounded-full bg-primary" />
              YOLO26s · Road analysis
            </div>

            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
              Road damage inspection
            </h1>

            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
              Upload a road image, optionally capture its GPS position,
              and analyze it using your trained YOLO26s model.
            </p>
          </div>
        </section>

        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(280px,0.65fr)]">
          <Card className="dashboard-card overflow-hidden">
            <CardHeader className="border-b border-border/70 bg-muted/20">
              <CardTitle className="flex items-center gap-2">
                <Camera className="size-5 text-primary" />
                Inspect a road image
              </CardTitle>
              <CardDescription>
                JPG, PNG or other supported image formats · Maximum 10 MB
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-5 p-5 sm:p-6">
              {!preview ? (
                <label className="flex min-h-72 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border bg-muted/30 p-8 text-center transition-all hover:border-primary/50 hover:bg-primary/[0.035]">
                  <div className="mb-4 flex size-16 items-center justify-center rounded-2xl bg-card text-primary shadow-sm">
                    <ImagePlus className="size-7" />
                  </div>

                  <p className="font-bold">Choose an image to inspect</p>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Select a road image from your computer
                  </p>

                  <span className="mt-5 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground">
                    Browse images
                  </span>

                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleImageChange}
                  />
                </label>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <p className="min-w-0 truncate text-sm font-semibold">
                      {image?.name}
                    </p>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={clearImage}
                      disabled={loading}
                      className="shrink-0 gap-2"
                    >
                      <X className="size-4" />
                      Remove
                    </Button>
                  </div>

                  <div className="relative w-full overflow-hidden rounded-2xl border border-border bg-muted/30">
                    <img
                      src={preview}
                      alt="Selected road image"
                      className="block h-auto w-full"
                    />

                    {result && (
                      <svg
                        className="absolute inset-0 size-full"
                        viewBox={`0 0 ${result.image_width} ${result.image_height}`}
                        preserveAspectRatio="none"
                      >
                        {result.detections.map((detection, index) => {
                          const { x1, y1, x2, y2 } = detection.bbox;

                          return (
                            <g key={`${detection.class_id}-${index}`}>
                              <rect
                                x={x1}
                                y={y1}
                                width={x2 - x1}
                                height={y2 - y1}
                                fill="rgba(16,185,129,0.08)"
                                stroke="#10b981"
                                strokeWidth="3"
                                vectorEffect="non-scaling-stroke"
                              />
                              <text
                                x={Math.max(4, x1)}
                                y={Math.max(18, y1 - 6)}
                                fill="#ffffff"
                                stroke="#047857"
                                strokeWidth="0.5"
                                fontSize="16"
                                fontWeight="600"
                              >
                                {detection.class_name}{" "}
                                {(detection.confidence * 100).toFixed(1)}%
                              </text>
                            </g>
                          );
                        })}
                      </svg>
                    )}
                  </div>

                  <Button
                    onClick={runDetection}
                    disabled={!image || loading}
                    className="h-12 w-full gap-2 rounded-xl"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="size-4 animate-spin" />
                        Analyzing image...
                      </>
                    ) : (
                      <>
                        <Upload className="size-4" />
                        Run damage detection
                      </>
                    )}
                  </Button>
                </>
              )}

              {error && (
                <div className="flex items-start gap-3 rounded-xl border border-rose-500/20 bg-rose-500/5 p-4 text-sm text-rose-600 dark:text-rose-400">
                  <AlertCircle className="mt-0.5 size-4 shrink-0" />
                  <p>{error}</p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Optional GPS capture */}
          <Card className="dashboard-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MapPin className="size-5 text-primary" />
                Inspection location
              </CardTitle>
              <CardDescription>
                Optionally attach the current GPS position to this inspection.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              {latitude !== null && longitude !== null ? (
                <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="size-4" />
                    GPS location captured
                  </div>

                  <div className="mt-4 space-y-2 text-xs text-muted-foreground">
                    <p>
                      Latitude:{" "}
                      <strong className="text-foreground">
                        {latitude.toFixed(6)}
                      </strong>
                    </p>
                    <p>
                      Longitude:{" "}
                      <strong className="text-foreground">
                        {longitude.toFixed(6)}
                      </strong>
                    </p>
                  </div>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={clearLocation}
                    className="mt-4 w-full gap-2"
                  >
                    <X className="size-4" />
                    Remove location
                  </Button>
                </div>
              ) : (
                <div className="rounded-xl border border-border bg-muted/30 p-4">
                  <div className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Navigation className="size-5" />
                  </div>

                  <p className="mt-3 text-sm font-semibold">
                    No location attached
                  </p>

                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    Capture your current position to place this inspection
                    on the Priority Map.
                  </p>

                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <label className="text-xs text-muted-foreground">
                      Latitude
                      <input
                        type="number"
                        min="-90"
                        max="90"
                        step="any"
                        aria-label="Manual latitude"
                        placeholder="e.g. 12.9716"
                        className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-2 text-sm text-foreground"
                        onChange={(event) => setLatitude(event.target.value === "" ? null : Number(event.target.value))}
                      />
                    </label>
                    <label className="text-xs text-muted-foreground">
                      Longitude
                      <input
                        type="number"
                        min="-180"
                        max="180"
                        step="any"
                        aria-label="Manual longitude"
                        placeholder="e.g. 77.5946"
                        className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-2 text-sm text-foreground"
                        onChange={(event) => setLongitude(event.target.value === "" ? null : Number(event.target.value))}
                      />
                    </label>
                  </div>
                  <p className="text-[11px] text-muted-foreground">You can enter coordinates manually if GPS permission is unavailable.</p>

                  <Button
                    onClick={captureLocation}
                    disabled={locationLoading || loading}
                    className="mt-4 w-full gap-2"
                  >
                    {locationLoading ? (
                      <>
                        <Loader2 className="size-4 animate-spin" />
                        Getting location...
                      </>
                    ) : (
                      <>
                        <LocateFixed className="size-4" />
                        Capture GPS location
                      </>
                    )}
                  </Button>
                </div>
              )}

              {locationError && (
                <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-xs leading-5 text-amber-700 dark:text-amber-400">
                  {locationError}
                </div>
              )}

              <div className="rounded-xl border border-border p-3">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <ShieldCheck className="size-4 text-primary" />
                  Your location is optional
                </div>
                <p className="mt-2 text-xs leading-5 text-muted-foreground">
                  Your browser asks permission before sharing coordinates.
                  If you decline, the image inspection still works normally.
                  Coordinates are saved with the inspection record.
                </p>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Prediction result */}
        {result && (
          <Card className="dashboard-card animate-slide-up overflow-hidden">
            <CardHeader className="border-b border-border/70 bg-muted/20">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <CheckCircle2 className="size-5 text-emerald-500" />
                    Inspection completed
                  </CardTitle>
                  <CardDescription className="mt-1">
                    Inspection #{result.id} · {result.detection_count} damage object(s)
                  </CardDescription>
                </div>

                <Badge variant="outline" className="rounded-full">
                  YOLO26s
                </Badge>
              </div>
            </CardHeader>

            <CardContent className="space-y-5 p-5 sm:p-6">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-xl bg-muted/40 p-4">
                  <p className="text-xs text-muted-foreground">
                    Damage detections
                  </p>
                  <p className="mt-2 text-2xl font-bold tabular-nums">
                    {result.detection_count}
                  </p>
                </div>

                <div className="rounded-xl bg-muted/40 p-4">
                  <p className="text-xs text-muted-foreground">
                    Estimated priority
                  </p>
                  <Badge
                    variant="outline"
                    className={`mt-2 rounded-full ${priorityColor}`}
                  >
                    {result.priority}
                  </Badge>
                </div>

                <div className="rounded-xl bg-muted/40 p-4">
                  <p className="text-xs text-muted-foreground">
                    Priority confidence
                  </p>
                  <p className="mt-2 text-2xl font-bold tabular-nums">
                    {(result.priority_confidence * 100).toFixed(1)}%
                  </p>
                </div>
              </div>

              {result.latitude !== null && result.longitude !== null ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                    <MapPin className="size-4" />
                    GPS location saved with this inspection
                  </div>

                  <Link
                    href="/priority-map"
                    className="inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline"
                  >
                    View on Priority Map
                    <Navigation className="size-4" />
                  </Link>
                </div>
              ) : (
                <p className="rounded-xl bg-muted/40 p-4 text-xs text-muted-foreground">
                  This inspection was saved without GPS coordinates. You can
                  still view its analysis in Inspection History.
                </p>
              )}

              {result.detection_count === 0 ? (
                <div className="rounded-xl border border-border bg-muted/30 p-5 text-sm text-muted-foreground">
                  No damage objects were detected at the current confidence
                  threshold. This does not guarantee that the road is
                  damage-free.
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {result.detections.map((detection, index) => (
                    <div
                      key={`${detection.class_id}-${index}`}
                      className="flex items-center justify-between gap-3 rounded-xl border border-border p-4 transition hover:border-primary/30"
                    >
                      <div>
                        <p className="text-sm font-semibold capitalize">
                          {detection.class_name}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Detection {index + 1}
                        </p>
                      </div>

                      <Badge variant="outline">
                        {(detection.confidence * 100).toFixed(1)}%
                      </Badge>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap gap-3">
                <Link
                  href={`/history/${result.id}`}
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:opacity-90"
                >
                  View full inspection
                </Link>

                <Link
                  href="/history"
                  className="inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-semibold transition hover:border-primary/40 hover:text-primary"
                >
                  Inspection History
                </Link>
              </div>
            </CardContent>
          </Card>
        )}

        <p className="border-t border-border/70 pt-5 text-center text-[11px] text-muted-foreground">
          RoadSight AI · Predictions are model outputs and require human review.
        </p>
      </div>
    </AppShell>
  );
}

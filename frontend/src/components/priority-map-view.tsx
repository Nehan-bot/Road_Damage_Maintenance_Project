
"use client";

import { useEffect, useRef, useState } from "react";
import L from "leaflet";

import "leaflet/dist/leaflet.css";

export type MapInspection = {
  id: number;
  filename: string;
  created_at: string;
  priority: string | null;
  detection_count: number;
  latitude: number;
  longitude: number;
  detections: {
    class_name: string;
    confidence: number;
  }[];
};

type Props = {
  inspections: MapInspection[];
};

type MapMode = "clusters" | "heatmap";

const DAMAGE_STYLES: Record<
  string,
  { color: string; label: string }
> = {
  "longitudinal crack": {
    color: "#3b82f6",
    label: "Longitudinal crack",
  },
  "transverse crack": {
    color: "#a78bfa",
    label: "Transverse crack",
  },
  "alligator crack": {
    color: "#f59e0b",
    label: "Alligator crack",
  },
  pothole: {
    color: "#f43f5e",
    label: "Pothole",
  },
  unknown: {
    color: "#94a3b8",
    label: "No detected damage",
  },
};

function getDominantDamage(
  detections: MapInspection["detections"]
): string {
  if (!detections?.length) return "unknown";

  const counts: Record<string, number> = {};

  detections.forEach((detection) => {
    const name = detection.class_name?.toLowerCase() || "unknown";
    counts[name] = (counts[name] ?? 0) + 1;
  });

  return Object.entries(counts).sort(
    (a, b) => b[1] - a[1]
  )[0][0];
}

function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };

    return entities[character];
  });
}

function createInspectionIcon(
  inspection: MapInspection
): L.DivIcon {
  const damage = getDominantDamage(inspection.detections);
  const color =
    DAMAGE_STYLES[damage]?.color ?? DAMAGE_STYLES.unknown.color;

  return L.divIcon({
    className: "roadsight-map-marker",
    html: `
      <div style="
        display:flex;
        flex-direction:column;
        align-items:center;
      ">
        <div style="
          min-width:42px;
          height:36px;
          padding:0 8px;
          display:flex;
          align-items:center;
          justify-content:center;
          border:2px solid white;
          border-radius:11px;
          background:${color};
          color:white;
          font-size:12px;
          font-weight:800;
          box-shadow:0 4px 14px rgba(0,0,0,.35);
        ">#${inspection.id}</div>
        <div style="
          width:0;
          height:0;
          border-left:7px solid transparent;
          border-right:7px solid transparent;
          border-top:9px solid ${color};
          margin-top:-1px;
        "></div>
      </div>
    `,
    iconSize: [50, 48],
    iconAnchor: [25, 43],
    popupAnchor: [0, -43],
  });
}

function createPopupContent(inspection: MapInspection): string {
  const dominant = getDominantDamage(inspection.detections);
  const style =
    DAMAGE_STYLES[dominant] ?? DAMAGE_STYLES.unknown;

  const categories = Array.from(
    new Set(
      (inspection.detections ?? []).map((item) =>
        item.class_name.toLowerCase()
      )
    )
  );

  const categoryMarkup = categories.length
    ? categories
        .map((category) => {
          const categoryStyle =
            DAMAGE_STYLES[category] ?? DAMAGE_STYLES.unknown;

          return `
            <span style="
              display:inline-block;
              margin:3px 3px 0 0;
              padding:5px 8px;
              border-radius:6px;
              background:${categoryStyle.color}20;
              color:${categoryStyle.color};
              font-size:10px;
              font-weight:700;
            ">${escapeHtml(categoryStyle.label)}</span>
          `;
        })
        .join("")
    : `<span style="font-size:12px;color:#64748b">No damage detections</span>`;

  const date = new Date(inspection.created_at);
  const formattedDate = Number.isNaN(date.getTime())
    ? "Date unavailable"
    : date.toLocaleString();

  return `
    <div style="width:235px;font-family:Arial,sans-serif;color:#0f172a">
      <div style="display:flex;justify-content:space-between;gap:8px">
        <div>
          <div style="font-size:10px;color:#64748b;font-weight:700;text-transform:uppercase">
            Inspection ID
          </div>
          <div style="font-size:23px;font-weight:800;margin-top:3px">
            #${inspection.id}
          </div>
        </div>
        <span style="
          background:${style.color}20;
          color:${style.color};
          padding:6px 8px;
          border-radius:20px;
          font-size:10px;
          font-weight:700;
          height:max-content;
        ">${escapeHtml(style.label)}</span>
      </div>

      <div style="border-top:1px solid #e2e8f0;margin-top:12px;padding-top:10px">
        <div style="font-size:13px;font-weight:700;overflow-wrap:anywhere">
          ${escapeHtml(inspection.filename)}
        </div>
        <div style="font-size:10px;color:#64748b;margin-top:5px">
          ${escapeHtml(formattedDate)}
        </div>
      </div>

      <div style="display:flex;gap:8px;margin-top:12px">
        <div style="flex:1;background:#f1f5f9;padding:9px;border-radius:8px">
          <div style="font-size:10px;color:#64748b">Priority</div>
          <div style="margin-top:4px;font-size:13px;font-weight:800;text-transform:capitalize">
            ${escapeHtml(inspection.priority || "Unknown")}
          </div>
        </div>
        <div style="flex:1;background:#f1f5f9;padding:9px;border-radius:8px">
          <div style="font-size:10px;color:#64748b">Detections</div>
          <div style="margin-top:4px;font-size:13px;font-weight:800">
            ${inspection.detection_count}
          </div>
        </div>
      </div>

      <div style="margin-top:12px;font-size:10px;font-weight:800;color:#64748b;text-transform:uppercase">
        Detected categories
      </div>
      <div style="margin-top:5px">${categoryMarkup}</div>

      <a href="/history/${inspection.id}" style="
        display:block;
        margin-top:14px;
        padding:10px;
        border-radius:8px;
        background:#172554;
        color:white;
        text-align:center;
        text-decoration:none;
        font-size:12px;
        font-weight:700;
      ">Open inspection details →</a>
    </div>
  `;
}

/*
 * Native Leaflet clustering.
 * Inspections close together on screen are grouped into
 * a numbered circle. No MarkerCluster plugin is required.
 */
function createClusters(
  map: L.Map,
  inspections: MapInspection[],
  layer: L.LayerGroup
) {
  const zoom = map.getZoom();
  const cellSize = 65;

  const groups = new Map<
    string,
    {
      items: MapInspection[];
      x: number;
      y: number;
    }
  >();

  inspections.forEach((inspection) => {
    const point = map.project(
      [inspection.latitude, inspection.longitude],
      zoom
    );

    const cellX = Math.floor(point.x / cellSize);
    const cellY = Math.floor(point.y / cellSize);
    const key = `${cellX}:${cellY}`;

    const existing = groups.get(key);

    if (existing) {
      existing.items.push(inspection);
    } else {
      groups.set(key, {
        items: [inspection],
        x: point.x,
        y: point.y,
      });
    }
  });

  groups.forEach((group) => {
    const items = group.items;

    if (items.length === 1) {
      const inspection = items[0];

      const marker = L.marker(
        [inspection.latitude, inspection.longitude],
        {
          icon: createInspectionIcon(inspection),
          title: `Inspection #${inspection.id}`,
          alt: `Inspection #${inspection.id}`,
        }
      );

      marker.bindPopup(createPopupContent(inspection), {
        maxWidth: 280,
        minWidth: 235,
      });

      marker.addTo(layer);
      return;
    }

    const averageLatitude =
      items.reduce((sum, item) => sum + item.latitude, 0) /
      items.length;

    const averageLongitude =
      items.reduce((sum, item) => sum + item.longitude, 0) /
      items.length;

    const clusterIcon = L.divIcon({
      className: "roadsight-cluster-marker",
      html: `
        <div class="roadsight-cluster-inner">
          ${items.length}
        </div>
      `,
      iconSize: [48, 48],
      iconAnchor: [24, 24],
    });

    const clusterMarker = L.marker(
      [averageLatitude, averageLongitude],
      { icon: clusterIcon }
    );

    clusterMarker.bindTooltip(
      `${items.length} nearby inspections`,
      { direction: "top" }
    );

    clusterMarker.on("click", () => {
      const bounds = L.latLngBounds(
        items.map(
          (item) =>
            [item.latitude, item.longitude] as L.LatLngTuple
        )
      );

      map.fitBounds(bounds, {
        padding: [60, 60],
        maxZoom: Math.min(map.getMaxZoom(), zoom + 4),
      });
    });

    clusterMarker.addTo(layer);
  });
}

export default function PriorityMapView({
  inspections,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const dataLayerRef = useRef<L.LayerGroup | null>(null);

  const [mode, setMode] = useState<MapMode>("clusters");

  // Create the Leaflet map once.
  useEffect(() => {
    const container = containerRef.current;

    if (!container || mapRef.current) return;

    const map = L.map(container, {
      center: [20.5937, 78.9629],
      zoom: 5,
      zoomControl: true,
      scrollWheelZoom: true,
      preferCanvas: true,
    });

    L.tileLayer(
      "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
      {
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 19,
      }
    ).addTo(map);

    mapRef.current = map;

    const frame = window.requestAnimationFrame(() => {
      map.invalidateSize();
    });

    return () => {
      window.cancelAnimationFrame(frame);

      dataLayerRef.current?.remove();
      dataLayerRef.current = null;

      map.remove();

      if (mapRef.current === map) {
        mapRef.current = null;
      }
    };
  }, []);

  // Render the current data and map mode.
  useEffect(() => {
    const map = mapRef.current;

    if (!map) return;

    dataLayerRef.current?.remove();
    dataLayerRef.current = null;

    const validInspections = inspections.filter(
      (item) =>
        Number.isFinite(item.latitude) &&
        Number.isFinite(item.longitude) &&
        item.latitude >= -90 &&
        item.latitude <= 90 &&
        item.longitude >= -180 &&
        item.longitude <= 180
    );

    const layer = L.layerGroup().addTo(map);
    dataLayerRef.current = layer;

    if (!validInspections.length) {
      return () => {
        layer.remove();

        if (dataLayerRef.current === layer) {
          dataLayerRef.current = null;
        }
      };
    }

    if (mode === "clusters") {
      createClusters(map, validInspections, layer);

      const onZoomEnd = () => {
        layer.clearLayers();
        createClusters(map, validInspections, layer);
      };

      map.on("zoomend", onZoomEnd);

      const bounds = L.latLngBounds(
        validInspections.map(
          (item) =>
            [item.latitude, item.longitude] as L.LatLngTuple
        )
      );

      if (validInspections.length === 1) {
        const item = validInspections[0];
        map.setView([item.latitude, item.longitude], 15);
      } else {
        map.fitBounds(bounds, {
          padding: [55, 55],
          maxZoom: 15,
        });
      }

      const frame = window.requestAnimationFrame(() => {
        map.invalidateSize();
      });

      return () => {
        window.cancelAnimationFrame(frame);
        map.off("zoomend", onZoomEnd);
        layer.remove();

        if (dataLayerRef.current === layer) {
          dataLayerRef.current = null;
        }
      };
    }

    // Heatmap-style density overlay using native Leaflet circles.
    // Weight is based on detection count at each recorded GPS point.
    const maximum = Math.max(
      1,
      ...validInspections.map((item) => item.detection_count)
    );

    validInspections.forEach((inspection) => {
      const intensity = Math.max(
        0.15,
        Math.min(1, inspection.detection_count / maximum)
      );

      const color =
        intensity >= 0.75
          ? "#ef4444"
          : intensity >= 0.5
            ? "#f97316"
            : intensity >= 0.3
              ? "#eab308"
              : "#3b82f6";

      // Concentric circles create a soft hotspot appearance.
      L.circle(
        [inspection.latitude, inspection.longitude],
        {
          radius: 150,
          color,
          weight: 0,
          fillColor: color,
          fillOpacity: 0.07 + intensity * 0.12,
          interactive: false,
        }
      ).addTo(layer);

      L.circle(
        [inspection.latitude, inspection.longitude],
        {
          radius: 65,
          color,
          weight: 0,
          fillColor: color,
          fillOpacity: 0.12 + intensity * 0.22,
          interactive: false,
        }
      ).addTo(layer);

      // Retain individual clickable inspection markers.
      const marker = L.marker(
        [inspection.latitude, inspection.longitude],
        {
          icon: createInspectionIcon(inspection),
          title: `Inspection #${inspection.id}`,
        }
      );

      marker.bindPopup(createPopupContent(inspection), {
        maxWidth: 280,
        minWidth: 235,
      });

      marker.addTo(layer);
    });

    const bounds = L.latLngBounds(
      validInspections.map(
        (item) =>
          [item.latitude, item.longitude] as L.LatLngTuple
      )
    );

    if (validInspections.length === 1) {
      const item = validInspections[0];
      map.setView([item.latitude, item.longitude], 15);
    } else {
      map.fitBounds(bounds, {
        padding: [55, 55],
        maxZoom: 15,
      });
    }

    const frame = window.requestAnimationFrame(() => {
      map.invalidateSize();
    });

    return () => {
      window.cancelAnimationFrame(frame);
      layer.remove();

      if (dataLayerRef.current === layer) {
        dataLayerRef.current = null;
      }
    };
  }, [inspections, mode]);

  return (
    <div className="relative isolate overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/30 px-4 py-3">
        <div>
          <p className="text-sm font-bold">
            Geographic inspection locations
          </p>

          <p className="mt-1 text-xs text-muted-foreground">
            {inspections.length} GPS-located inspection
            {inspections.length === 1 ? "" : "s"}
          </p>
        </div>

        <div className="flex rounded-xl border border-border bg-background p-1">
          <button
            type="button"
            onClick={() => setMode("clusters")}
            aria-pressed={mode === "clusters"}
            className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
              mode === "clusters"
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Cluster map
          </button>

          <button
            type="button"
            onClick={() => setMode("heatmap")}
            aria-pressed={mode === "heatmap"}
            className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
              mode === "heatmap"
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Damage density
          </button>
        </div>
      </div>

      <div className="relative h-[570px] w-full sm:h-[650px]">
        <div
          ref={containerRef}
          className="roadsight-leaflet-map absolute inset-0"
          aria-label="Map showing road inspection locations"
        />

        <div className="pointer-events-none absolute bottom-4 left-4 z-[500] max-w-[280px] rounded-xl border border-border bg-card/95 p-3 shadow-lg backdrop-blur">
          <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            Damage category legend
          </p>

          <div className="grid grid-cols-2 gap-x-4 gap-y-2">
            {Object.entries(DAMAGE_STYLES).map(([key, value]) => (
              <div key={key} className="flex items-center gap-2">
                <span
                  className="size-2.5 rounded-full"
                  style={{ backgroundColor: value.color }}
                />

                <span className="text-[10px] font-medium text-foreground">
                  {value.label}
                </span>
              </div>
            ))}
          </div>

          {mode === "heatmap" && (
            <div className="mt-3 border-t border-border pt-2">
              <p className="text-[10px] font-semibold text-muted-foreground">
                Hotspot intensity represents detection volume at recorded GPS points.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

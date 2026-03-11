"use client";

import { useEffect, useMemo, useRef } from "react";
import { APIProvider, Map, useMap, useMapsLibrary } from "@vis.gl/react-google-maps";
import { PlaceResult } from "@/lib/types";

interface AnalyticsMapProps {
    results: PlaceResult[];
}

type MapPoint = { lat: number; lng: number };
type PlaceLike = PlaceResult & {
    geometry?: {
        location?: {
            lat?: number;
            lng?: number;
            latitude?: number;
            longitude?: number;
        };
    };
};
const DEFAULT_CENTER: MapPoint = { lat: 51.5074, lng: -0.1278 };

function getPoint(place: PlaceLike): MapPoint | null {
    const fromLocation = place?.location || place?.geometry?.location;
    if (!fromLocation || typeof fromLocation !== "object") return null;

    const latRaw = "latitude" in fromLocation
        ? fromLocation.latitude
        : ("lat" in fromLocation ? fromLocation.lat : undefined);
    const lngRaw = "longitude" in fromLocation
        ? fromLocation.longitude
        : ("lng" in fromLocation ? fromLocation.lng : undefined);

    const lat = Number(latRaw);
    const lng = Number(lngRaw);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    return { lat, lng };
}

export function AnalyticsMap({ results }: AnalyticsMapProps) {
    const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "";
    const points = useMemo(() => (results || []).map((r) => getPoint(r as PlaceLike)).filter(Boolean) as MapPoint[], [results]);
    const pointSignature = useMemo(
        () => points.map((point) => `${point.lat.toFixed(6)}:${point.lng.toFixed(6)}`).join("|"),
        [points]
    );

    const center = useMemo(() => {
        if (points.length === 0) return DEFAULT_CENTER;

        const lat = points.reduce((acc, curr) => acc + curr.lat, 0) / points.length;
        const lng = points.reduce((acc, curr) => acc + curr.lng, 0) / points.length;

        return { lat, lng };
    }, [points]);

    if (!apiKey) {
        return (
            <div className="w-full h-[300px] bg-white dark:bg-white/5 rounded-2xl border border-border/30 dark:border-border/5 flex items-center justify-center text-muted-foreground p-4 text-center">
                Harita görüntülemek için Google Maps API Anahtarı gerekli.
            </div>
        );
    }

    return (
        <div className="w-full h-full min-h-[400px] rounded-2xl overflow-hidden border border-border/30 dark:border-border/5 relative bg-[#1c1c1c]">
            <APIProvider apiKey={apiKey} libraries={["visualization"]}>
                <Map
                    center={center}
                    defaultZoom={12}
                    gestureHandling={'greedy'}
                    disableDefaultUI={false}
                    zoomControl={true}
                    streetViewControl={false}
                    mapTypeControl={true}
                    fullscreenControl={true}
                    mapId={'4504f8b37365c3d0'}
                    style={{ width: '100%', height: '100%' }}
                    colorScheme={'DARK'}
                >
                    <HeatmapLayer points={points} pointSignature={pointSignature} />
                    <FitBounds points={points} pointSignature={pointSignature} />
                </Map>
            </APIProvider>
        </div>
    );
}

function FitBounds({ points, pointSignature }: { points: MapPoint[]; pointSignature: string }) {
    const map = useMap();
    const lastAppliedSignature = useRef<string>("");

    useEffect(() => {
        if (!map || points.length === 0) return;
        if (lastAppliedSignature.current === pointSignature) return;

        const bounds = new google.maps.LatLngBounds();
        points.forEach((p) => bounds.extend({ lat: p.lat, lng: p.lng }));
        map.fitBounds(bounds);
        lastAppliedSignature.current = pointSignature;
    }, [map, pointSignature, points]);

    return null;
}

function HeatmapLayer({ points, pointSignature }: { points: MapPoint[]; pointSignature: string }) {
    const map = useMap();
    const visualization = useMapsLibrary('visualization');
    const heatmapRef = useRef<google.maps.visualization.HeatmapLayer | null>(null);
    const lastDataSignature = useRef<string>("");

    useEffect(() => {
        if (!map || !visualization) return;

        const layer = new visualization.HeatmapLayer({
            radius: 50, // Larger radius for better visibility
            opacity: 0.8,
            dissipating: true,
            maxIntensity: 10,
            gradient: [
                "rgba(0, 0, 0, 0)",        // Transparent
                "rgba(102, 51, 153, 0.4)", // Deep Purple (low density)
                "rgba(138, 43, 226, 0.6)", // Blue Violet
                "rgba(75, 0, 130, 0.7)",   // Indigo
                "rgba(0, 191, 255, 0.8)",  // Deep Sky Blue
                "rgba(0, 255, 255, 0.85)", // Cyan
                "rgba(127, 255, 0, 0.9)",  // Chartreuse
                "rgba(255, 255, 0, 0.92)", // Yellow
                "rgba(255, 165, 0, 0.95)", // Orange
                "rgba(255, 69, 0, 0.97)",  // Red-Orange
                "rgba(255, 0, 0, 1)"       // Red (high density)
            ]
        });
        layer.setMap(map);
        heatmapRef.current = layer;

        return () => {
            if (heatmapRef.current) {
                heatmapRef.current.setMap(null);
                heatmapRef.current = null;
            }
        };
    }, [map, visualization]);

    useEffect(() => {
        const layer = heatmapRef.current;
        if (!layer) return;
        if (lastDataSignature.current === pointSignature) return;

        const data = points.map((point) => new google.maps.LatLng(point.lat, point.lng));

        layer.setData(data);
        lastDataSignature.current = pointSignature;
    }, [pointSignature, points]);

    return null;
}

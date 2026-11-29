import React, { useEffect, useRef, useState } from 'react';
import {
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Loader2, Navigation, Layers } from 'lucide-react';
import type {
  ComputedRouteData,
  ElevationSummary,
  LatLngPoint,
  RoutePoint,
  SlopeCategory,
} from '../types';
import { buildElevationSummary } from '../utils/caloriesEngine';

interface RouteMapViewProps {
  origin: RoutePoint | null;
  destination: RoutePoint | null;
  pinPickMode: 'A' | 'B' | null;
  onMapPickPoint: (point: RoutePoint, target: 'A' | 'B') => void;
  onRouteComputed: (
    route: ComputedRouteData | null,
    elevation: ElevationSummary | null
  ) => void;
  elevation: ElevationSummary | null;
  livePosition: LatLngPoint | null;
  liveSlopeCategory: SlopeCategory;
  liveGradePct: number;
  coveredDistanceM: number;
  isTracking: boolean;
  routeError: string | null;
  onRouteError: (msg: string | null) => void;
}

const DEFAULT_CENTER: LatLngPoint = { lat: 40.4168, lng: -3.7038 };

interface RouteOverlayControllerProps {
  origin: RoutePoint | null;
  destination: RoutePoint | null;
  onRouteComputed: (
    route: ComputedRouteData | null,
    elevation: ElevationSummary | null
  ) => void;
  elevation: ElevationSummary | null;
  coveredDistanceM: number;
  isTracking: boolean;
  onLoadingChange: (loading: boolean) => void;
  onRouteError: (msg: string | null) => void;
}

function checkQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_DAILY_LIMIT') ||
    msg.includes('429')
  );
}

const RouteOverlayController: React.FC<RouteOverlayControllerProps> = ({
  origin,
  destination,
  onRouteComputed,
  elevation,
  coveredDistanceM,
  isTracking,
  onLoadingChange,
  onRouteError,
}) => {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const elevationLib = useMapsLibrary('elevation');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const progressPolylineRef = useRef<google.maps.Polyline | null>(null);

  // Compute route & elevation whenever A or B changes
  useEffect(() => {
    if (!map || !routesLib || !origin || !destination) return;

    let cancelled = false;
    onLoadingChange(true);
    onRouteError(null);

    const request = {
      origin: { lat: origin.lat, lng: origin.lng },
      destination: { lat: destination.lat, lng: destination.lng },
      travelMode: 'WALKING',
      fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs'],
    };

    (
      routesLib.Route as unknown as {
        computeRoutes: (req: typeof request) => Promise<{
          routes: Array<{
            path?: Array<google.maps.LatLng | LatLngPoint>;
            distanceMeters?: number;
            durationMillis?: number;
            viewport?: google.maps.LatLngBounds;
            createPolylines?: () => google.maps.Polyline[];
          }>;
        }>;
      }
    )
      .computeRoutes(request)
      .then(async ({ routes }) => {
        if (cancelled) return;
        if (!routes || routes.length === 0) {
          onRouteError('No se encontró una ruta peatonal entre el Punto A y el Punto B.');
          onRouteComputed(null, null);
          onLoadingChange(false);
          return;
        }

        const primaryRoute = routes[0];
        let rawPath: LatLngPoint[] = [];

        if (Array.isArray(primaryRoute.path) && primaryRoute.path.length >= 2) {
          rawPath = primaryRoute.path.map((pt) =>
            typeof (pt as google.maps.LatLng).lat === 'function'
              ? {
                  lat: (pt as google.maps.LatLng).lat(),
                  lng: (pt as google.maps.LatLng).lng(),
                }
              : {
                  lat: (pt as LatLngPoint).lat,
                  lng: (pt as LatLngPoint).lng,
                }
          );
        } else if (typeof primaryRoute.createPolylines === 'function') {
          const tempLines = primaryRoute.createPolylines();
          tempLines.forEach((line) => {
            const arr = line.getPath().getArray();
            arr.forEach((ll) => rawPath.push({ lat: ll.lat(), lng: ll.lng() }));
          });
        }

        if (rawPath.length < 2) {
          rawPath = [
            { lat: origin.lat, lng: origin.lng },
            { lat: destination.lat, lng: destination.lng },
          ];
        }

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport, {
            top: 48,
            right: 48,
            bottom: 48,
            left: 48,
          });
        }

        const distanceMeters = primaryRoute.distanceMeters ?? 0;
        const durationSeconds = Math.round((primaryRoute.durationMillis ?? 0) / 1000);

        const computedRoute: ComputedRouteData = {
          origin,
          destination,
          distanceMeters,
          googleDurationSeconds: durationSeconds,
          path: rawPath,
        };

        // Fetch elevation profile along the route path
        const sampleCount = Math.min(96, Math.max(24, Math.round(distanceMeters / 60)));
        const step = Math.max(1, Math.ceil(rawPath.length / 220));
        const downsampledPath = rawPath.filter(
          (_, i) => i % step === 0 || i === rawPath.length - 1
        );

        let elevationSummary: ElevationSummary | null = null;

        // 1) Try client-side Maps JS ElevationService
        if (elevationLib?.ElevationService) {
          try {
            const elevator = new elevationLib.ElevationService();
            const elevRes = await elevator.getElevationAlongPath({
              path: downsampledPath,
              samples: sampleCount,
            });
            if (elevRes.results && elevRes.results.length >= 2) {
              const formatted = elevRes.results.map((r) => ({
                lat: r.location?.lat() ?? 0,
                lng: r.location?.lng() ?? 0,
                elevation: r.elevation ?? 0,
              }));
              elevationSummary = buildElevationSummary(formatted, 'google-elevation');
            }
          } catch (err) {
            if (checkQuotaError(err)) {
              window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
            }
          }
        }

        // 2) Fallback to server-side /api/elevation proxy if needed
        if (!elevationSummary) {
          try {
            const resp = await fetch('/api/elevation', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ path: downsampledPath, samples: sampleCount }),
            });
            if (resp.status === 429) {
              window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
            } else if (resp.ok) {
              const data = (await resp.json()) as {
                status?: string;
                results?: Array<{
                  elevation: number;
                  location: { lat: number; lng: number };
                }>;
              };
              if (data.status === 'OK' && data.results && data.results.length >= 2) {
                elevationSummary = buildElevationSummary(
                  data.results.map((r) => ({
                    lat: r.location.lat,
                    lng: r.location.lng,
                    elevation: r.elevation,
                  })),
                  'google-elevation'
                );
              }
            }
          } catch {
            // handled below
          }
        }

        // 3) Flat fallback if Elevation API unavailable
        if (!elevationSummary) {
          elevationSummary = buildElevationSummary(
            downsampledPath.map((p) => ({ lat: p.lat, lng: p.lng, elevation: 0 })),
            'flat-fallback'
          );
        }

        if (!cancelled) {
          onRouteComputed(computedRoute, elevationSummary);
          onLoadingChange(false);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        if (checkQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        onRouteError(
          err instanceof Error
            ? err.message
            : 'No se pudo calcular la ruta con Google Maps.'
        );
        onLoadingChange(false);
      });

    return () => {
      cancelled = true;
    };
  }, [map, routesLib, elevationLib, origin?.lat, origin?.lng, destination?.lat, destination?.lng]);

  // Draw slope-colored polylines when elevation summary updates
  useEffect(() => {
    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];

    if (!map || !elevation || elevation.segments.length === 0) return;

    // Group consecutive segments of same slope category to keep polyline count lean
    const grouped: Array<{ category: SlopeCategory; path: LatLngPoint[] }> = [];
    for (const seg of elevation.segments) {
      const last = grouped[grouped.length - 1];
      if (last && last.category === seg.category) {
        last.path.push(seg.endLatLng);
      } else {
        grouped.push({
          category: seg.category,
          path: [seg.startLatLng, seg.endLatLng],
        });
      }
    }

    // Subtle dark base outline for outdoor contrast
    const baseLine = new google.maps.Polyline({
      path: elevation.samples.map((s) => ({ lat: s.lat, lng: s.lng })),
      geodesic: true,
      strokeColor: '#0f172a',
      strokeOpacity: 0.25,
      strokeWeight: 8,
      zIndex: 1,
      map,
    });
    polylinesRef.current.push(baseLine);

    for (const grp of grouped) {
      const color =
        grp.category === 'uphill'
          ? '#ea580c'
          : grp.category === 'downhill'
          ? '#2563eb'
          : '#0891b2';
      const line = new google.maps.Polyline({
        path: grp.path,
        geodesic: true,
        strokeColor: color,
        strokeOpacity: 0.92,
        strokeWeight: 5,
        zIndex: 2,
        map,
      });
      polylinesRef.current.push(line);
    }

    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, [map, elevation]);

  // Draw covered distance overlay while tracking
  useEffect(() => {
    if (progressPolylineRef.current) {
      progressPolylineRef.current.setMap(null);
      progressPolylineRef.current = null;
    }

    if (!map || !elevation || (!isTracking && coveredDistanceM <= 0)) return;

    const coveredPath: LatLngPoint[] = [];
    for (const s of elevation.samples) {
      if (s.distanceFromStartM <= coveredDistanceM) {
        coveredPath.push({ lat: s.lat, lng: s.lng });
      }
    }
    if (coveredPath.length >= 2) {
      progressPolylineRef.current = new google.maps.Polyline({
        path: coveredPath,
        geodesic: true,
        strokeColor: '#10b981',
        strokeOpacity: 1,
        strokeWeight: 6,
        zIndex: 5,
        map,
      });
    }

    return () => {
      if (progressPolylineRef.current) {
        progressPolylineRef.current.setMap(null);
        progressPolylineRef.current = null;
      }
    };
  }, [map, elevation, coveredDistanceM, isTracking]);

  return null;
};

export const RouteMapView: React.FC<RouteMapViewProps> = ({
  origin,
  destination,
  pinPickMode,
  onMapPickPoint,
  onRouteComputed,
  elevation,
  livePosition,
  liveSlopeCategory,
  liveGradePct,
  coveredDistanceM,
  isTracking,
  routeError,
  onRouteError,
}) => {
  const [isComputing, setIsComputing] = useState(false);
  const [mapType, setMapType] = useState<'roadmap' | 'terrain' | 'hybrid'>('roadmap');

  const handleMapClick = async (ev: { detail: { latLng?: { lat: number; lng: number } | null } }) => {
    if (!pinPickMode || !ev.detail.latLng) return;
    const { lat, lng } = ev.detail.latLng;
    let label = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    try {
      const resp = await fetch(`/api/geocode?lat=${lat}&lng=${lng}`);
      if (resp.status === 429) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      } else if (resp.ok) {
        const data = (await resp.json()) as { address?: string };
        if (data.address) label = data.address;
      }
    } catch {
      // keep coordinate label
    }
    onMapPickPoint({ lat, lng, label }, pinPickMode);
  };

  const toggleMapType = () => {
    setMapType((prev) =>
      prev === 'roadmap' ? 'terrain' : prev === 'terrain' ? 'hybrid' : 'roadmap'
    );
  };

  return (
    <div className="relative w-full h-[460px] lg:h-[580px] rounded-2xl overflow-hidden border border-slate-200 bg-slate-100">
      <GoogleMap
        mapId="DEMO_MAP_ID"
        defaultCenter={origin ? { lat: origin.lat, lng: origin.lng } : DEFAULT_CENTER}
        defaultZoom={14}
        mapTypeId={mapType}
        gestureHandling="greedy"
        streetViewControl={false}
        mapTypeControl={false}
        fullscreenControl={true}
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        onClick={handleMapClick}
        style={{ width: '100%', height: '100%' }}
      >
        <RouteOverlayController
          origin={origin}
          destination={destination}
          onRouteComputed={onRouteComputed}
          elevation={elevation}
          coveredDistanceM={coveredDistanceM}
          isTracking={isTracking}
          onLoadingChange={setIsComputing}
          onRouteError={onRouteError}
        />

        {origin && (
          <AdvancedMarker position={{ lat: origin.lat, lng: origin.lng }} title={`Inicio A: ${origin.label}`}>
            <Pin background="#0891b2" borderColor="#0e7490" glyphColor="#ffffff" glyphText="A" />
          </AdvancedMarker>
        )}

        {destination && (
          <AdvancedMarker position={{ lat: destination.lat, lng: destination.lng }} title={`Meta B: ${destination.label}`}>
            <Pin background="#ea580c" borderColor="#c2410c" glyphColor="#ffffff" glyphText="B" />
          </AdvancedMarker>
        )}

        {livePosition && (isTracking || coveredDistanceM > 0) && (
          <AdvancedMarker position={livePosition} zIndex={50} title="Posición en tiempo real">
            <div className="flex flex-col items-center -translate-y-1">
              <div className="px-2 py-0.5 rounded-md bg-slate-900 text-white text-[11px] font-mono font-semibold shadow-md whitespace-nowrap tabular-nums mb-1">
                {liveGradePct > 0 ? '+' : ''}
                {liveGradePct.toFixed(1)}%{' '}
                {liveSlopeCategory === 'uphill'
                  ? 'Subida'
                  : liveSlopeCategory === 'downhill'
                  ? 'Bajada'
                  : 'Plano'}
              </div>
              <div className="w-6 h-6 rounded-full bg-emerald-500 border-2 border-white shadow-lg flex items-center justify-center">
                <Navigation className="w-3 h-3 text-white fill-white" />
              </div>
            </div>
          </AdvancedMarker>
        )}
      </GoogleMap>

      {/* Top-left map type & status overlay */}
      <div className="absolute top-3 left-3 z-10 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={toggleMapType}
          className="h-9 px-3 rounded-xl bg-white/95 backdrop-blur border border-slate-200 text-xs font-semibold text-slate-800 shadow-sm hover:bg-white flex items-center gap-1.5 transition-colors"
        >
          <Layers className="w-3.5 h-3.5 text-cyan-700" />
          <span>
            Vista:{' '}
            {mapType === 'roadmap'
              ? 'Mapa'
              : mapType === 'terrain'
              ? 'Relieve'
              : 'Satélite'}
          </span>
        </button>

        {pinPickMode && (
          <div className="h-9 px-3 rounded-xl bg-slate-900/95 text-white text-xs font-medium flex items-center shadow-sm">
            Haz clic en el mapa para fijar el Punto {pinPickMode}
          </div>
        )}

        {isComputing && (
          <div className="h-9 px-3 rounded-xl bg-white/95 backdrop-blur border border-slate-200 text-xs font-medium text-slate-700 flex items-center gap-1.5 shadow-sm">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-600" />
            <span>Calculando ruta y pendientes...</span>
          </div>
        )}
      </div>

      {/* Bottom-left compact slope legend */}
      <div className="absolute bottom-3 left-3 z-10 bg-white/95 backdrop-blur border border-slate-200 rounded-xl px-3 py-2 text-[11px] font-medium text-slate-700 shadow-sm flex items-center gap-3">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-1 rounded-full bg-orange-600" />
          Subida
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-1 rounded-full bg-cyan-600" />
          Plano
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-1 rounded-full bg-blue-600" />
          Bajada
        </span>
      </div>

      {routeError && (
        <div className="absolute bottom-14 left-3 right-3 z-10 bg-red-50 border border-red-200 text-red-900 rounded-xl px-4 py-2.5 text-xs font-medium shadow-sm">
          {routeError}
        </div>
      )}
    </div>
  );
};

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import {
  Play,
  Pause,
  Square,
  RotateCcw,
  ArrowUpDown,
  Footprints,
  Flame,
  Gauge,
  Clock,
  TrendingUp,
  AlertCircle,
} from 'lucide-react';
import type {
  ActivityMode,
  CompletedSession,
  ComputedRouteData,
  ElevationSummary,
  RoutePoint,
  TrackingSource,
  UserProfile,
  WeatherConditions,
} from './types';
import {
  calculateCaloriesForRoute,
  formatDurationClock,
  formatTimeOfDay,
  haversineDistanceMeters,
  interpolateRunnerAtDistance,
} from './utils/caloriesEngine';
import { PlaceSearchInput } from './components/PlaceSearchInput';
import { RouteMapView } from './components/RouteMapView';
import { ElevationProfileChart } from './components/ElevationProfileChart';
import { BiometricProfilePanel } from './components/BiometricProfilePanel';
import { WeatherAndFactorsCard } from './components/WeatherAndFactorsCard';
import { SessionHistoryList } from './components/SessionHistoryList';

const HISTORY_STORAGE_KEY = 'calories_burned_counter_sessions_v1';
const PROFILE_STORAGE_KEY = 'calories_burned_counter_profile_v1';

const DEFAULT_ORIGIN: RoutePoint = {
  lat: 40.4138,
  lng: -3.6921,
  label: 'Paseo del Prado, Madrid (Punto A)',
};

const DEFAULT_DESTINATION: RoutePoint = {
  lat: 40.4212,
  lng: -3.6815,
  label: 'Parque del Retiro — Paseo de Coches, Madrid (Punto B)',
};

const DEFAULT_PROFILE: UserProfile = {
  sex: 'female',
  age: 29,
  weightKg: 62,
  heightCm: 166,
  extraLoadKg: 0,
  surface: 'asphalt',
};

const DEFAULT_WEATHER: WeatherConditions = {
  temperatureC: 19.5,
  feelsLikeC: 19.5,
  relativeHumidity: 48,
  windSpeedKmh: 9,
  windDirectionCardinal: 'OESTE',
  conditionText: 'Despejado',
  uvIndex: 3,
  source: 'manual',
};

export default function App() {
  // Maps API key + Demo quota handling (Tier 1 & Tier 2)
  const [mapsApiKey, setMapsApiKey] = useState<string>(
    () => (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || ''
  );
  const [isLoadingKey, setIsLoadingKey] = useState<boolean>(!mapsApiKey);
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  useEffect(() => {
    if (mapsApiKey) {
      setIsLoadingKey(false);
      return;
    }
    let cancelled = false;
    fetch('/api/maps-config')
      .then((r) => r.json())
      .then((data: { apiKey?: string }) => {
        if (!cancelled && data.apiKey) {
          setMapsApiKey(data.apiKey);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setIsLoadingKey(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mapsApiKey]);

  // Hero image fallback
  const [heroImgError, setHeroImgError] = useState(false);

  // Route & Points A -> B
  const [origin, setOrigin] = useState<RoutePoint | null>(DEFAULT_ORIGIN);
  const [destination, setDestination] = useState<RoutePoint | null>(DEFAULT_DESTINATION);
  const [pinPickMode, setPinPickMode] = useState<'A' | 'B' | null>(null);
  const [isLocatingOrigin, setIsLocatingOrigin] = useState(false);
  const [routeData, setRouteData] = useState<ComputedRouteData | null>(null);
  const [elevation, setElevation] = useState<ElevationSummary | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);

  // Activity & User Biometrics
  const [profile, setProfile] = useState<UserProfile>(() => {
    try {
      const saved = localStorage.getItem(PROFILE_STORAGE_KEY);
      if (saved) return { ...DEFAULT_PROFILE, ...JSON.parse(saved) };
    } catch {
      // ignore
    }
    return DEFAULT_PROFILE;
  });

  useEffect(() => {
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    } catch {
      // ignore
    }
  }, [profile]);

  const [activityMode, setActivityMode] = useState<ActivityMode>('jog');
  const [targetSpeedKmh, setTargetSpeedKmh] = useState<number>(9.2);

  const handleActivityModeChange = (mode: ActivityMode) => {
    setActivityMode(mode);
    setTargetSpeedKmh(mode === 'jog' ? 9.2 : 4.8);
  };

  // Weather Conditions (Google Weather API)
  const [weather, setWeather] = useState<WeatherConditions>(DEFAULT_WEATHER);
  const [isLoadingWeather, setIsLoadingWeather] = useState(false);

  const fetchWeatherForLocation = useCallback(async (lat: number, lng: number) => {
    setIsLoadingWeather(true);
    try {
      const resp = await fetch(`/api/weather?lat=${lat}&lng=${lng}`);
      if (resp.status === 429) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        return;
      }
      if (!resp.ok) return;
      const data = (await resp.json()) as {
        error?: { status?: string };
        temperature?: { degrees?: number };
        feelsLikeTemperature?: { degrees?: number };
        relativeHumidity?: number;
        wind?: {
          speed?: { value?: number };
          direction?: { cardinal?: string };
        };
        weatherCondition?: { description?: { text?: string } };
        uvIndex?: number;
      };
      if (data.error?.status === 'RESOURCE_EXHAUSTED') {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        return;
      }
      if (typeof data.temperature?.degrees === 'number') {
        setWeather({
          temperatureC: data.temperature.degrees,
          feelsLikeC: data.feelsLikeTemperature?.degrees ?? data.temperature.degrees,
          relativeHumidity: data.relativeHumidity ?? 50,
          windSpeedKmh: data.wind?.speed?.value ?? 8,
          windDirectionCardinal: data.wind?.direction?.cardinal ?? 'N',
          conditionText: data.weatherCondition?.description?.text ?? 'Condición actual',
          uvIndex: data.uvIndex ?? 2,
          source: 'google-weather',
          fetchedAt: new Date().toISOString(),
        });
      }
    } catch {
      // keep existing weather values gracefully
    } finally {
      setIsLoadingWeather(false);
    }
  }, []);

  useEffect(() => {
    if (origin) {
      void fetchWeatherForLocation(origin.lat, origin.lng);
    }
  }, [origin?.lat, origin?.lng, fetchWeatherForLocation]);

  // Live Real-Time Tracking State
  const [trackingSource, setTrackingSource] = useState<TrackingSource>('simulated');
  const [simMultiplier, setSimMultiplier] = useState<1 | 5 | 15>(5);
  const [isTracking, setIsTracking] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [startTimeIso, setStartTimeIso] = useState<string | null>(null);
  const [endTimeIso, setEndTimeIso] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [coveredDistanceM, setCoveredDistanceM] = useState(0);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [lastFinishedBanner, setLastFinishedBanner] = useState<CompletedSession | null>(null);

  const gpsWatchIdRef = useRef<number | null>(null);
  const lastGpsPointRef = useRef<{ lat: number; lng: number } | null>(null);

  // Completed Sessions History
  const [sessions, setSessions] = useState<CompletedSession[]>(() => {
    try {
      const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
      if (raw) return JSON.parse(raw) as CompletedSession[];
    } catch {
      // ignore
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(sessions));
    } catch {
      // ignore
    }
  }, [sessions]);

  const totalRouteDistM = useMemo(() => {
    if (elevation && elevation.samples.length > 0) {
      return elevation.samples[elevation.samples.length - 1].distanceFromStartM || routeData?.distanceMeters || 0;
    }
    return routeData?.distanceMeters ?? 0;
  }, [elevation, routeData]);

  // Full Route Preview Estimate (before starting or for total projection)
  const routeEstimateBreakdown = useMemo(() => {
    if (!elevation || elevation.segments.length === 0) return null;
    return calculateCaloriesForRoute({
      profile,
      mode: activityMode,
      speedKmh: targetSpeedKmh,
      elevation,
      weather,
    });
  }, [profile, activityMode, targetSpeedKmh, elevation, weather]);

  // Live Active Breakdown (based on actual coveredDistanceM & elapsedSeconds)
  const liveBreakdown = useMemo(() => {
    if (!elevation || elevation.segments.length === 0) return null;
    if (!startTimeIso && coveredDistanceM === 0) return routeEstimateBreakdown;
    return calculateCaloriesForRoute({
      profile,
      mode: activityMode,
      speedKmh: targetSpeedKmh,
      elevation,
      weather,
      coveredDistanceM,
      elapsedSeconds,
    });
  }, [
    elevation,
    startTimeIso,
    coveredDistanceM,
    elapsedSeconds,
    routeEstimateBreakdown,
    profile,
    activityMode,
    targetSpeedKmh,
    weather,
  ]);

  const liveRunnerState = useMemo(() => {
    if (!elevation) {
      return {
        position: origin ? { lat: origin.lat, lng: origin.lng } : null,
        elevationM: 0,
        gradePercent: 0,
        category: 'flat' as const,
        progressPct: 0,
      };
    }
    return interpolateRunnerAtDistance(
      elevation.samples,
      elevation.segments,
      coveredDistanceM
    );
  }, [elevation, coveredDistanceM, origin]);

  const finishTracking = useCallback(
    (finalCoveredM?: number, finalElapsedSec?: number) => {
      if (gpsWatchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(gpsWatchIdRef.current);
        gpsWatchIdRef.current = null;
      }
      const endIso = new Date().toISOString();
      setIsTracking(false);
      setIsPaused(false);
      setEndTimeIso(endIso);

      const usedDist = finalCoveredM ?? coveredDistanceM;
      const usedElapsed = Math.max(1, finalElapsedSec ?? elapsedSeconds);

      if (elevation && startTimeIso) {
        const finalCalc = calculateCaloriesForRoute({
          profile,
          mode: activityMode,
          speedKmh: targetSpeedKmh,
          elevation,
          weather,
          coveredDistanceM: usedDist,
          elapsedSeconds: usedElapsed,
        });

        const avgSpeed = usedDist > 0 ? (usedDist / 1000) / (usedElapsed / 3600) : targetSpeedKmh;
        const avgPace = avgSpeed > 0.5 ? 60 / avgSpeed : 0;

        const completed: CompletedSession = {
          id: `ses-${Date.now()}`,
          originLabel: origin?.label ?? 'Punto A',
          destinationLabel: destination?.label ?? 'Punto B',
          activityMode,
          startTimeIso,
          endTimeIso: endIso,
          durationSeconds: usedElapsed,
          distanceMeters: usedDist,
          avgPaceMinPerKm: avgPace,
          avgSpeedKmh: avgSpeed,
          totalGainM: elevation.totalGainM,
          totalLossM: elevation.totalLossM,
          temperatureC: weather.temperatureC,
          humidityPct: weather.relativeHumidity,
          totalKcal: finalCalc.totalKcal,
          netKcal: finalCalc.netActivityKcal,
          uphillKcal: finalCalc.uphillKcal,
          flatKcal: finalCalc.flatKcal,
          downhillKcal: finalCalc.downhillKcal,
          sex: profile.sex,
          age: profile.age,
          weightKg: profile.weightKg,
        };
        setSessions((prev) => [completed, ...prev]);
        setLastFinishedBanner(completed);
      }
    },
    [
      coveredDistanceM,
      elapsedSeconds,
      elevation,
      startTimeIso,
      profile,
      activityMode,
      targetSpeedKmh,
      weather,
      origin?.label,
      destination?.label,
    ]
  );

  // Real-time 1s timer & simulation advance
  useEffect(() => {
    if (!isTracking || isPaused) return;

    const timer = window.setInterval(() => {
      if (trackingSource === 'simulated') {
        const speedMs = targetSpeedKmh / 3.6;
        const deltaSimSec = simMultiplier;
        const deltaDist = speedMs * deltaSimSec;

        setElapsedSeconds((prevSec) => {
          const nextSec = prevSec + deltaSimSec;
          setCoveredDistanceM((prevDist) => {
            const nextDist = Math.min(totalRouteDistM, prevDist + deltaDist);
            if (totalRouteDistM > 0 && nextDist >= totalRouteDistM) {
              // Arrived at Point B! Finish automatically
              window.setTimeout(() => finishTracking(totalRouteDistM, nextSec), 0);
            }
            return nextDist;
          });
          return nextSec;
        });
      } else {
        // Real GPS mode increments wall clock 1s per second
        setElapsedSeconds((prev) => prev + 1);
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [
    isTracking,
    isPaused,
    trackingSource,
    targetSpeedKmh,
    simMultiplier,
    totalRouteDistM,
    finishTracking,
  ]);

  // Real GPS watchPosition effect when trackingSource === 'gps'
  useEffect(() => {
    if (!isTracking || isPaused || trackingSource !== 'gps') {
      if (gpsWatchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(gpsWatchIdRef.current);
        gpsWatchIdRef.current = null;
      }
      return;
    }

    if (!navigator.geolocation) {
      setGpsError('Tu navegador no soporta geolocalización GPS en tiempo real.');
      return;
    }

    setGpsError(null);
    gpsWatchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const current = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        if (lastGpsPointRef.current) {
          const stepM = haversineDistanceMeters(lastGpsPointRef.current, current);
          if (stepM >= 2 && stepM < 120) {
            setCoveredDistanceM((prev) => Math.min(totalRouteDistM || prev + stepM, prev + stepM));
          }
        }
        lastGpsPointRef.current = current;
      },
      (err) => {
        setGpsError(
          err.code === err.PERMISSION_DENIED
            ? 'Permiso de GPS denegado. Puedes usar el modo Simulación en ruta.'
            : 'No se pudo obtener señal GPS precisa.'
        );
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 10000 }
    );

    return () => {
      if (gpsWatchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(gpsWatchIdRef.current);
        gpsWatchIdRef.current = null;
      }
    };
  }, [isTracking, isPaused, trackingSource, totalRouteDistM]);

  const handleStartTracking = () => {
    if (!elevation || totalRouteDistM <= 0) return;
    setLastFinishedBanner(null);
    setEndTimeIso(null);
    setStartTimeIso(new Date().toISOString());
    setElapsedSeconds(0);
    setCoveredDistanceM(0);
    lastGpsPointRef.current = null;
    setIsPaused(false);
    setIsTracking(true);
  };

  const handleResetTracking = () => {
    if (gpsWatchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(gpsWatchIdRef.current);
      gpsWatchIdRef.current = null;
    }
    setIsTracking(false);
    setIsPaused(false);
    setStartTimeIso(null);
    setEndTimeIso(null);
    setElapsedSeconds(0);
    setCoveredDistanceM(0);
    setLastFinishedBanner(null);
    setGpsError(null);
  };

  const handleSwapPoints = () => {
    if (isTracking) return;
    const prevA = origin;
    const prevB = destination;
    setOrigin(prevB);
    setDestination(prevA);
  };

  const handleUseCurrentGpsForOrigin = () => {
    if (!navigator.geolocation || isTracking) return;
    setIsLocatingOrigin(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        let label = `Mi ubicación (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
        try {
          const resp = await fetch(`/api/geocode?lat=${lat}&lng=${lng}`);
          if (resp.ok) {
            const data = (await resp.json()) as { address?: string };
            if (data.address) label = data.address;
          }
        } catch {
          // ignore
        }
        setOrigin({ lat, lng, label });
        setIsLocatingOrigin(false);
      },
      () => {
        setIsLocatingOrigin(false);
        setRouteError('No pudimos acceder a tu GPS. Selecciona un punto en el mapa o escribe una dirección.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleMapPickPoint = (point: RoutePoint, target: 'A' | 'B') => {
    if (isTracking) return;
    if (target === 'A') setOrigin(point);
    else setDestination(point);
    setPinPickMode(null);
  };

  const handleRouteComputed = useCallback(
    (route: ComputedRouteData | null, elev: ElevationSummary | null) => {
      setRouteData(route);
      setElevation(elev);
    },
    []
  );

  const estimatedMinutesTotal =
    totalRouteDistM > 0 ? Math.round((totalRouteDistM / 1000 / targetSpeedKmh) * 60) : 0;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Mandatory Demo Key Quota Banner */}
      {quotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#inicio"
            className="font-display text-base sm:text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            CALORIES BURNED COUNTER
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a
              href="#ruta-mapa"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Ruta y Mapa
            </a>
            <a
              href="#perfil-biometrico"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Perfil Biométrico
            </a>
            <a
              href="#analisis-metabolico"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Clima y Desglose
            </a>
            <a
              href="#historial"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Historial
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            {!isTracking ? (
              <button
                type="button"
                onClick={handleStartTracking}
                disabled={!elevation || totalRouteDistM <= 0}
                className="h-10 px-4 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                Iniciar recorrido
              </button>
            ) : (
              <button
                type="button"
                onClick={() => finishTracking()}
                className="h-10 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                Finalizar recorrido
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-8">
        {/* Hero Overview with First Attached Image */}
        <section
          id="inicio"
          className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
            <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div>
                <p className="text-xs font-semibold text-cyan-700 mb-2">
                  Google Maps · Pendientes · Clima en tiempo real · Biomecánica personal
                </p>
                <h1
                  className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 leading-tight"
                  style={{ textWrap: 'balance' }}
                >
                  Calcula las kilocalorías reales quemadas de un punto A a un punto B
                </h1>
                <p className="text-sm sm:text-base text-slate-600 mt-3 max-w-2xl leading-relaxed">
                  Traza tu ruta peatonal sobre Google Maps para caminar o trotar. Analizamos cada tramo de subida, bajada y terreno plano, la temperatura ambiental, humedad, viento, altitud, sexo, edad y peso, registrando el instante exacto de inicio y finalización.
                </p>
              </div>

              {/* 4-column unboxed summary strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-slate-100 tabular-nums">
                <div>
                  <div className="text-xs text-slate-500">Distancia de ruta</div>
                  <div className="text-lg font-bold font-mono text-slate-900 mt-0.5">
                    {(totalRouteDistM / 1000).toFixed(2)} km
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Desnivel positivo</div>
                  <div className="text-lg font-bold font-mono text-orange-600 mt-0.5">
                    +{elevation?.totalGainM.toFixed(0) ?? 0} m
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Temperatura actual</div>
                  <div className="text-lg font-bold font-mono text-cyan-700 mt-0.5">
                    {weather.temperatureC.toFixed(1)} °C
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Estimación total</div>
                  <div className="text-lg font-bold font-mono text-slate-900 mt-0.5">
                    {routeEstimateBreakdown
                      ? `${routeEstimateBreakdown.totalKcal.toFixed(0)} kcal`
                      : '-- kcal'}
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 relative min-h-[240px] lg:min-h-full bg-slate-100">
              {!heroImgError ? (
                <img
                  src="/assets/aistudio/29c965ea-cba5-4873-b890-1eacad44cb44_fcde5b37.png"
                  alt="Mujer trotando por un parque urbano soleado con reloj deportivo"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgError(true)}
                  className="w-full h-full object-cover object-center lg:absolute lg:inset-0"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-cyan-600 to-teal-800 text-white p-6">
                  <Flame className="w-14 h-14 opacity-85" />
                </div>
              )}
              <div className="absolute inset-x-0 bottom-0 p-4 bg-gradient-to-t from-slate-950/80 via-slate-950/35 to-transparent text-white flex items-center justify-between text-xs">
                <span className="font-medium">
                  Modo activo: {activityMode === 'jog' ? 'Trote / Carrera' : 'Caminata'} ({targetSpeedKmh.toFixed(1)} km/h)
                </span>
                <span className="font-mono tabular-nums">
                  ~{estimatedMinutesTotal} min estimados
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Completion Alert Banner when finishing a session */}
        {lastFinishedBanner && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm font-bold text-emerald-950">
                Recorrido finalizado y guardado en tu historial
              </p>
              <p className="text-xs text-emerald-800 mt-0.5 tabular-nums">
                Inicio: {formatTimeOfDay(lastFinishedBanner.startTimeIso)} · Finalización:{' '}
                {formatTimeOfDay(lastFinishedBanner.endTimeIso)} · Duración:{' '}
                {formatDurationClock(lastFinishedBanner.durationSeconds)} · Distancia:{' '}
                {(lastFinishedBanner.distanceMeters / 1000).toFixed(2)} km
              </p>
            </div>
            <div className="text-right tabular-nums">
              <span className="text-2xl font-extrabold font-mono text-emerald-700">
                {lastFinishedBanner.totalKcal.toFixed(1)} kcal
              </span>
              <span className="block text-[11px] text-emerald-800">
                ({lastFinishedBanner.netKcal.toFixed(1)} kcal activas netas)
              </span>
            </div>
          </div>
        )}

        {/* Main Interactive Route & Real-Time Tracker Workspace */}
        {isLoadingKey ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-sm text-slate-500">
            Cargando configuración de Google Maps Platform...
          </div>
        ) : !mapsApiKey ? (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-6 text-sm text-amber-900 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-amber-700" />
            <div>
              <p className="font-semibold">Falta la clave de Google Maps Platform</p>
              <p className="mt-1">
                Activa Google Maps desde el panel de configuración de AI Studio o define{' '}
                <code className="font-mono">VITE_GOOGLE_MAPS_API_KEY</code> en tus variables de entorno.
              </p>
            </div>
          </div>
        ) : (
          <APIProvider apiKey={mapsApiKey} language="es" region="ES">
            <section
              id="ruta-mapa"
              className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
            >
              {/* Left Column: Route Planner + Real-Time Session Controls */}
              <div className="lg:col-span-4 space-y-5">
                <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <h2 className="text-base font-bold text-slate-900">
                      Ruta de Punto A a Punto B
                    </h2>
                    <button
                      type="button"
                      onClick={handleSwapPoints}
                      disabled={isTracking}
                      className="h-8 px-2.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 inline-flex items-center gap-1 transition-colors disabled:opacity-40"
                    >
                      <ArrowUpDown className="w-3.5 h-3.5" />
                      <span>Invertir</span>
                    </button>
                  </div>

                  <PlaceSearchInput
                    id="input-origin"
                    label="Punto A (Inicio)"
                    markerLetter="A"
                    value={origin}
                    placeholder="Buscar dirección o lugar de inicio..."
                    isMapPickActive={pinPickMode === 'A'}
                    onToggleMapPick={() =>
                      setPinPickMode((prev) => (prev === 'A' ? null : 'A'))
                    }
                    onSelectPoint={(pt) => setOrigin(pt)}
                    onUseCurrentLocation={handleUseCurrentGpsForOrigin}
                    isLocating={isLocatingOrigin}
                    disabled={isTracking}
                  />

                  <PlaceSearchInput
                    id="input-destination"
                    label="Punto B (Finalización)"
                    markerLetter="B"
                    value={destination}
                    placeholder="Buscar destino del recorrido..."
                    isMapPickActive={pinPickMode === 'B'}
                    onToggleMapPick={() =>
                      setPinPickMode((prev) => (prev === 'B' ? null : 'B'))
                    }
                    onSelectPoint={(pt) => setDestination(pt)}
                    disabled={isTracking}
                  />

                  {/* Activity Mode: Walk vs Jog */}
                  <div className="pt-2 border-t border-slate-100 space-y-3">
                    <span className="block text-xs font-semibold text-slate-700">
                      Tipo de desplazamiento
                    </span>
                    <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
                      <button
                        type="button"
                        onClick={() => handleActivityModeChange('walk')}
                        className={`h-10 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                          activityMode === 'walk'
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Footprints className="w-4 h-4 text-cyan-600" />
                        <span>Caminar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleActivityModeChange('jog')}
                        className={`h-10 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                          activityMode === 'jog'
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Flame className="w-4 h-4 text-orange-600" />
                        <span>Trotar</span>
                      </button>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs text-slate-600 mb-1 tabular-nums">
                        <label htmlFor="range-speed">Velocidad promedio</label>
                        <span className="font-mono font-semibold text-slate-900">
                          {targetSpeedKmh.toFixed(1)} km/h ({(60 / targetSpeedKmh).toFixed(1)} min/km)
                        </span>
                      </div>
                      <input
                        id="range-speed"
                        type="range"
                        min={activityMode === 'walk' ? 2.5 : 6.0}
                        max={activityMode === 'walk' ? 7.5 : 16.5}
                        step={0.1}
                        value={targetSpeedKmh}
                        onChange={(e) => setTargetSpeedKmh(Number(e.target.value))}
                        className="w-full accent-cyan-600"
                      />
                    </div>
                  </div>
                </div>

                {/* Real-Time Tracking Controls & Timestamps */}
                <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                      {isTracking && !isPaused && (
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                      )}
                      <span>Seguimiento en tiempo real</span>
                    </h2>
                    <span className="text-xs font-mono text-slate-500 tabular-nums">
                      {isTracking
                        ? isPaused
                          ? 'En pausa'
                          : 'Activo'
                        : endTimeIso
                        ? 'Finalizado'
                        : 'Listo'}
                    </span>
                  </div>

                  {/* Tracking Source Selector */}
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
                      <button
                        type="button"
                        disabled={isTracking}
                        onClick={() => setTrackingSource('simulated')}
                        className={`h-9 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          trackingSource === 'simulated'
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Simulación en ruta
                      </button>
                      <button
                        type="button"
                        disabled={isTracking}
                        onClick={() => setTrackingSource('gps')}
                        className={`h-9 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          trackingSource === 'gps'
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        GPS en vivo
                      </button>
                    </div>

                    {trackingSource === 'simulated' && (
                      <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
                        <span>Velocidad de reproducción:</span>
                        <div className="flex items-center gap-1">
                          {([1, 5, 15] as const).map((mult) => (
                            <button
                              key={mult}
                              type="button"
                              onClick={() => setSimMultiplier(mult)}
                              className={`px-2 py-1 rounded-md font-mono font-semibold transition-colors ${
                                simMultiplier === mult
                                  ? 'bg-slate-900 text-white'
                                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                              }`}
                            >
                              {mult}×
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {gpsError && (
                      <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                        {gpsError}
                      </p>
                    )}
                  </div>

                  {/* Exact Start & End Timestamps */}
                  <div className="grid grid-cols-2 gap-3 bg-slate-50 border border-slate-100 rounded-xl p-3 tabular-nums">
                    <div>
                      <span className="block text-[11px] text-slate-500">
                        Momento de inicio
                      </span>
                      <span className="font-mono text-sm font-bold text-slate-900">
                        {formatTimeOfDay(startTimeIso)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-slate-500">
                        Momento de finalización
                      </span>
                      <span className="font-mono text-sm font-bold text-slate-900">
                        {formatTimeOfDay(endTimeIso)}
                      </span>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2">
                    {!isTracking ? (
                      <button
                        type="button"
                        onClick={handleStartTracking}
                        disabled={!elevation || totalRouteDistM <= 0}
                        className="flex-1 h-11 px-4 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                      >
                        <Play className="w-4 h-4 fill-white" />
                        <span>Iniciar recorrido</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => setIsPaused((p) => !p)}
                          className="flex-1 h-11 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                        >
                          {isPaused ? (
                            <>
                              <Play className="w-4 h-4 fill-white" />
                              <span>Reanudar</span>
                            </>
                          ) : (
                            <>
                              <Pause className="w-4 h-4" />
                              <span>Pausar</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => finishTracking()}
                          className="flex-1 h-11 px-3 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Square className="w-4 h-4 fill-white" />
                          <span>Finalizar</span>
                        </button>
                      </>
                    )}

                    {(startTimeIso || coveredDistanceM > 0) && (
                      <button
                        type="button"
                        onClick={handleResetTracking}
                        title="Reiniciar contador"
                        className="h-11 w-11 rounded-xl border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 inline-flex items-center justify-center transition-colors"
                      >
                        <RotateCcw className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Right Column: Live Telemetry Strip + Google Map + Elevation Profile */}
              <div className="lg:col-span-8 space-y-5">
                {/* 4-Column Live Telemetry KPI Row */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
                  <div className="bg-white border border-slate-200 rounded-2xl p-4">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>Calorías quemadas</span>
                      <Flame className="w-4 h-4 text-orange-600" />
                    </div>
                    <div className="text-2xl font-extrabold font-mono text-orange-600 mt-1">
                      {liveBreakdown ? liveBreakdown.totalKcal.toFixed(1) : '0.0'}
                      <span className="text-xs font-semibold text-slate-500 ml-1">kcal</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {liveBreakdown ? `${liveBreakdown.kcalPerMin.toFixed(1)} kcal/min` : '--'}
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-2xl p-4">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>Distancia recorrida</span>
                      <Gauge className="w-4 h-4 text-cyan-600" />
                    </div>
                    <div className="text-2xl font-extrabold font-mono text-slate-900 mt-1">
                      {startTimeIso
                        ? (coveredDistanceM / 1000).toFixed(2)
                        : (totalRouteDistM / 1000).toFixed(2)}
                      <span className="text-xs font-semibold text-slate-500 ml-1">km</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {startTimeIso
                        ? `${liveRunnerState.progressPct.toFixed(0)}% de ${(totalRouteDistM / 1000).toFixed(2)} km`
                        : 'Longitud total de ruta'}
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-2xl p-4">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>Pendiente y altitud</span>
                      <TrendingUp className="w-4 h-4 text-blue-600" />
                    </div>
                    <div className="text-2xl font-extrabold font-mono text-slate-900 mt-1">
                      {liveRunnerState.gradePercent > 0 ? '+' : ''}
                      {liveRunnerState.gradePercent.toFixed(1)}%
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {liveRunnerState.elevationM.toFixed(0)} m alt ·{' '}
                      {liveRunnerState.category === 'uphill'
                        ? 'Subida'
                        : liveRunnerState.category === 'downhill'
                        ? 'Bajada'
                        : 'Plano'}
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-2xl p-4">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>Tiempo transcurrido</span>
                      <Clock className="w-4 h-4 text-slate-600" />
                    </div>
                    <div className="text-2xl font-extrabold font-mono text-slate-900 mt-1">
                      {formatDurationClock(
                        startTimeIso ? elapsedSeconds : estimatedMinutesTotal * 60
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {startTimeIso ? 'Cronómetro activo' : 'Duración estimada'}
                    </div>
                  </div>
                </div>

                {/* Google Map */}
                <RouteMapView
                  origin={origin}
                  destination={destination}
                  pinPickMode={pinPickMode}
                  onMapPickPoint={handleMapPickPoint}
                  onRouteComputed={handleRouteComputed}
                  elevation={elevation}
                  livePosition={liveRunnerState.position}
                  liveSlopeCategory={liveRunnerState.category}
                  liveGradePct={liveRunnerState.gradePercent}
                  coveredDistanceM={coveredDistanceM}
                  isTracking={isTracking}
                  routeError={routeError}
                  onRouteError={setRouteError}
                />

                {/* Elevation Profile Chart */}
                <ElevationProfileChart
                  elevation={elevation}
                  progressPct={startTimeIso ? liveRunnerState.progressPct : 0}
                  isTracking={isTracking}
                />
              </div>
            </section>
          </APIProvider>
        )}

        {/* Biometric Profile Panel (with second attached image) */}
        <BiometricProfilePanel
          profile={profile}
          onChange={setProfile}
          disabled={false}
        />

        {/* Weather & Detailed Metabolic Breakdown */}
        <WeatherAndFactorsCard
          weather={weather}
          onWeatherChange={setWeather}
          onRefreshWeather={() => {
            if (origin) void fetchWeatherForLocation(origin.lat, origin.lng);
          }}
          isLoadingWeather={isLoadingWeather}
          breakdown={liveBreakdown}
          elevation={elevation}
          isPreviewEstimate={!startTimeIso && coveredDistanceM === 0}
        />

        {/* Completed Sessions History */}
        <SessionHistoryList
          sessions={sessions}
          onDeleteSession={(id) =>
            setSessions((prev) => prev.filter((s) => s.id !== id))
          }
          onClearAll={() => setSessions([])}
        />
      </main>

      <footer className="border-t border-slate-200 bg-white py-6 px-4 sm:px-6 text-xs text-slate-500">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <span>
            CALORIES BURNED COUNTER · Cálculo metabólico basado en Minetti et al. y Mifflin-St Jeor
          </span>
          <span>
            Mapas, rutas, elevación y clima con tecnología Google Maps Platform
          </span>
        </div>
      </footer>
    </div>
  );
}

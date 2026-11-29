import type {
  ActivityMode,
  CalorieBreakdown,
  ElevationSample,
  ElevationSummary,
  LatLngPoint,
  RouteSegment,
  SlopeCategory,
  SurfaceType,
  UserProfile,
  WeatherConditions,
} from '../types';

const EARTH_RADIUS_M = 6371000;

export function haversineDistanceMeters(a: LatLngPoint, b: LatLngPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function classifySlope(gradePercent: number): SlopeCategory {
  if (gradePercent > 1.5) return 'uphill';
  if (gradePercent < -1.5) return 'downhill';
  return 'flat';
}

export function buildElevationSummary(
  rawSamples: Array<{ lat: number; lng: number; elevation: number }>,
  source: 'google-elevation' | 'flat-fallback' = 'google-elevation'
): ElevationSummary {
  if (rawSamples.length < 2) {
    const elev = rawSamples[0]?.elevation ?? 0;
    return {
      samples: rawSamples.map((s) => ({
        lat: s.lat,
        lng: s.lng,
        elevationM: s.elevation,
        distanceFromStartM: 0,
      })),
      segments: [],
      totalGainM: 0,
      totalLossM: 0,
      minElevationM: elev,
      maxElevationM: elev,
      avgElevationM: elev,
      maxUphillGradePct: 0,
      maxDownhillGradePct: 0,
      uphillDistanceM: 0,
      flatDistanceM: 0,
      downhillDistanceM: 0,
      source,
    };
  }

  const samples: ElevationSample[] = [];
  let cumulativeDist = 0;

  for (let i = 0; i < rawSamples.length; i++) {
    if (i > 0) {
      cumulativeDist += haversineDistanceMeters(rawSamples[i - 1], rawSamples[i]);
    }
    samples.push({
      lat: rawSamples[i].lat,
      lng: rawSamples[i].lng,
      elevationM: rawSamples[i].elevation,
      distanceFromStartM: cumulativeDist,
    });
  }

  const segments: RouteSegment[] = [];
  let totalGainM = 0;
  let totalLossM = 0;
  let minElevationM = samples[0].elevationM;
  let maxElevationM = samples[0].elevationM;
  let elevSum = samples[0].elevationM;
  let maxUphillGradePct = 0;
  let maxDownhillGradePct = 0;
  let uphillDistanceM = 0;
  let flatDistanceM = 0;
  let downhillDistanceM = 0;

  for (let i = 1; i < samples.length; i++) {
    const prev = samples[i - 1];
    const curr = samples[i];
    const dist = Math.max(0.5, curr.distanceFromStartM - prev.distanceFromStartM);
    const elevChange = curr.elevationM - prev.elevationM;
    const rawGradePct = (elevChange / dist) * 100;
    const clampedGradePct = Math.max(-45, Math.min(45, rawGradePct));
    const category = classifySlope(clampedGradePct);

    if (elevChange > 0) totalGainM += elevChange;
    if (elevChange < 0) totalLossM += Math.abs(elevChange);

    if (curr.elevationM < minElevationM) minElevationM = curr.elevationM;
    if (curr.elevationM > maxElevationM) maxElevationM = curr.elevationM;
    elevSum += curr.elevationM;

    if (clampedGradePct > maxUphillGradePct) maxUphillGradePct = clampedGradePct;
    if (clampedGradePct < maxDownhillGradePct) maxDownhillGradePct = clampedGradePct;

    if (category === 'uphill') uphillDistanceM += dist;
    else if (category === 'downhill') downhillDistanceM += dist;
    else flatDistanceM += dist;

    segments.push({
      index: i - 1,
      startDistM: prev.distanceFromStartM,
      endDistM: curr.distanceFromStartM,
      distanceM: dist,
      startElevationM: prev.elevationM,
      endElevationM: curr.elevationM,
      elevationChangeM: elevChange,
      gradePercent: clampedGradePct,
      category,
      startLatLng: { lat: prev.lat, lng: prev.lng },
      endLatLng: { lat: curr.lat, lng: curr.lng },
    });
  }

  return {
    samples,
    segments,
    totalGainM,
    totalLossM,
    minElevationM,
    maxElevationM,
    avgElevationM: elevSum / samples.length,
    maxUphillGradePct,
    maxDownhillGradePct,
    uphillDistanceM,
    flatDistanceM,
    downhillDistanceM,
    source,
  };
}

/**
 * Mifflin-St Jeor Basal Metabolic Rate (kcal / min)
 */
export function calculateBmrPerMinute(profile: UserProfile): number {
  const sexOffset = profile.sex === 'male' ? 5 : -161;
  const bmrDaily =
    10 * profile.weightKg +
    6.25 * profile.heightCm -
    5 * profile.age +
    sexOffset;
  return Math.max(0.65, bmrDaily / 1440);
}

export function getSurfaceFactor(surface: SurfaceType): number {
  switch (surface) {
    case 'track':
      return 0.98;
    case 'asphalt':
      return 1.0;
    case 'trail':
      return 1.08;
    case 'sand':
      return 1.28;
  }
}

/**
 * Minetti et al. (2002) energy cost of walking and running on positive/negative gradients.
 * Returns net energy cost in J / (kg * m).
 */
function minettiCostJPerKgM(gradeDecimal: number, mode: ActivityMode): number {
  const i = Math.max(-0.45, Math.min(0.45, gradeDecimal));
  const i2 = i * i;
  const i3 = i2 * i;
  const i4 = i3 * i;
  const i5 = i4 * i;

  if (mode === 'jog') {
    const cost = 155.4 * i5 - 30.4 * i4 - 43.3 * i3 + 46.3 * i2 + 19.5 * i + 3.6;
    return Math.max(1.4, cost);
  }
  const cost = 280.5 * i5 - 58.7 * i4 - 76.8 * i3 + 51.9 * i2 + 19.6 * i + 2.5;
  return Math.max(0.85, cost);
}

/**
 * Temperature + Relative Humidity thermoregulation multiplier
 */
export function calculateTemperatureFactor(weather: WeatherConditions): number {
  const temp = weather.feelsLikeC ?? weather.temperatureC;
  const rh = Math.max(0, Math.min(100, weather.relativeHumidity));

  if (temp < 12) {
    // Cold stress thermogenesis (~0.35% per °C below 12°C, capped sensibly)
    return 1 + Math.min(0.14, (12 - temp) * 0.0035);
  }
  if (temp > 21) {
    // Heat stress + evaporative cooling penalty amplified by high humidity
    const humidityAmp = rh > 60 ? 1 + (rh - 60) / 140 : 1;
    return 1 + Math.min(0.16, (temp - 21) * 0.004 * humidityAmp);
  }
  return 1.0;
}

/**
 * Altitude hypoxia factor (above 1,200 m sea level)
 */
export function calculateAltitudeFactor(avgElevationM: number): number {
  if (avgElevationM <= 1200) return 1.0;
  return 1 + Math.min(0.12, ((avgElevationM - 1200) / 1000) * 0.018);
}

/**
 * Full segment-aware calorie calculation for either the complete route
 * or a partial real-time distance covered (`coveredDistanceM`).
 */
export function calculateCaloriesForRoute(params: {
  profile: UserProfile;
  mode: ActivityMode;
  speedKmh: number;
  elevation: ElevationSummary;
  weather: WeatherConditions;
  coveredDistanceM?: number;
  elapsedSeconds?: number;
}): CalorieBreakdown {
  const { profile, mode, speedKmh, elevation, weather } = params;
  const speedMs = Math.max(0.5, speedKmh / 3.6);
  const totalRouteDistM =
    elevation.segments.reduce((acc, s) => acc + s.distanceM, 0) || 1;
  const targetDistM =
    params.coveredDistanceM !== undefined
      ? Math.max(0, Math.min(totalRouteDistM, params.coveredDistanceM))
      : totalRouteDistM;

  const durationSeconds =
    params.elapsedSeconds !== undefined
      ? Math.max(0, params.elapsedSeconds)
      : targetDistM / speedMs;
  const durationMinutes = durationSeconds / 60;

  const totalMassKg = Math.max(30, profile.weightKg + Math.max(0, profile.extraLoadKg));
  const bodyMassKg = Math.max(30, profile.weightKg);

  // Speed non-linearity factor for walking/jogging pace
  const speedFactor =
    mode === 'walk'
      ? 1 + 0.08 * Math.pow(Math.max(0, speedMs - 1.3), 2)
      : 1 + 0.018 * Math.max(0, speedMs - 2.5);

  // Age/Sex efficiency subtle modifier
  const sexMetabolicModifier = profile.sex === 'male' ? 1.02 : 0.98;
  const ageModifier = 1 + Math.max(-0.03, Math.min(0.05, (profile.age - 30) * 0.0008));

  const flatCostJPerKgM = minettiCostJPerKgM(0, mode);
  const jToKcal = 1 / 4184;

  let baseFlatBodyKcal = 0;
  let actualSlopeBodyKcal = 0;
  let uphillNetKcal = 0;
  let flatNetKcal = 0;
  let downhillNetKcal = 0;

  let remainingM = targetDistM;
  for (const seg of elevation.segments) {
    if (remainingM <= 0) break;
    const segDist = Math.min(seg.distanceM, remainingM);
    remainingM -= segDist;

    const gradeDec = seg.gradePercent / 100;
    const segCostJ = minettiCostJPerKgM(gradeDec, mode);

    const flatKcalSeg =
      flatCostJPerKgM * segDist * bodyMassKg * speedFactor * sexMetabolicModifier * ageModifier * jToKcal;
    const slopedKcalSeg =
      segCostJ * segDist * bodyMassKg * speedFactor * sexMetabolicModifier * ageModifier * jToKcal;

    baseFlatBodyKcal += flatKcalSeg;
    actualSlopeBodyKcal += slopedKcalSeg;

    if (seg.category === 'uphill') uphillNetKcal += slopedKcalSeg;
    else if (seg.category === 'downhill') downhillNetKcal += slopedKcalSeg;
    else flatNetKcal += slopedKcalSeg;
  }

  const slopeAdjustmentKcal = actualSlopeBodyKcal - baseFlatBodyKcal;

  // Extra load (backpack/vest) proportional energy cost
  const loadRatio = profile.extraLoadKg > 0 ? totalMassKg / bodyMassKg - 1 : 0;
  const surfaceFactor = getSurfaceFactor(profile.surface);
  const surfaceAndLoadKcal =
    actualSlopeBodyKcal * ((1 + loadRatio) * surfaceFactor - 1);

  const subtotalMechanicalKcal = actualSlopeBodyKcal + surfaceAndLoadKcal;

  // Environmental factors
  const temperatureFactor = calculateTemperatureFactor(weather);
  const temperatureAdjustmentKcal = subtotalMechanicalKcal * (temperatureFactor - 1);

  const altitudeFactor = calculateAltitudeFactor(elevation.avgElevationM);
  const altitudeAdjustmentKcal = subtotalMechanicalKcal * (altitudeFactor - 1);

  // Aerodynamic wind drag power (kcal): air density adjusted by temperature & elevation
  const airDensity =
    1.225 * (288.15 / (273.15 + weather.temperatureC)) * Math.exp(-elevation.avgElevationM / 8500);
  const windMs = Math.max(0, weather.windSpeedKmh / 3.6);
  // Assume average partial headwind resistance (~50% exposure)
  const effectiveRelativeWindMs = speedMs + windMs * 0.55;
  const frontalAreaM2 = 0.42 * (profile.heightCm / 170) * Math.pow(profile.weightKg / 70, 0.4);
  const dragCoeff = 0.9;
  const dragPowerWatts =
    0.5 * airDensity * dragCoeff * frontalAreaM2 * Math.pow(effectiveRelativeWindMs, 2) * speedMs;
  const baselineStillAirWatts =
    0.5 * 1.225 * dragCoeff * frontalAreaM2 * Math.pow(speedMs, 3);
  const extraWindWatts = Math.max(0, dragPowerWatts - baselineStillAirWatts);
  // Metabolic efficiency ~25% for mechanical work -> multiply by 4
  const windAdjustmentKcal = ((extraWindWatts * 4) * durationSeconds) * jToKcal;

  const netActivityKcal = Math.max(
    0,
    subtotalMechanicalKcal +
      temperatureAdjustmentKcal +
      altitudeAdjustmentKcal +
      windAdjustmentKcal
  );

  // Distribute environmental multipliers proportionally across uphill/flat/downhill for visual breakdown
  const envMult =
    subtotalMechanicalKcal > 0 ? netActivityKcal / subtotalMechanicalKcal : 1;

  const bmrPerMin = calculateBmrPerMinute(profile);
  const bmrComponentKcal = bmrPerMin * durationMinutes;
  const totalKcal = netActivityKcal + bmrComponentKcal;

  const distKm = Math.max(0.001, targetDistM / 1000);
  const kcalPerMin = durationMinutes > 0 ? totalKcal / durationMinutes : 0;
  const kcalPerKm = targetDistM > 5 ? totalKcal / distKm : 0;
  const metValue = bmrPerMin > 0 && durationMinutes > 0 ? totalKcal / (bmrPerMin * durationMinutes) : mode === 'jog' ? 8.0 : 3.5;

  return {
    totalKcal,
    netActivityKcal,
    bmrComponentKcal,
    baseFlatKcal: baseFlatBodyKcal,
    slopeAdjustmentKcal,
    temperatureAdjustmentKcal,
    windAdjustmentKcal,
    altitudeAdjustmentKcal,
    surfaceAndLoadKcal,
    uphillKcal: uphillNetKcal * envMult,
    flatKcal: flatNetKcal * envMult,
    downhillKcal: downhillNetKcal * envMult,
    kcalPerMin,
    kcalPerKm,
    metValue,
    temperatureFactor,
    altitudeFactor,
    surfaceFactor,
  };
}

/**
 * Interpolate runner position and current slope at `coveredDistanceM` along elevation samples.
 */
export function interpolateRunnerAtDistance(
  samples: ElevationSample[],
  segments: RouteSegment[],
  coveredDistanceM: number
): {
  position: LatLngPoint;
  elevationM: number;
  gradePercent: number;
  category: SlopeCategory;
  progressPct: number;
} {
  if (samples.length === 0) {
    return {
      position: { lat: 0, lng: 0 },
      elevationM: 0,
      gradePercent: 0,
      category: 'flat',
      progressPct: 0,
    };
  }
  const totalDist = samples[samples.length - 1].distanceFromStartM || 1;
  const clamped = Math.max(0, Math.min(totalDist, coveredDistanceM));
  const progressPct = (clamped / totalDist) * 100;

  if (clamped <= 0) {
    return {
      position: { lat: samples[0].lat, lng: samples[0].lng },
      elevationM: samples[0].elevationM,
      gradePercent: segments[0]?.gradePercent ?? 0,
      category: segments[0]?.category ?? 'flat',
      progressPct: 0,
    };
  }
  if (clamped >= totalDist) {
    const last = samples[samples.length - 1];
    const lastSeg = segments[segments.length - 1];
    return {
      position: { lat: last.lat, lng: last.lng },
      elevationM: last.elevationM,
      gradePercent: lastSeg?.gradePercent ?? 0,
      category: lastSeg?.category ?? 'flat',
      progressPct: 100,
    };
  }

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (clamped >= seg.startDistM && clamped <= seg.endDistM) {
      const segLen = Math.max(0.001, seg.endDistM - seg.startDistM);
      const t = (clamped - seg.startDistM) / segLen;
      return {
        position: {
          lat: seg.startLatLng.lat + (seg.endLatLng.lat - seg.startLatLng.lat) * t,
          lng: seg.startLatLng.lng + (seg.endLatLng.lng - seg.startLatLng.lng) * t,
        },
        elevationM: seg.startElevationM + (seg.endElevationM - seg.startElevationM) * t,
        gradePercent: seg.gradePercent,
        category: seg.category,
        progressPct,
      };
    }
  }

  const last = samples[samples.length - 1];
  return {
    position: { lat: last.lat, lng: last.lng },
    elevationM: last.elevationM,
    gradePercent: 0,
    category: 'flat',
    progressPct,
  };
}

export function formatDurationClock(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export function formatTimeOfDay(isoString: string | null): string {
  if (!isoString) return '--:--:--';
  const d = new Date(isoString);
  return d.toLocaleTimeString('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

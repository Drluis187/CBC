export type Sex = 'female' | 'male';
export type ActivityMode = 'walk' | 'jog';
export type SurfaceType = 'track' | 'asphalt' | 'trail' | 'sand';
export type TrackingSource = 'simulated' | 'gps';

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface RoutePoint {
  lat: number;
  lng: number;
  label: string;
}

export interface UserProfile {
  sex: Sex;
  age: number;
  weightKg: number;
  heightCm: number;
  extraLoadKg: number;
  surface: SurfaceType;
}

export interface WeatherConditions {
  temperatureC: number;
  feelsLikeC: number;
  relativeHumidity: number;
  windSpeedKmh: number;
  windDirectionCardinal: string;
  conditionText: string;
  uvIndex: number;
  source: 'google-weather' | 'manual';
  fetchedAt?: string;
}

export interface ElevationSample {
  lat: number;
  lng: number;
  elevationM: number;
  distanceFromStartM: number;
}

export type SlopeCategory = 'uphill' | 'flat' | 'downhill';

export interface RouteSegment {
  index: number;
  startDistM: number;
  endDistM: number;
  distanceM: number;
  startElevationM: number;
  endElevationM: number;
  elevationChangeM: number;
  gradePercent: number;
  category: SlopeCategory;
  startLatLng: LatLngPoint;
  endLatLng: LatLngPoint;
}

export interface ElevationSummary {
  samples: ElevationSample[];
  segments: RouteSegment[];
  totalGainM: number;
  totalLossM: number;
  minElevationM: number;
  maxElevationM: number;
  avgElevationM: number;
  maxUphillGradePct: number;
  maxDownhillGradePct: number;
  uphillDistanceM: number;
  flatDistanceM: number;
  downhillDistanceM: number;
  source: 'google-elevation' | 'flat-fallback';
}

export interface CalorieBreakdown {
  totalKcal: number;
  netActivityKcal: number;
  bmrComponentKcal: number;
  baseFlatKcal: number;
  slopeAdjustmentKcal: number;
  temperatureAdjustmentKcal: number;
  windAdjustmentKcal: number;
  altitudeAdjustmentKcal: number;
  surfaceAndLoadKcal: number;
  uphillKcal: number;
  flatKcal: number;
  downhillKcal: number;
  kcalPerMin: number;
  kcalPerKm: number;
  metValue: number;
  temperatureFactor: number;
  altitudeFactor: number;
  surfaceFactor: number;
}

export interface ComputedRouteData {
  origin: RoutePoint;
  destination: RoutePoint;
  distanceMeters: number;
  googleDurationSeconds: number;
  path: LatLngPoint[];
  encodedPolyline?: string;
  viewport?: {
    southwest: LatLngPoint;
    northeast: LatLngPoint;
  };
}

export interface CompletedSession {
  id: string;
  originLabel: string;
  destinationLabel: string;
  activityMode: ActivityMode;
  startTimeIso: string;
  endTimeIso: string;
  durationSeconds: number;
  distanceMeters: number;
  avgPaceMinPerKm: number;
  avgSpeedKmh: number;
  totalGainM: number;
  totalLossM: number;
  temperatureC: number;
  humidityPct: number;
  totalKcal: number;
  netKcal: number;
  uphillKcal: number;
  flatKcal: number;
  downhillKcal: number;
  sex: Sex;
  age: number;
  weightKg: number;
}

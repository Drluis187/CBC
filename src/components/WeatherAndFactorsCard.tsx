import React from 'react';
import {
  Thermometer,
  Droplets,
  Wind,
  RefreshCw,
  Flame,
  TrendingUp,
  TrendingDown,
  Minus,
} from 'lucide-react';
import type { CalorieBreakdown, ElevationSummary, WeatherConditions } from '../types';

interface WeatherAndFactorsCardProps {
  weather: WeatherConditions;
  onWeatherChange: (next: WeatherConditions) => void;
  onRefreshWeather: () => void;
  isLoadingWeather: boolean;
  breakdown: CalorieBreakdown | null;
  elevation: ElevationSummary | null;
  isPreviewEstimate: boolean;
}

export const WeatherAndFactorsCard: React.FC<WeatherAndFactorsCardProps> = ({
  weather,
  onWeatherChange,
  onRefreshWeather,
  isLoadingWeather,
  breakdown,
  elevation,
  isPreviewEstimate,
}) => {
  return (
    <section
      id="analisis-metabolico"
      className="grid grid-cols-1 lg:grid-cols-12 gap-6"
    >
      {/* Environmental Weather Card */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Temperatura ambiental y clima
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {weather.source === 'google-weather'
                ? `Google Weather API · ${weather.conditionText}`
                : 'Ajuste manual de condiciones ambientales'}
            </p>
          </div>
          <button
            type="button"
            onClick={onRefreshWeather}
            disabled={isLoadingWeather}
            className="h-9 px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isLoadingWeather ? 'animate-spin' : ''}`}
            />
            <span>Actualizar clima</span>
          </button>
        </div>

        <div className="grid grid-cols-3 gap-3 text-center">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
            <Thermometer className="w-4 h-4 text-orange-600 mx-auto mb-1" />
            <div className="text-xl font-bold font-mono text-slate-900 tabular-nums">
              {weather.temperatureC.toFixed(1)}°C
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Sensación {weather.feelsLikeC.toFixed(1)}°C
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
            <Droplets className="w-4 h-4 text-cyan-600 mx-auto mb-1" />
            <div className="text-xl font-bold font-mono text-slate-900 tabular-nums">
              {Math.round(weather.relativeHumidity)}%
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">Humedad</div>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
            <Wind className="w-4 h-4 text-blue-600 mx-auto mb-1" />
            <div className="text-xl font-bold font-mono text-slate-900 tabular-nums">
              {Math.round(weather.windSpeedKmh)} km/h
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">Viento</div>
          </div>
        </div>

        {/* Fine-tune sliders for sensitivity testing or offline adjustment */}
        <div className="space-y-3 pt-1">
          <div>
            <div className="flex justify-between text-xs text-slate-600 mb-1 tabular-nums">
              <label htmlFor="range-temp">Temperatura ambiental (°C)</label>
              <span className="font-mono font-semibold text-slate-900">
                {weather.temperatureC.toFixed(1)} °C
              </span>
            </div>
            <input
              id="range-temp"
              type="range"
              min={-10}
              max={45}
              step={0.5}
              value={weather.temperatureC}
              onChange={(e) => {
                const temp = Number(e.target.value);
                onWeatherChange({
                  ...weather,
                  temperatureC: temp,
                  feelsLikeC: temp,
                  source: 'manual',
                });
              }}
              className="w-full accent-cyan-600"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex justify-between text-xs text-slate-600 mb-1 tabular-nums">
                <label htmlFor="range-hum">Humedad (%)</label>
                <span className="font-mono font-semibold text-slate-900">
                  {Math.round(weather.relativeHumidity)}%
                </span>
              </div>
              <input
                id="range-hum"
                type="range"
                min={10}
                max={100}
                step={1}
                value={weather.relativeHumidity}
                onChange={(e) =>
                  onWeatherChange({
                    ...weather,
                    relativeHumidity: Number(e.target.value),
                    source: 'manual',
                  })
                }
                className="w-full accent-cyan-600"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs text-slate-600 mb-1 tabular-nums">
                <label htmlFor="range-wind">Viento (km/h)</label>
                <span className="font-mono font-semibold text-slate-900">
                  {Math.round(weather.windSpeedKmh)} km/h
                </span>
              </div>
              <input
                id="range-wind"
                type="range"
                min={0}
                max={60}
                step={1}
                value={weather.windSpeedKmh}
                onChange={(e) =>
                  onWeatherChange({
                    ...weather,
                    windSpeedKmh: Number(e.target.value),
                    source: 'manual',
                  })
                }
                className="w-full accent-cyan-600"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Detailed Metabolic Breakdown Card */}
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Flame className="w-5 h-5 text-orange-600" />
              <span>
                Desglose calórico y factores de gasto ({isPreviewEstimate ? 'Estimación de ruta' : 'Recorrido actual'})
              </span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Modelo biomecánico Minetti (pendientes) + Mifflin-St Jeor (TMB) + termorregulación y arrastre aerodinámico.
            </p>
          </div>
          {breakdown && (
            <span className="text-sm font-mono font-bold text-orange-600 tabular-nums">
              {breakdown.totalKcal.toFixed(1)} kcal totales
            </span>
          )}
        </div>

        {!breakdown ? (
          <p className="text-sm text-slate-500 py-8 text-center">
            Traza una ruta del Punto A al Punto B en el mapa para visualizar el desglose detallado de kilocalorías.
          </p>
        ) : (
          <div className="space-y-4">
            {/* Terrain slope calorie split */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-xl bg-orange-50/70 border border-orange-200/70">
                <div className="flex items-center justify-between text-xs font-semibold text-orange-900">
                  <span>Segmentos en subida</span>
                  <TrendingUp className="w-4 h-4 text-orange-600" />
                </div>
                <div className="text-xl font-bold font-mono text-orange-700 mt-1 tabular-nums">
                  {breakdown.uphillKcal.toFixed(1)} kcal
                </div>
                <div className="text-[11px] text-orange-800/80 mt-0.5 tabular-nums">
                  {((elevation?.uphillDistanceM ?? 0) / 1000).toFixed(2)} km · +{elevation?.totalGainM.toFixed(0) ?? 0} m
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-cyan-50/70 border border-cyan-200/70">
                <div className="flex items-center justify-between text-xs font-semibold text-cyan-900">
                  <span>Segmentos planos</span>
                  <Minus className="w-4 h-4 text-cyan-600" />
                </div>
                <div className="text-xl font-bold font-mono text-cyan-800 mt-1 tabular-nums">
                  {breakdown.flatKcal.toFixed(1)} kcal
                </div>
                <div className="text-[11px] text-cyan-800/80 mt-0.5 tabular-nums">
                  {((elevation?.flatDistanceM ?? 0) / 1000).toFixed(2)} km (-1.5% a +1.5%)
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200/70">
                <div className="flex items-center justify-between text-xs font-semibold text-blue-900">
                  <span>Segmentos en bajada</span>
                  <TrendingDown className="w-4 h-4 text-blue-600" />
                </div>
                <div className="text-xl font-bold font-mono text-blue-700 mt-1 tabular-nums">
                  {breakdown.downhillKcal.toFixed(1)} kcal
                </div>
                <div className="text-[11px] text-blue-800/80 mt-0.5 tabular-nums">
                  {((elevation?.downhillDistanceM ?? 0) / 1000).toFixed(2)} km · -{elevation?.totalLossM.toFixed(0) ?? 0} m
                </div>
              </div>
            </div>

            {/* Factor contribution table */}
            <div className="border-t border-slate-100 pt-3">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-2.5 text-xs tabular-nums">
                <div className="flex items-center justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-600">Desplazamiento base</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {breakdown.baseFlatKcal.toFixed(1)} kcal
                  </span>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-600">Impacto de pendientes</span>
                  <span
                    className={`font-mono font-semibold ${
                      breakdown.slopeAdjustmentKcal >= 0
                        ? 'text-orange-600'
                        : 'text-blue-600'
                    }`}
                  >
                    {breakdown.slopeAdjustmentKcal >= 0 ? '+' : ''}
                    {breakdown.slopeAdjustmentKcal.toFixed(1)} kcal
                  </span>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-600">
                    Clima ({breakdown.temperatureFactor.toFixed(3)}×)
                  </span>
                  <span className="font-mono font-semibold text-slate-900">
                    +{breakdown.temperatureAdjustmentKcal.toFixed(1)} kcal
                  </span>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-600">Resistencia del viento</span>
                  <span className="font-mono font-semibold text-slate-900">
                    +{breakdown.windAdjustmentKcal.toFixed(1)} kcal
                  </span>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-600">
                    Superficie y carga ({breakdown.surfaceFactor.toFixed(2)}×)
                  </span>
                  <span className="font-mono font-semibold text-slate-900">
                    +{breakdown.surfaceAndLoadKcal.toFixed(1)} kcal
                  </span>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-600">
                    Altitud y basal ({breakdown.metValue.toFixed(1)} MET)
                  </span>
                  <span className="font-mono font-semibold text-slate-900">
                    +{(breakdown.altitudeAdjustmentKcal + breakdown.bmrComponentKcal).toFixed(1)} kcal
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

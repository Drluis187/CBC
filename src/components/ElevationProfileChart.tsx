import React, { useState } from 'react';
import type { ElevationSummary } from '../types';

interface ElevationProfileChartProps {
  elevation: ElevationSummary | null;
  progressPct: number;
  isTracking: boolean;
}

export const ElevationProfileChart: React.FC<ElevationProfileChartProps> = ({
  elevation,
  progressPct,
  isTracking,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!elevation || elevation.samples.length < 2) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-5">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-base font-semibold text-slate-900">
            Perfil altimétrico y pendientes de la ruta
          </h3>
        </div>
        <p className="text-sm text-slate-500">
          Selecciona un Punto A y un Punto B en Google Maps para analizar los segmentos de subida, bajada y terreno plano.
        </p>
      </div>
    );
  }

  const { samples, segments } = elevation;
  const totalDistM = samples[samples.length - 1].distanceFromStartM || 1;
  const minElev = elevation.minElevationM;
  const maxElev = elevation.maxElevationM;
  const elevSpan = Math.max(8, maxElev - minElev);
  const yMin = minElev - elevSpan * 0.12;
  const yMax = maxElev + elevSpan * 0.15;
  const yRange = Math.max(1, yMax - yMin);

  const width = 680;
  const height = 164;
  const padLeft = 40;
  const padRight = 14;
  const padTop = 14;
  const padBottom = 26;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const toX = (distM: number) => padLeft + (distM / totalDistM) * innerW;
  const toY = (elevM: number) =>
    padTop + innerH - ((elevM - yMin) / yRange) * innerH;

  const areaPoints = [
    `${toX(0)},${padTop + innerH}`,
    ...samples.map((s) => `${toX(s.distanceFromStartM).toFixed(1)},${toY(s.elevationM).toFixed(1)}`),
    `${toX(totalDistM).toFixed(1)},${padTop + innerH}`,
  ].join(' ');

  const cursorX = padLeft + (Math.max(0, Math.min(100, progressPct)) / 100) * innerW;
  const hoveredSample = hoverIdx !== null ? samples[hoverIdx] : null;
  const hoveredSegment =
    hoverIdx !== null && hoverIdx > 0 ? segments[hoverIdx - 1] : segments[0];

  const totalDistKm = totalDistM / 1000;
  const uphillPct = Math.round((elevation.uphillDistanceM / totalDistM) * 100);
  const flatPct = Math.round((elevation.flatDistanceM / totalDistM) * 100);
  const downhillPct = Math.max(0, 100 - uphillPct - flatPct);

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-3 mb-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Perfil altimétrico y pendientes
          </h3>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 mt-0.5 tabular-nums">
            <span>Ascenso: +{elevation.totalGainM.toFixed(0)} m</span>
            <span aria-hidden="true">·</span>
            <span>Descenso: -{elevation.totalLossM.toFixed(0)} m</span>
            <span aria-hidden="true">·</span>
            <span>Pendiente máx: +{elevation.maxUphillGradePct.toFixed(1)}%</span>
            <span aria-hidden="true">·</span>
            <span>Altitud media: {elevation.avgElevationM.toFixed(0)} m</span>
          </div>
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-600 tabular-nums">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-orange-600" />
            Subida ({uphillPct}%)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-cyan-600" />
            Plano ({flatPct}%)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-blue-600" />
            Bajada ({downhillPct}%)
          </span>
        </div>
      </div>

      <div className="relative">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-40 select-none overflow-visible"
          role="img"
          aria-label="Gráfico de elevación y pendientes de la ruta"
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id="elevFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0891b2" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#0891b2" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Horizontal gridlines */}
          {[0, 0.5, 1].map((ratio) => {
            const val = yMin + yRange * ratio;
            const y = toY(val);
            return (
              <g key={ratio}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#e2e8f0"
                  strokeDasharray="3 3"
                />
                <text
                  x={padLeft - 6}
                  y={y + 3.5}
                  textAnchor="end"
                  className="fill-slate-400 text-[10px] font-mono tabular-nums"
                >
                  {Math.round(val)}m
                </text>
              </g>
            );
          })}

          {/* Shaded area */}
          <polygon points={areaPoints} fill="url(#elevFill)" />

          {/* Color-coded slope segments */}
          {segments.map((seg) => {
            const x1 = toX(seg.startDistM);
            const y1 = toY(seg.startElevationM);
            const x2 = toX(seg.endDistM);
            const y2 = toY(seg.endElevationM);
            const stroke =
              seg.category === 'uphill'
                ? '#ea580c'
                : seg.category === 'downhill'
                ? '#2563eb'
                : '#0891b2';
            return (
              <line
                key={seg.index}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={stroke}
                strokeWidth="3"
                strokeLinecap="round"
              />
            );
          })}

          {/* Progress cursor during tracking */}
          {(isTracking || progressPct > 0) && (
            <g>
              <line
                x1={cursorX}
                y1={padTop}
                x2={cursorX}
                y2={padTop + innerH}
                stroke="#0f172a"
                strokeWidth="1.5"
                strokeDasharray="3 2"
              />
              <circle
                cx={cursorX}
                cy={padTop + 4}
                r="4"
                fill="#0f172a"
              />
            </g>
          )}

          {/* Distance X-axis labels */}
          {[0, 0.25, 0.5, 0.75, 1].map((frac) => (
            <text
              key={frac}
              x={padLeft + innerW * frac}
              y={height - 6}
              textAnchor={frac === 0 ? 'start' : frac === 1 ? 'end' : 'middle'}
              className="fill-slate-400 text-[10px] font-mono tabular-nums"
            >
              {(totalDistKm * frac).toFixed(2)} km
            </text>
          ))}

          {/* Interactive hover columns */}
          {samples.map((s, idx) => {
            const x = toX(s.distanceFromStartM);
            const colW = innerW / Math.max(1, samples.length - 1);
            return (
              <rect
                key={idx}
                x={x - colW / 2}
                y={padTop}
                width={Math.max(4, colW)}
                height={innerH}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(idx)}
              />
            );
          })}

          {hoveredSample && (
            <g>
              <circle
                cx={toX(hoveredSample.distanceFromStartM)}
                cy={toY(hoveredSample.elevationM)}
                r="4.5"
                fill="#0f172a"
                stroke="#ffffff"
                strokeWidth="2"
              />
            </g>
          )}
        </svg>

        {hoveredSample && hoveredSegment && (
          <div className="mt-1 flex items-center justify-between text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 tabular-nums">
            <span>
              Distancia: {(hoveredSample.distanceFromStartM / 1000).toFixed(2)} km
            </span>
            <span>Altitud: {hoveredSample.elevationM.toFixed(1)} m</span>
            <span>
              Pendiente:{' '}
              <strong
                className={
                  hoveredSegment.category === 'uphill'
                    ? 'text-orange-600'
                    : hoveredSegment.category === 'downhill'
                    ? 'text-blue-600'
                    : 'text-cyan-700'
                }
              >
                {hoveredSegment.gradePercent > 0 ? '+' : ''}
                {hoveredSegment.gradePercent.toFixed(1)}% (
                {hoveredSegment.category === 'uphill'
                  ? 'Subida'
                  : hoveredSegment.category === 'downhill'
                  ? 'Bajada'
                  : 'Plano'}
                )
              </strong>
            </span>
          </div>
        )}
      </div>
    </div>
  );
};

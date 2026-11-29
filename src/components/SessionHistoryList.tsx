import React from 'react';
import { Trash2, Download, Clock } from 'lucide-react';
import type { CompletedSession } from '../types';
import { formatDurationClock, formatTimeOfDay } from '../utils/caloriesEngine';

interface SessionHistoryListProps {
  sessions: CompletedSession[];
  onDeleteSession: (id: string) => void;
  onClearAll: () => void;
}

export const SessionHistoryList: React.FC<SessionHistoryListProps> = ({
  sessions,
  onDeleteSession,
  onClearAll,
}) => {
  const handleExportCsv = () => {
    if (sessions.length === 0) return;
    const headers = [
      'ID',
      'Actividad',
      'Punto A',
      'Punto B',
      'Inicio',
      'Finalizacion',
      'Duracion (s)',
      'Distancia (km)',
      'Velocidad (km/h)',
      'Ascenso (m)',
      'Descenso (m)',
      'Temp (C)',
      'Humedad (%)',
      'Calorias Totales (kcal)',
      'Calorias Netas (kcal)',
    ];
    const rows = sessions.map((s) => [
      s.id,
      s.activityMode === 'jog' ? 'Trote' : 'Caminata',
      `"${s.originLabel.replace(/"/g, '""')}"`,
      `"${s.destinationLabel.replace(/"/g, '""')}"`,
      s.startTimeIso,
      s.endTimeIso,
      s.durationSeconds.toFixed(0),
      (s.distanceMeters / 1000).toFixed(3),
      s.avgSpeedKmh.toFixed(2),
      s.totalGainM.toFixed(1),
      s.totalLossM.toFixed(1),
      s.temperatureC.toFixed(1),
      s.humidityPct.toFixed(0),
      s.totalKcal.toFixed(1),
      s.netKcal.toFixed(1),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `calories-burned-history-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section
      id="historial"
      className="bg-white border border-slate-200 rounded-2xl p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 mb-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            Historial de recorridos finalizados
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Registro con hora exacta de inicio, hora de finalización, desnivel y kilocalorías quemadas.
          </p>
        </div>

        {sessions.length > 0 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="h-9 px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar CSV</span>
            </button>
            <button
              type="button"
              onClick={onClearAll}
              className="h-9 px-3 rounded-lg border border-slate-200 text-xs font-semibold text-red-600 hover:bg-red-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Limpiar</span>
            </button>
          </div>
        )}
      </div>

      {sessions.length === 0 ? (
        <div className="py-10 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
          <Clock className="w-7 h-7 text-slate-300" />
          <p>
            Aún no hay recorridos guardados. Presiona <strong>Iniciar recorrido</strong> y luego <strong>Finalizar recorrido</strong> para registrar tu primera sesión.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                <th className="py-2.5 pr-4">Ruta (A → B)</th>
                <th className="py-2.5 px-3">Actividad</th>
                <th className="py-2.5 px-3">Inicio / Fin</th>
                <th className="py-2.5 px-3 text-right">Duración</th>
                <th className="py-2.5 px-3 text-right">Distancia</th>
                <th className="py-2.5 px-3 text-right">Desnivel</th>
                <th className="py-2.5 px-3 text-right">Clima</th>
                <th className="py-2.5 pl-3 text-right">Quemadas</th>
                <th className="py-2.5 pl-2"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm tabular-nums">
              {sessions.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-3 pr-4 max-w-[240px]">
                    <div className="font-medium text-slate-900 truncate">
                      {s.originLabel}
                    </div>
                    <div className="text-xs text-slate-500 truncate">
                      → {s.destinationLabel}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-xs font-medium text-slate-700 whitespace-nowrap">
                    {s.activityMode === 'jog' ? 'Trote' : 'Caminata'} · {s.avgSpeedKmh.toFixed(1)} km/h
                  </td>
                  <td className="py-3 px-3 text-xs font-mono text-slate-600 whitespace-nowrap">
                    {formatTimeOfDay(s.startTimeIso)} – {formatTimeOfDay(s.endTimeIso)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-slate-700 whitespace-nowrap">
                    {formatDurationClock(s.durationSeconds)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-slate-700 whitespace-nowrap">
                    {(s.distanceMeters / 1000).toFixed(2)} km
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-xs text-slate-600 whitespace-nowrap">
                    +{s.totalGainM.toFixed(0)}m / -{s.totalLossM.toFixed(0)}m
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-xs text-slate-600 whitespace-nowrap">
                    {s.temperatureC.toFixed(1)}°C
                  </td>
                  <td className="py-3 pl-3 text-right font-mono font-bold text-orange-600 whitespace-nowrap">
                    {s.totalKcal.toFixed(1)} kcal
                  </td>
                  <td className="py-3 pl-2 text-right">
                    <button
                      type="button"
                      onClick={() => onDeleteSession(s.id)}
                      aria-label="Eliminar recorrido"
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded-md transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};

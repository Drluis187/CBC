import React, { useState } from 'react';
import { User, Scale, Ruler, Backpack, Mountain } from 'lucide-react';
import type { Sex, SurfaceType, UserProfile } from '../types';
import { calculateBmrPerMinute, getSurfaceFactor } from '../utils/caloriesEngine';

interface BiometricProfilePanelProps {
  profile: UserProfile;
  onChange: (next: UserProfile) => void;
  disabled?: boolean;
}

const SURFACE_OPTIONS: Array<{ value: SurfaceType; label: string; factor: string }> = [
  { value: 'track', label: 'Pista atlética', factor: '0.98×' },
  { value: 'asphalt', label: 'Asfalto / Acera', factor: '1.00×' },
  { value: 'trail', label: 'Parque / Tierra', factor: '1.08×' },
  { value: 'sand', label: 'Arena suelta', factor: '1.28×' },
];

export const BiometricProfilePanel: React.FC<BiometricProfilePanelProps> = ({
  profile,
  onChange,
  disabled = false,
}) => {
  const [imgError, setImgError] = useState(false);
  const bmrPerMin = calculateBmrPerMinute(profile);
  const bmrDaily = Math.round(bmrPerMin * 1440);
  const surfaceFactor = getSurfaceFactor(profile.surface);

  const updateField = <K extends keyof UserProfile>(
    key: K,
    value: UserProfile[K]
  ) => {
    onChange({ ...profile, [key]: value });
  };

  return (
    <section
      id="perfil-biometrico"
      className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
        {/* Left: User-attached companion portrait image */}
        <div className="lg:col-span-4 relative bg-slate-100 min-h-[260px] lg:min-h-full">
          {!imgError ? (
            <img
              src="/assets/aistudio/d0ab08bc-4ea8-4200-a524-d69cd61253fe_6546deaa.png"
              alt="Corredora consultando su aplicación móvil de seguimiento calórico en la ciudad"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover object-top lg:absolute lg:inset-0"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-6 bg-gradient-to-br from-cyan-600 to-slate-800 text-white text-center">
              <User className="w-12 h-12 mb-3 opacity-90" />
              <p className="font-display font-semibold text-lg">
                Perfil Biométrico del Atleta
              </p>
            </div>
          )}
          <div className="absolute inset-x-0 bottom-0 p-4 bg-gradient-to-t from-slate-950/85 via-slate-950/45 to-transparent text-white">
            <p className="text-xs font-medium text-cyan-200">
              Calibración fisiológica personal
            </p>
            <p className="text-sm font-semibold mt-0.5 tabular-nums">
              TMB estimada: {bmrDaily} kcal/día · {bmrPerMin.toFixed(2)} kcal/min
            </p>
          </div>
        </div>

        {/* Right: Biometric Inputs */}
        <div className="lg:col-span-8 p-6 space-y-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-xl font-bold text-slate-900">
                Datos del usuario y condiciones del terreno
              </h2>
              <p className="text-sm text-slate-600 mt-0.5">
                Sexo, edad, peso y superficie ajustan la tasa metabólica basal y el gasto neto por kilómetro.
              </p>
            </div>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              Masa total: {(profile.weightKg + profile.extraLoadKg).toFixed(1)} kg
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {/* Sexo */}
            <div>
              <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                Sexo biológico
              </span>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
                {(['female', 'male'] as Sex[]).map((sexOption) => (
                  <button
                    key={sexOption}
                    type="button"
                    disabled={disabled}
                    onClick={() => updateField('sex', sexOption)}
                    className={`h-9 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      profile.sex === sexOption
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {sexOption === 'female' ? 'Femenino' : 'Masculino'}
                  </button>
                ))}
              </div>
            </div>

            {/* Edad */}
            <div>
              <label
                htmlFor="input-age"
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5"
              >
                <User className="w-3.5 h-3.5 text-cyan-700" />
                <span>Edad (años)</span>
              </label>
              <input
                id="input-age"
                type="number"
                min={12}
                max={99}
                disabled={disabled}
                value={profile.age}
                onChange={(e) =>
                  updateField(
                    'age',
                    Math.max(12, Math.min(99, Number(e.target.value) || 12))
                  )
                }
                className="w-full h-11 px-3.5 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-600"
              />
            </div>

            {/* Peso */}
            <div>
              <label
                htmlFor="input-weight"
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5"
              >
                <Scale className="w-3.5 h-3.5 text-cyan-700" />
                <span>Peso corporal (kg)</span>
              </label>
              <input
                id="input-weight"
                type="number"
                min={30}
                max={220}
                step={0.5}
                disabled={disabled}
                value={profile.weightKg}
                onChange={(e) =>
                  updateField(
                    'weightKg',
                    Math.max(30, Math.min(220, Number(e.target.value) || 30))
                  )
                }
                className="w-full h-11 px-3.5 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-600"
              />
            </div>

            {/* Estatura */}
            <div>
              <label
                htmlFor="input-height"
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5"
              >
                <Ruler className="w-3.5 h-3.5 text-cyan-700" />
                <span>Estatura (cm)</span>
              </label>
              <input
                id="input-height"
                type="number"
                min={120}
                max={225}
                disabled={disabled}
                value={profile.heightCm}
                onChange={(e) =>
                  updateField(
                    'heightCm',
                    Math.max(120, Math.min(225, Number(e.target.value) || 120))
                  )
                }
                className="w-full h-11 px-3.5 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-600"
              />
            </div>

            {/* Carga adicional */}
            <div>
              <label
                htmlFor="input-load"
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5"
              >
                <Backpack className="w-3.5 h-3.5 text-cyan-700" />
                <span>Carga / Mochila (kg)</span>
              </label>
              <input
                id="input-load"
                type="number"
                min={0}
                max={35}
                step={0.5}
                disabled={disabled}
                value={profile.extraLoadKg}
                onChange={(e) =>
                  updateField(
                    'extraLoadKg',
                    Math.max(0, Math.min(35, Number(e.target.value) || 0))
                  )
                }
                className="w-full h-11 px-3.5 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-600"
              />
            </div>

            {/* Superficie */}
            <div>
              <label
                htmlFor="select-surface"
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5"
              >
                <Mountain className="w-3.5 h-3.5 text-cyan-700" />
                <span>Superficie ({surfaceFactor.toFixed(2)}×)</span>
              </label>
              <select
                id="select-surface"
                disabled={disabled}
                value={profile.surface}
                onChange={(e) =>
                  updateField('surface', e.target.value as SurfaceType)
                }
                className="w-full h-11 px-3 text-sm text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-600"
              >
                {SURFACE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label} ({opt.factor})
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

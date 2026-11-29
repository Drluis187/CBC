import React, { useState, useRef, useEffect } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { MapPin, LocateFixed, Crosshair, Loader2 } from 'lucide-react';
import { useAutocompleteSuggestions } from '../hooks/useAutocompleteSuggestions';
import type { RoutePoint } from '../types';

interface PlaceSearchInputProps {
  id: string;
  label: string;
  markerLetter: 'A' | 'B';
  value: RoutePoint | null;
  placeholder: string;
  isMapPickActive: boolean;
  onToggleMapPick: () => void;
  onSelectPoint: (point: RoutePoint) => void;
  onUseCurrentLocation?: () => void;
  isLocating?: boolean;
  disabled?: boolean;
}

export const PlaceSearchInput: React.FC<PlaceSearchInputProps> = ({
  id,
  label,
  markerLetter,
  value,
  placeholder,
  isMapPickActive,
  onToggleMapPick,
  onSelectPoint,
  onUseCurrentLocation,
  isLocating = false,
  disabled = false,
}) => {
  const placesLib = useMapsLibrary('places');
  const [query, setQuery] = useState(value?.label ?? '');
  const [isOpen, setIsOpen] = useState(false);
  const [isFetchingDetails, setIsFetchingDetails] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const { suggestions, isLoading, resetSession } =
    useAutocompleteSuggestions(query);

  useEffect(() => {
    if (value?.label) {
      setQuery(value.label);
    }
  }, [value?.label, value?.lat, value?.lng]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const handleSelectSuggestion = async (
    suggestion: google.maps.places.AutocompleteSuggestion
  ) => {
    if (!placesLib || !suggestion.placePrediction) return;
    setIsFetchingDetails(true);
    try {
      const place = suggestion.placePrediction.toPlace();
      await place.fetchFields({
        fields: ['displayName', 'formattedAddress', 'location'],
      });
      if (place.location) {
        const labelText =
          place.formattedAddress ||
          place.displayName ||
          suggestion.placePrediction.text.text;
        onSelectPoint({
          lat: place.location.lat(),
          lng: place.location.lng(),
          label: labelText,
        });
        setQuery(labelText);
      }
      resetSession();
      setIsOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (
        msg.includes('OVER_QUERY_LIMIT') ||
        msg.includes('RESOURCE_EXHAUSTED')
      ) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
    } finally {
      setIsFetchingDetails(false);
    }
  };

  const badgeBg =
    markerLetter === 'A'
      ? 'bg-cyan-600 text-white'
      : 'bg-orange-600 text-white';

  return (
    <div ref={containerRef} className="relative">
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <label
          htmlFor={id}
          className="text-xs font-semibold text-slate-700 flex items-center gap-2"
        >
          <span
            className={`inline-flex items-center justify-center w-5 h-5 rounded-md text-[11px] font-bold ${badgeBg}`}
          >
            {markerLetter}
          </span>
          <span>{label}</span>
        </label>

        <div className="flex items-center gap-1.5">
          {onUseCurrentLocation && (
            <button
              type="button"
              onClick={onUseCurrentLocation}
              disabled={disabled || isLocating}
              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-cyan-700 hover:text-cyan-900 hover:bg-cyan-50 rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              title="Usar mi ubicación GPS actual"
            >
              {isLocating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <LocateFixed className="w-3.5 h-3.5" />
              )}
              <span>Mi GPS</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleMapPick}
            disabled={disabled}
            className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${
              isMapPickActive
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
            title="Haz clic en el mapa para fijar este punto"
          >
            <Crosshair className="w-3.5 h-3.5" />
            <span>{isMapPickActive ? 'Haz clic en mapa' : 'Fijar en mapa'}</span>
          </button>
        </div>
      </div>

      <div className="relative">
        <input
          id={id}
          type="text"
          value={query}
          disabled={disabled}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setIsOpen(true);
          }}
          placeholder={placeholder}
          className="w-full h-11 pl-3.5 pr-9 text-sm text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-600 focus:border-cyan-600 disabled:bg-slate-100 disabled:text-slate-500 transition-colors"
        />
        <div className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
          {isLoading || isFetchingDetails ? (
            <Loader2 className="w-4 h-4 animate-spin text-cyan-600" />
          ) : (
            <MapPin className="w-4 h-4" />
          )}
        </div>
      </div>

      {isOpen && suggestions.length > 0 && (
        <ul
          role="listbox"
          className="absolute z-30 left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-xl shadow-lg max-h-60 overflow-y-auto divide-y divide-slate-100"
        >
          {suggestions.map((suggestion, idx) => {
            const text = suggestion.placePrediction?.text.text ?? '';
            if (!text) return null;
            return (
              <li key={`${text}-${idx}`}>
                <button
                  type="button"
                  onClick={() => void handleSelectSuggestion(suggestion)}
                  className="w-full text-left px-3.5 py-2.5 text-sm text-slate-700 hover:bg-cyan-50 hover:text-cyan-950 transition-colors flex items-start gap-2.5"
                >
                  <MapPin className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                  <span className="leading-snug">{text}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

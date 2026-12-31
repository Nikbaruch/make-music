import React, { useEffect, useRef } from 'react';
import {
  BASS_INSTRUMENTS,
  LEAD_INSTRUMENTS,
  NOTE_NAMES,
  SCALES,
  VOICE_INSTRUMENTS,
} from '../lib/musicTheory';
import { synthEngine } from '../lib/synthEngine';
import type { EngineStatus, ScaleId, TrackConfig, TrackRole } from '../lib/types';

export type TrackerViewMode = 'tracker' | 'pianoroll' | 'raw';

interface FT2TopDeckProps {
  title: string;
  bpm: number;
  onChangeBpm: (v: number) => void;
  totalSteps: number;
  onChangeTotalSteps: (v: number) => void;
  rootPc: number;
  onShiftRoot: (delta: 1 | -1) => void;
  scaleId: ScaleId;
  onCycleScale: () => void;
  tracks: Record<TrackRole, TrackConfig>;
  selectedRole: TrackRole;
  onSelectRole: (r: TrackRole) => void;
  onUpdateTrack: (role: TrackRole, patch: Partial<TrackConfig>) => void;
  isPlaying: boolean;
  onPlay: () => void;
  onStop: () => void;
  onOpenVault: () => void;
  onImportMidi: (file: File) => void;
  onExportMidi: () => void;
  onExportCSV: () => void;
  onUndo: () => void;
  canUndo: boolean;
  onClearAll: () => void;
  viewMode: TrackerViewMode;
  onCycleViewMode: () => void;
  engineStatus: EngineStatus;
  aiConfigured: boolean;
  aiBadgeLabel: string;
}

const ROLES: TrackRole[] = ['melody', 'bass', 'voice'];
const STEP_PRESETS = [32, 64, 128, 256];

export const FT2TopDeck: React.FC<FT2TopDeckProps> = ({
  title,
  bpm,
  onChangeBpm,
  totalSteps,
  onChangeTotalSteps,
  rootPc,
  onShiftRoot,
  scaleId,
  onCycleScale,
  tracks,
  selectedRole,
  onSelectRole,
  onUpdateTrack,
  isPlaying,
  onPlay,
  onStop,
  onOpenVault,
  onImportMidi,
  onExportMidi,
  onExportCSV,
  onUndo,
  canUndo,
  onClearAll,
  viewMode,
  onCycleViewMode,
  engineStatus,
  aiConfigured,
  aiBadgeLabel,
}) => {
  const scopeRef = useRef<HTMLCanvasElement | null>(null);
  const midiInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const c = scopeRef.current;
      if (c) {
        const ctx = c.getContext('2d');
        if (ctx) {
          const w = c.width;
          const h = c.height;
          ctx.fillStyle = '#000000';
          ctx.fillRect(0, 0, w, h);
          const wave = synthEngine.getWaveform();
          ctx.strokeStyle = isPlaying ? '#ccff00' : '#3a4c6e';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          for (let i = 0; i < wave.length; i++) {
            const x = (i / (wave.length - 1)) * w;
            const y = h / 2 + (isPlaying ? wave[i] * (h * 0.42) : 0);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying]);

  const instList =
    selectedRole === 'bass'
      ? BASS_INSTRUMENTS
      : selectedRole === 'voice'
        ? VOICE_INSTRUMENTS
        : LEAD_INSTRUMENTS;

  const isBusy = engineStatus === 'loading' || engineStatus === 'generating';

  return (
    <div className="ft-panel px-2 py-1.5 flex flex-wrap items-center justify-between gap-2 shrink-0 text-[11px]">
      {/* Brand + Scope + Play/Stop */}
      <div className="flex items-center gap-1.5">
        <div className="ft-well px-2 py-1 flex items-center gap-2 crt-scan">
          <span className="font-pixel text-xs sm:text-sm font-bold text-[#ccff00] ft-logo-glitch">
            KHAOS//FT2
          </span>
          <canvas ref={scopeRef} width={84} height={22} className="hidden sm:block" />
          <span className="hidden xl:inline text-[10px] text-[#ffe94a] max-w-[140px] truncate">
            {title}
          </span>
        </div>

        <button
          onClick={onPlay}
          title="Play (Espace)"
          className={`ft-btn h-7 px-3 text-[11px] font-bold uppercase ${
            isPlaying ? 'ft-btn-lime ft-btn-down' : 'ft-btn-lime'
          }`}
        >
          ▶ PLAY
        </button>
        <button onClick={onStop} className="ft-btn h-7 px-2.5 text-[11px] font-bold uppercase">
          ■ STOP
        </button>
      </div>

      {/* 3 Simple Controls: KEY · BPM · TRACK + INSTRUMENT */}
      <div className="flex flex-wrap items-center gap-1.5">
        {/* KEY + SCALE */}
        <div className="ft-well px-1.5 py-0.5 flex items-center gap-1">
          <span className="text-[#8ba4cf] text-[10px]">KEY</span>
          <span className="text-[#ccff00] font-extrabold w-5 text-center">
            {NOTE_NAMES[rootPc]}
          </span>
          <button
            onClick={onCycleScale}
            title="Changer de gamme"
            className="text-[#00f0ff] font-bold text-[10px] px-1 hover:underline cursor-pointer"
          >
            {SCALES[scaleId].shortLabel}
          </button>
          <button onClick={() => onShiftRoot(1)} className="ft-btn w-5 h-5 text-[9px]">
            ▲
          </button>
          <button onClick={() => onShiftRoot(-1)} className="ft-btn w-5 h-5 text-[9px]">
            ▼
          </button>
        </div>

        {/* BPM */}
        <div className="ft-well px-1.5 py-0.5 flex items-center gap-1">
          <span className="text-[#8ba4cf] text-[10px]">BPM</span>
          <span className="text-[#ffe94a] font-extrabold w-7 text-right">{bpm}</span>
          <button
            onClick={() => onChangeBpm(Math.min(220, bpm + 4))}
            className="ft-btn w-5 h-5 text-[9px]"
          >
            ▲
          </button>
          <button
            onClick={() => onChangeBpm(Math.max(60, bpm - 4))}
            className="ft-btn w-5 h-5 text-[9px]"
          >
            ▼
          </button>
        </div>

        {/* Pattern Length (32 / 64 / 128 / 256 steps) */}
        <div className="ft-well px-1.5 py-0.5 flex items-center gap-1" title="Longueur de la pattern (lignes)">
          <span className="text-[#8ba4cf] text-[10px]">LEN</span>
          <span className="text-[#00f0ff] font-extrabold w-7 text-right">{totalSteps}</span>
          <button
            onClick={() => {
              const i = STEP_PRESETS.indexOf(totalSteps);
              onChangeTotalSteps(STEP_PRESETS[Math.min(STEP_PRESETS.length - 1, i === -1 ? 1 : i + 1)]);
            }}
            disabled={totalSteps >= 256}
            className="ft-btn w-5 h-5 text-[9px]"
          >
            ▲
          </button>
          <button
            onClick={() => {
              const i = STEP_PRESETS.indexOf(totalSteps);
              onChangeTotalSteps(STEP_PRESETS[Math.max(0, i === -1 ? 1 : i - 1)]);
            }}
            disabled={totalSteps <= 32}
            className="ft-btn w-5 h-5 text-[9px]"
          >
            ▼
          </button>
        </div>

        {/* Track selector + Instrument */}
        <div className="flex items-center gap-1">
          {ROLES.map((r) => {
            const tr = tracks[r];
            const active = selectedRole === r;
            return (
              <div key={r} className="flex items-center">
                <button
                  onClick={() => onSelectRole(r)}
                  className={`ft-btn h-7 px-2 text-[10px] font-bold ${
                    active ? 'ft-btn-down' : ''
                  }`}
                  style={{ color: tr.muted ? '#66758f' : tr.color }}
                >
                  {tr.shortLabel}
                </button>
                <button
                  onClick={() => onUpdateTrack(r, { muted: !tr.muted })}
                  title={`Mute ${tr.shortLabel}`}
                  className={`ft-btn h-7 w-4 text-[8px] font-bold ${
                    tr.muted ? 'ft-btn-magenta' : 'text-[#8aa2cc]'
                  }`}
                >
                  M
                </button>
              </div>
            );
          })}

          <select
            value={tracks[selectedRole].program}
            onChange={(e) => onUpdateTrack(selectedRole, { program: Number(e.target.value) })}
            className="ft-well h-7 px-1.5 text-[10px] text-[#ffe94a] font-bold focus:outline-none"
          >
            {instList.map((inst) => (
              <option key={inst.program} value={inst.program} className="bg-black text-white">
                {inst.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* AI Loader + MIDI/CSV + View */}
      <div className="flex items-center gap-1">
        <button
          onClick={onOpenVault}
          title="Configurer OpenRouter API / Modèle"
          className={`ft-btn h-7 px-2.5 text-[10px] font-bold uppercase max-w-[150px] truncate ${
            isBusy
              ? 'ft-btn-amber animate-pulse'
              : aiConfigured
                ? 'ft-btn-cyan'
                : 'ft-btn-magenta'
          }`}
        >
          {isBusy ? 'AI...' : aiConfigured ? aiBadgeLabel : 'API KEY'}
        </button>

        <button
          onClick={() => midiInputRef.current?.click()}
          title="Importer un .mid (extraction monophonique auto)"
          className="ft-btn h-7 px-2 text-[10px] font-bold uppercase"
        >
          IMP.MID
          <input
            ref={midiInputRef}
            type="file"
            accept=".mid,.midi"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onImportMidi(f);
              e.target.value = '';
            }}
          />
        </button>

        <button
          onClick={onExportMidi}
          className="ft-btn h-7 px-2 text-[10px] font-bold uppercase text-[#ccff00]"
        >
          .MID
        </button>

        <button
          onClick={onExportCSV}
          className="ft-btn h-7 px-2 text-[10px] font-bold uppercase text-[#00f0ff]"
        >
          .CSV
        </button>

        <button
          onClick={onCycleViewMode}
          className="ft-btn h-7 px-2 text-[10px] font-bold uppercase text-[#ffe94a]"
        >
          {viewMode === 'tracker' ? 'GRID' : viewMode === 'pianoroll' ? 'ROLL' : 'RAW'}
        </button>

        <button
          onClick={onUndo}
          disabled={!canUndo}
          title="Undo"
          className="ft-btn h-7 px-1.5 text-[10px] font-bold"
        >
          ↶
        </button>
        <button
          onClick={onClearAll}
          title="Tout effacer"
          className="ft-btn h-7 px-1.5 text-[10px] font-bold text-[#ff7ca3]"
        >
          CLR
        </button>
      </div>
    </div>
  );
};

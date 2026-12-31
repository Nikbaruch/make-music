import React, { useEffect, useMemo, useRef, useState } from 'react';
import { notesToAbc } from '../lib/abcCodec';
import { exportTrackerASCII, exportTrackerTable } from '../lib/midiCodec';
import {
  getScalePitchClasses,
  midiToTrackerNote,
  NOTE_NAMES,
  SCALES,
  trackerNoteToMidi,
} from '../lib/musicTheory';
import { synthEngine } from '../lib/synthEngine';
import type { NoteEvent, ScaleId, TrackConfig, TrackRole } from '../lib/types';
import type { TrackerViewMode } from './FT2TopDeck';

interface TrackerGridProps {
  view: TrackerViewMode;
  notes: NoteEvent[];
  totalSteps: number;
  bpm: number;
  rootPc: number;
  scaleId: ScaleId;
  tracks: Record<TrackRole, TrackConfig>;
  currentStep: number;
  isPlaying: boolean;
  selectedRole: TrackRole;
  onSelectRole: (r: TrackRole) => void;
  onSetCellNote: (role: TrackRole, step: number, pitch: number, durationSteps?: number) => void;
  onDeleteCellNote: (role: TrackRole, step: number) => void;
  onTransposeCell: (role: TrackRole, step: number, deltaSemitones: number) => void;
  onResizeCellDuration: (role: TrackRole, step: number, deltaSteps: number) => void;
  onApplyAbc: (abcText: string) => void;
}

const LANES: TrackRole[] = ['melody', 'bass', 'voice'];

function hex2(v: number): string {
  return Math.max(0, Math.min(255, Math.round(v)))
    .toString(16)
    .toUpperCase()
    .padStart(2, '0');
}

export const TrackerGrid: React.FC<TrackerGridProps> = ({
  view,
  notes,
  totalSteps,
  bpm,
  rootPc,
  scaleId,
  tracks,
  currentStep,
  isPlaying,
  selectedRole,
  onSelectRole,
  onSetCellNote,
  onDeleteCellNote,
  onTransposeCell,
  onResizeCellDuration,
  onApplyAbc,
}) => {
  const [selectedStep, setSelectedStep] = useState(0);
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState('');
  const [punchOctave, setPunchOctave] = useState(4);
  const [rawFormat, setRawFormat] = useState<'abc' | 'ascii' | 'csv' | 'tsv'>('abc');
  const [abcDraft, setAbcDraft] = useState('');
  const activeRowRef = useRef<HTMLTableRowElement | null>(null);

  const noteMap = useMemo(() => {
    const map = new Map<string, NoteEvent>();
    const offSet = new Set<string>();
    for (const n of notes) {
      map.set(`${n.track}:${n.step}`, n);
      const end = n.step + n.durationSteps;
      if (end < totalSteps) offSet.add(`${n.track}:${end}`);
    }
    return { map, offSet };
  }, [notes, totalSteps]);

  useEffect(() => {
    if (isPlaying && view === 'tracker' && activeRowRef.current) {
      activeRowRef.current.scrollIntoView({ block: 'center', behavior: 'auto' });
    }
  }, [currentStep, isPlaying, view]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (editing) return;
    const laneIdx = LANES.indexOf(selectedRole);

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedStep((s) => (s + 1) % totalSteps);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedStep((s) => (s - 1 + totalSteps) % totalSteps);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      onSelectRole(LANES[(laneIdx + 1) % LANES.length]);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      onSelectRole(LANES[(laneIdx - 1 + LANES.length) % LANES.length]);
    } else if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault();
      onDeleteCellNote(selectedRole, selectedStep);
    } else if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      onTransposeCell(selectedRole, selectedStep, 1);
    } else if (e.key === '-') {
      e.preventDefault();
      onTransposeCell(selectedRole, selectedStep, -1);
    } else if (e.key === ']') {
      e.preventDefault();
      onResizeCellDuration(selectedRole, selectedStep, 1);
    } else if (e.key === '[') {
      e.preventDefault();
      onResizeCellDuration(selectedRole, selectedStep, -1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const existing = noteMap.map.get(`${selectedRole}:${selectedStep}`);
      setEditText(
        existing
          ? midiToTrackerNote(existing.pitch)
          : `${NOTE_NAMES[rootPc]}-${selectedRole === 'bass' ? 2 : punchOctave}`
      );
      setEditing(true);
    }
  };

  const commitInlineEdit = () => {
    const t = editText.trim();
    if (!t || t === '---' || t === '.') {
      onDeleteCellNote(selectedRole, selectedStep);
    } else {
      const midi = trackerNoteToMidi(t);
      if (midi !== null) {
        onSetCellNote(selectedRole, selectedStep, midi);
        synthEngine.auditionNote(selectedRole, midi);
      }
    }
    setEditing(false);
  };

  const scalePunchNotes = useMemo(() => {
    const intervals = SCALES[scaleId].intervals;
    const baseOct = selectedRole === 'bass' ? Math.min(3, punchOctave) : punchOctave;
    const baseMidi = (baseOct + 1) * 12 + rootPc;
    return intervals.map((iv) => Math.max(24, Math.min(96, baseMidi + iv)));
  }, [rootPc, scaleId, punchOctave, selectedRole]);

  const rawText = useMemo(() => {
    if (view !== 'raw') return '';
    if (rawFormat === 'abc') {
      return notesToAbc({
        notes: notes.filter((n) => n.track === selectedRole),
        title: `KHAOS ${tracks[selectedRole].label}`,
        bpm,
        rootPc,
        scaleId,
        totalSteps,
      });
    }
    if (rawFormat === 'csv') return exportTrackerTable(notes, totalSteps, tracks, bpm, ',');
    if (rawFormat === 'tsv') return exportTrackerTable(notes, totalSteps, tracks, bpm, '\t');
    return exportTrackerASCII(notes, totalSteps, tracks, bpm);
  }, [view, rawFormat, notes, totalSteps, tracks, bpm, rootPc, scaleId, selectedRole]);

  useEffect(() => {
    if (view === 'raw' && rawFormat === 'abc') {
      setAbcDraft(rawText);
    }
  }, [view, rawFormat, rawText]);

  const scalePcs = useMemo(() => getScalePitchClasses(rootPc, scaleId), [rootPc, scaleId]);

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-black relative">
      {view === 'tracker' && (
        <>
          <div
            tabIndex={0}
            onKeyDown={handleKeyDown}
            className="flex-1 overflow-y-auto overflow-x-auto focus:outline-none crt-scan"
          >
            <table className="w-full border-collapse text-[14px] leading-[1.25] font-bold">
              <thead className="sticky top-0 z-20 bg-[#1a2436] border-b-2 border-[#6c85b3]">
                <tr>
                  <th className="w-12 px-2 py-1 text-center text-[11px] text-[#dce7ff] border-r-2 border-[#5b729c]">
                    ##
                  </th>
                  {LANES.map((role, idx) => {
                    const tr = tracks[role];
                    return (
                      <th
                        key={role}
                        onClick={() => onSelectRole(role)}
                        className={`px-3 py-1 text-left border-r-2 border-[#5b729c] cursor-pointer ${
                          selectedRole === role ? 'bg-[#34486b]' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between text-[11px]">
                          <span style={{ color: tr.color }}>
                            0{idx + 1} · {tr.label} (MONO)
                          </span>
                          <span className="text-[10px] text-[#8ba4cf] font-normal">
                            NOTE · INS · DUR
                          </span>
                        </div>
                      </th>
                    );
                  })}
                  <th className="w-12 px-2 py-1 text-center text-[11px] text-[#dce7ff]">##</th>
                </tr>
              </thead>

              <tbody>
                {Array.from({ length: totalSteps }, (_, step) => {
                  const isBar = step % 16 === 0;
                  const isBeat = step % 4 === 0;
                  const isPlayhead = isPlaying && currentStep === step;
                  const isCursorRow = !isPlaying && selectedStep === step;
                  const rowHex = hex2(step);

                  return (
                    <tr
                      key={step}
                      ref={isPlayhead ? activeRowRef : null}
                      className={
                        isPlayhead
                          ? 'ft-play-bar text-black'
                          : isCursorRow
                            ? 'ft-cursor-bar'
                            : isBar
                              ? 'bg-[#0b101a] border-t border-[#324363]'
                              : isBeat
                                ? 'bg-[#060910]'
                                : 'bg-black'
                      }
                    >
                      <td
                        className={`px-2 py-[2px] text-center border-r-2 border-[#4e658f] ${
                          isPlayhead
                            ? 'text-black font-extrabold'
                            : isCursorRow
                              ? 'text-white font-extrabold'
                              : isBar
                                ? 'text-[#ccff00]'
                                : isBeat
                                  ? 'text-[#dce7ff]'
                                  : 'text-[#6c7f9e]'
                        }`}
                      >
                        {rowHex}
                      </td>

                      {LANES.map((role) => {
                        const note = noteMap.map.get(`${role}:${step}`);
                        const isOff = !note && noteMap.offSet.has(`${role}:${step}`);
                        const isFocus = selectedRole === role && selectedStep === step;
                        const tr = tracks[role];

                        return (
                          <td
                            key={role}
                            onClick={() => {
                              onSelectRole(role);
                              setSelectedStep(step);
                              setEditing(false);
                              if (note) synthEngine.auditionNote(role, note.pitch, note.velocity);
                            }}
                            onDoubleClick={() => {
                              onSelectRole(role);
                              setSelectedStep(step);
                              setEditText(
                                note
                                  ? midiToTrackerNote(note.pitch)
                                  : `${NOTE_NAMES[rootPc]}-${role === 'bass' ? 2 : punchOctave}`
                              );
                              setEditing(true);
                            }}
                            className={`px-3 py-[2px] border-r-2 border-[#4e658f] whitespace-nowrap cursor-pointer ${
                              isFocus && !isPlayhead
                                ? 'outline outline-2 outline-[#ccff00] -outline-offset-2 bg-[#1e2d4a]'
                                : ''
                            }`}
                          >
                            {isFocus && editing ? (
                              <input
                                autoFocus
                                value={editText}
                                onChange={(e) => setEditText(e.target.value)}
                                onBlur={commitInlineEdit}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    commitInlineEdit();
                                  } else if (e.key === 'Escape') {
                                    e.preventDefault();
                                    setEditing(false);
                                  }
                                }}
                                className="w-20 bg-black text-[#ccff00] border border-[#ccff00] px-1 text-xs uppercase focus:outline-none"
                              />
                            ) : note ? (
                              <div className="flex items-center gap-4">
                                <span style={{ color: isPlayhead ? '#000000' : tr.color }}>
                                  {midiToTrackerNote(note.pitch)}
                                </span>
                                <span className={isPlayhead ? 'text-black/75' : 'text-[#ffe94a]/90'}>
                                  {hex2(tr.program)}
                                </span>
                                <span className={isPlayhead ? 'text-black/75' : 'text-[#00f0ff]'}>
                                  {hex2(note.durationSteps)}
                                </span>
                              </div>
                            ) : isOff ? (
                              <span className={isPlayhead ? 'text-black/70' : 'text-[#6c82ad]'}>
                                === ·· ··
                              </span>
                            ) : (
                              <span
                                className={
                                  isPlayhead
                                    ? 'text-black/40'
                                    : isCursorRow
                                      ? 'text-[#a5bce6]'
                                      : 'text-[#34425c]'
                                }
                              >
                                ··· ·· ··
                              </span>
                            )}
                          </td>
                        );
                      })}

                      <td
                        className={`px-2 py-[2px] text-center ${
                          isPlayhead
                            ? 'text-black font-extrabold'
                            : isCursorRow
                              ? 'text-white font-extrabold'
                              : isBar
                                ? 'text-[#ccff00]'
                                : isBeat
                                  ? 'text-[#dce7ff]'
                                  : 'text-[#6c7f9e]'
                        }`}
                      >
                        {rowHex}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Slim Punch-In Scale Keyboard */}
          <div className="ft-panel px-2 py-1 flex items-center justify-between gap-2 text-[10px] shrink-0">
            <div className="flex items-center gap-1 overflow-x-auto">
              <span className="text-[#ccff00] font-bold mr-1">
                {tracks[selectedRole].shortLabel}@{hex2(selectedStep)}
              </span>
              {scalePunchNotes.map((midi) => (
                <button
                  key={midi}
                  onClick={() => {
                    onSetCellNote(
                      selectedRole,
                      selectedStep,
                      midi,
                      selectedRole === 'voice' ? 4 : 2
                    );
                    synthEngine.auditionNote(selectedRole, midi, 104);
                    setSelectedStep((s) => (s + 2) % totalSteps);
                  }}
                  className="ft-btn px-2 h-5 text-[10px] font-bold"
                >
                  {midiToTrackerNote(midi)}
                </button>
              ))}
              <button
                onClick={() => {
                  onDeleteCellNote(selectedRole, selectedStep);
                  setSelectedStep((s) => (s + 1) % totalSteps);
                }}
                className="ft-btn px-2 h-5 text-[10px] text-[#ff5c93]"
              >
                ---
              </button>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <span className="text-[#9eb4db]">OCT</span>
              {[2, 3, 4, 5].map((o) => (
                <button
                  key={o}
                  onClick={() => setPunchOctave(o)}
                  className={`ft-btn w-5 h-5 text-[10px] ${
                    punchOctave === o ? 'ft-btn-cyan ft-btn-down' : ''
                  }`}
                >
                  {o}
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {view === 'pianoroll' && (
        <div className="flex-1 overflow-auto p-1.5 bg-black">
          <div className="min-w-[680px] border-2 border-[#4e658f] relative">
            {Array.from({ length: 48 }, (_, idx) => {
              const pitch = 83 - idx;
              const inScale = scalePcs.has(pitch % 12);
              const isRoot = pitch % 12 === rootPc;
              const rowNotes = notes.filter((n) => n.pitch === pitch);

              return (
                <div
                  key={pitch}
                  className={`flex items-center h-3.5 border-b border-[#111929] relative ${
                    isRoot ? 'bg-[#ccff00]/10' : inScale ? 'bg-[#080d17]' : 'bg-black'
                  }`}
                >
                  <div
                    className={`w-10 shrink-0 text-[9px] px-1 border-r border-[#334463] leading-none ${
                      isRoot ? 'text-[#ccff00] font-bold' : 'text-[#6c80a6]'
                    }`}
                  >
                    {pitch % 12 === 0 || isRoot ? midiToTrackerNote(pitch) : ''}
                  </div>
                  <div className="flex-1 h-full relative">
                    {Array.from({ length: Math.ceil(totalSteps / 4) }, (_, b) => (
                      <div
                        key={b}
                        className={`absolute top-0 bottom-0 ${
                          b % 4 === 0 ? 'border-l border-[#334669]' : 'border-l border-[#121a2b]'
                        }`}
                        style={{ left: `${((b * 4) / totalSteps) * 100}%` }}
                      />
                    ))}
                    {isPlaying && (
                      <div
                        className="absolute top-0 bottom-0 w-[2px] bg-[#ccff00] z-10 pointer-events-none"
                        style={{ left: `${(currentStep / totalSteps) * 100}%` }}
                      />
                    )}
                    {rowNotes.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => synthEngine.auditionNote(n.track, n.pitch, n.velocity)}
                        className="absolute top-[1px] bottom-[1px] cursor-pointer"
                        style={{
                          left: `${(n.step / totalSteps) * 100}%`,
                          width: `${Math.max(1.2, (n.durationSteps / totalSteps) * 100)}%`,
                          backgroundColor: tracks[n.track].color,
                        }}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {view === 'raw' && (
        <div className="flex-1 flex flex-col p-1.5 gap-1.5 bg-[#0a0f18]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              {(['abc', 'ascii', 'csv', 'tsv'] as const).map((fmt) => (
                <button
                  key={fmt}
                  onClick={() => setRawFormat(fmt)}
                  className={`ft-btn px-2.5 h-6 text-[10px] font-bold uppercase ${
                    rawFormat === fmt ? 'ft-btn-lime ft-btn-down' : ''
                  }`}
                >
                  {fmt}
                </button>
              ))}
            </div>
            {rawFormat === 'abc' && (
              <button
                onClick={() => onApplyAbc(abcDraft)}
                className="ft-btn ft-btn-cyan px-3 h-6 text-[10px] font-bold uppercase"
              >
                APPLY ABC → {tracks[selectedRole].shortLabel}
              </button>
            )}
          </div>
          <textarea
            readOnly={rawFormat !== 'abc'}
            value={rawFormat === 'abc' ? abcDraft : rawText}
            onChange={(e) => {
              if (rawFormat === 'abc') setAbcDraft(e.target.value);
            }}
            className="flex-1 w-full ft-well p-2 text-[12px] text-[#ccff00] leading-relaxed resize-none focus:outline-none select-text"
          />
        </div>
      )}
    </div>
  );
};

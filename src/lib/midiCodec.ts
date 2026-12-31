import { Midi } from '@tonejs/midi';
import { enforceAllMonophonic } from './monoEngine';
import { createNoteId, midiToTrackerNote } from './musicTheory';
import type { NoteEvent, TrackConfig, TrackRole } from './types';

const ROLE_ORDER: TrackRole[] = ['melody', 'bass', 'voice'];

export function exportNotesToMidiBytes(
  notes: NoteEvent[],
  bpm: number,
  tracks: Record<TrackRole, TrackConfig>
): Uint8Array {
  const midi = new Midi();
  midi.header.setTempo(bpm);
  midi.header.timeSignatures.push({ ticks: 0, timeSignature: [4, 4], measures: 0 });

  const secondsPerStep = 60 / bpm / 4;

  for (const role of ROLE_ORDER) {
    const cfg = tracks[role];
    const roleNotes = notes
      .filter((n) => n.track === role)
      .sort((a, b) => a.step - b.step);

    if (roleNotes.length === 0) continue;

    const track = midi.addTrack();
    track.name = cfg.label;
    track.channel = cfg.channel;
    track.instrument.number = cfg.program;

    for (const n of roleNotes) {
      track.addNote({
        midi: Math.max(0, Math.min(127, n.pitch)),
        time: n.step * secondsPerStep,
        duration: Math.max(0.05, n.durationSteps * secondsPerStep),
        velocity: Math.max(0.05, Math.min(1, n.velocity / 127)),
      });
    }
  }

  return midi.toArray();
}

export interface ImportedMidiResult {
  notes: NoteEvent[];
  bpm: number;
  totalSteps: number;
  programs: Partial<Record<TrackRole, number>>;
}

/**
 * Imports ANY .mid file (even complex polyphonic songs!) and automatically extracts
 * a clean MONOPHONIC lead melody (Skyline algorithm) + monophonic bassline!
 */
export function importMidiFromBuffer(buffer: ArrayBuffer, maxSteps = 64): ImportedMidiResult {
  const midi = new Midi(buffer);
  const bpm = Math.round(midi.header.tempos[0]?.bpm ?? 120);
  const secondsPerStep = 60 / bpm / 4;

  const melodicTracks = midi.tracks.filter((t) => t.channel !== 9 && t.notes.length > 0);
  const rawNotes: NoteEvent[] = [];
  const programs: Partial<Record<TrackRole, number>> = {};

  // Classify tracks: lowest average pitch or bass program -> bass; highest -> melody; rest -> voice
  const scored = melodicTracks.map((t) => {
    const avgPitch = t.notes.reduce((s, n) => s + n.midi, 0) / Math.max(1, t.notes.length);
    const prog = t.instrument?.number ?? 0;
    return { t, avgPitch, prog, isBass: prog >= 32 && prog <= 39 };
  });

  const roleMap = new Map<typeof melodicTracks[number], TrackRole>();

  if (scored.length === 1) {
    // Single-track piano MIDI: split notes >= C3 (48) to Melody (Skyline) and < C3 to Bass!
    const only = scored[0];
    programs.melody = only.prog;
    for (const n of only.t.notes) {
      const step = Math.round(n.time / secondsPerStep);
      if (step < 0 || step >= maxSteps) continue;
      const role: TrackRole = n.midi < 50 ? 'bass' : 'melody';
      rawNotes.push({
        id: createNoteId(role.slice(0, 3)),
        track: role,
        channel: role === 'bass' ? 1 : 0,
        pitch: n.midi,
        velocity: Math.max(40, Math.min(127, Math.round(n.velocity * 127))),
        step,
        durationSteps: Math.max(1, Math.min(maxSteps - step, Math.round(n.duration / secondsPerStep))),
      });
    }
  } else {
    const explicitBass = scored.find((s) => s.isBass);
    if (explicitBass) {
      roleMap.set(explicitBass.t, 'bass');
    } else if (scored.length >= 2) {
      const lowest = [...scored].sort((a, b) => a.avgPitch - b.avgPitch)[0];
      if (lowest.avgPitch < 55) roleMap.set(lowest.t, 'bass');
    }

    const rest = scored.filter((s) => !roleMap.has(s.t)).sort((a, b) => b.avgPitch - a.avgPitch);
    if (rest.length > 0) {
      roleMap.set(rest[0].t, 'melody');
      for (let i = 1; i < rest.length; i++) {
        roleMap.set(rest[i].t, 'voice');
      }
    }

    for (const item of scored) {
      const role = roleMap.get(item.t) ?? 'melody';
      if (programs[role] === undefined) programs[role] = item.prog;
      const channel = role === 'melody' ? 0 : role === 'bass' ? 1 : 2;
      for (const n of item.t.notes) {
        const step = Math.round(n.time / secondsPerStep);
        if (step < 0 || step >= maxSteps) continue;
        rawNotes.push({
          id: createNoteId(role.slice(0, 3)),
          track: role,
          channel,
          pitch: n.midi,
          velocity: Math.max(40, Math.min(127, Math.round(n.velocity * 127))),
          step,
          durationSteps: Math.max(1, Math.min(maxSteps - step, Math.round(n.duration / secondsPerStep))),
        });
      }
    }
  }

  // Enforce clean monophonic Skyline reduction on all tracks!
  const monoNotes = enforceAllMonophonic(rawNotes, maxSteps);
  const maxStep = monoNotes.reduce((m, n) => Math.max(m, n.step + n.durationSteps), 32);
  const totalSteps = maxStep <= 32 ? 32 : maxStep <= 64 ? 64 : maxStep <= 128 ? 128 : 256;

  return { notes: monoNotes, bpm, totalSteps: Math.min(maxSteps, totalSteps), programs };
}

function hex2(v: number): string {
  return Math.max(0, Math.min(255, Math.round(v)))
    .toString(16)
    .toUpperCase()
    .padStart(2, '0');
}

export function exportTrackerTable(
  notes: NoteEvent[],
  totalSteps: number,
  tracks: Record<TrackRole, TrackConfig>,
  bpm: number,
  delimiter: ',' | '\t' = ','
): string {
  const header = [
    'ROW', 'BAR', 'BPM',
    'MEL_NOTE', 'MEL_INST', 'MEL_DUR',
    'BAS_NOTE', 'BAS_INST', 'BAS_DUR',
    'VOX_NOTE', 'VOX_INST', 'VOX_DUR',
  ];
  const lines = [header.join(delimiter)];

  const findAt = (role: TrackRole, step: number) => notes.find((n) => n.track === role && n.step === step);
  const endedAt = (role: TrackRole, step: number) =>
    notes.some((n) => n.track === role && n.step + n.durationSteps === step);

  for (let row = 0; row < totalSteps; row++) {
    const bar = `${Math.floor(row / 16) + 1}:${Math.floor((row % 16) / 4) + 1}`;
    const cols: string[] = [hex2(row), bar, row === 0 ? String(bpm) : ''];
    for (const role of ROLE_ORDER) {
      const n = findAt(role, row);
      if (n) {
        cols.push(midiToTrackerNote(n.pitch), hex2(tracks[role].program), hex2(n.durationSteps));
      } else if (endedAt(role, row)) {
        cols.push('===', '..', '..');
      } else {
        cols.push('---', '..', '..');
      }
    }
    lines.push(cols.join(delimiter));
  }
  return lines.join('\n');
}

export function exportTrackerASCII(
  notes: NoteEvent[],
  totalSteps: number,
  tracks: Record<TrackRole, TrackConfig>,
  bpm: number
): string {
  const lines = [
    `KHAOS//FT2 | BPM=${bpm} | STEPS=${totalSteps}`,
    `ROW | MELODY        | BASS          | VOICE`,
    `----+---------------+---------------+--------------`,
  ];
  const fmt = (role: TrackRole, step: number) => {
    const n = notes.find((x) => x.track === role && x.step === step);
    if (n) return `${midiToTrackerNote(n.pitch)} ${hex2(tracks[role].program)} ${hex2(n.velocity)} ${hex2(n.durationSteps)}`;
    if (notes.some((x) => x.track === role && x.step + x.durationSteps === step)) return `=== .. .. ..`;
    return `--- .. .. ..`;
  };
  for (let r = 0; r < totalSteps; r++) {
    if (r > 0 && r % 16 === 0) lines.push(`----+---------------+---------------+--------------`);
    lines.push(` ${hex2(r)} | ${fmt('melody', r)} | ${fmt('bass', r)} | ${fmt('voice', r)}`);
  }
  return lines.join('\n');
}

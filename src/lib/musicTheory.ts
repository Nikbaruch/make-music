import type { NoteEvent, ScaleId, TrackConfig, TrackRole } from './types';

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

export interface ScaleDef {
  id: ScaleId;
  label: string;
  shortLabel: string;
  intervals: number[];
  isMinor: boolean;
}

export const SCALES: Record<ScaleId, ScaleDef> = {
  minor: { id: 'minor', label: 'Minor', shortLabel: 'MIN', intervals: [0, 2, 3, 5, 7, 8, 10], isMinor: true },
  major: { id: 'major', label: 'Major', shortLabel: 'MAJ', intervals: [0, 2, 4, 5, 7, 9, 11], isMinor: false },
  phrygian: { id: 'phrygian', label: 'Phrygian', shortLabel: 'PHR', intervals: [0, 1, 3, 5, 7, 8, 10], isMinor: true },
  dorian: { id: 'dorian', label: 'Dorian', shortLabel: 'DOR', intervals: [0, 2, 3, 5, 7, 9, 10], isMinor: true },
  harmonicMinor: { id: 'harmonicMinor', label: 'Harmonic Min', shortLabel: 'HMN', intervals: [0, 2, 3, 5, 7, 8, 11], isMinor: true },
  lydian: { id: 'lydian', label: 'Lydian', shortLabel: 'LYD', intervals: [0, 2, 4, 6, 7, 9, 11], isMinor: false },
  pentMinor: { id: 'pentMinor', label: 'Pent Minor', shortLabel: 'PN-', intervals: [0, 3, 5, 7, 10], isMinor: true },
  pentMajor: { id: 'pentMajor', label: 'Pent Major', shortLabel: 'PN+', intervals: [0, 2, 4, 7, 9], isMinor: false },
};

export interface InstrumentPreset {
  program: number;
  name: string;
  synthVoice:
    | 'sawLead'
    | 'squareLead'
    | 'fmLead'
    | 'piano'
    | 'pluck'
    | 'acidBass'
    | 'subBass'
    | 'fmBass'
    | 'choirPad'
    | 'synthVoice'
    | 'strings'
    | 'brass';
}

export const LEAD_INSTRUMENTS: InstrumentPreset[] = [
  { program: 81, name: 'SAW SYNTH', synthVoice: 'sawLead' },
  { program: 80, name: '8BIT SQUARE', synthVoice: 'squareLead' },
  { program: 0, name: 'PIANO', synthVoice: 'piano' },
  { program: 4, name: 'E-PIANO', synthVoice: 'piano' },
  { program: 82, name: 'FM LEAD', synthVoice: 'fmLead' },
  { program: 46, name: 'PLUCK HARP', synthVoice: 'pluck' },
  { program: 29, name: 'OVERDRIVE GTR', synthVoice: 'sawLead' },
  { program: 73, name: 'FLUTE', synthVoice: 'synthVoice' },
];

export const BASS_INSTRUMENTS: InstrumentPreset[] = [
  { program: 38, name: 'ACID 303', synthVoice: 'acidBass' },
  { program: 39, name: 'SUB REESE', synthVoice: 'subBass' },
  { program: 33, name: 'E-BASS', synthVoice: 'fmBass' },
  { program: 36, name: 'FM SLAP', synthVoice: 'fmBass' },
  { program: 32, name: 'ACOUSTIC BASS', synthVoice: 'subBass' },
];

export const VOICE_INSTRUMENTS: InstrumentPreset[] = [
  { program: 54, name: 'SYNTH VOX', synthVoice: 'synthVoice' },
  { program: 52, name: 'CHOIR AAHS', synthVoice: 'choirPad' },
  { program: 89, name: 'WARM PAD', synthVoice: 'choirPad' },
  { program: 48, name: 'STRINGS', synthVoice: 'strings' },
  { program: 62, name: 'SYNTH BRASS', synthVoice: 'brass' },
];

export const ALL_INSTRUMENTS: InstrumentPreset[] = [
  ...LEAD_INSTRUMENTS,
  ...BASS_INSTRUMENTS,
  ...VOICE_INSTRUMENTS,
];

export function findInstrumentPreset(program: number, role: TrackRole): InstrumentPreset {
  const pool =
    role === 'bass'
      ? BASS_INSTRUMENTS
      : role === 'voice'
        ? VOICE_INSTRUMENTS
        : LEAD_INSTRUMENTS;
  return (
    pool.find((p) => p.program === program) ||
    ALL_INSTRUMENTS.find((p) => p.program === program) ||
    pool[0]
  );
}

export const DEFAULT_TRACKS: Record<TrackRole, TrackConfig> = {
  melody: {
    role: 'melody',
    label: 'MELODY',
    shortLabel: 'MEL',
    channel: 0,
    program: 81,
    color: '#ccff00',
    muted: false,
    solo: false,
    volume: -4,
    enabled: true,
  },
  bass: {
    role: 'bass',
    label: 'BASS',
    shortLabel: 'BAS',
    channel: 1,
    program: 38,
    color: '#ff0055',
    muted: false,
    solo: false,
    volume: -3,
    enabled: true,
  },
  voice: {
    role: 'voice',
    label: 'VOICE',
    shortLabel: 'VOX',
    channel: 2,
    program: 54,
    color: '#00f0ff',
    muted: false,
    solo: false,
    volume: -7,
    enabled: true,
  },
};

export const TRACK_PITCH_RANGES: Record<TrackRole, [number, number]> = {
  melody: [48, 96],
  bass: [24, 55],
  voice: [48, 84],
};

export function midiToTrackerNote(pitch: number): string {
  const clamped = Math.max(0, Math.min(127, Math.round(pitch)));
  const pc = clamped % 12;
  const octave = Math.floor(clamped / 12) - 1;
  const name = NOTE_NAMES[pc];
  return name.length === 1 ? `${name}-${octave}` : `${name}${octave}`;
}

export function trackerNoteToMidi(input: string): number | null {
  const cleaned = input.trim().toUpperCase().replace(/\s+/g, '');
  if (!cleaned || cleaned === '---' || cleaned === '...') return null;
  const match = cleaned.match(/^([A-G])([#B-]?)(-?\d)$/);
  if (!match) return null;
  const [, letter, accidental, octStr] = match;
  const baseMap: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  let pc = baseMap[letter];
  if (accidental === '#') pc += 1;
  else if (accidental === 'B') pc -= 1;
  const octave = parseInt(octStr, 10);
  const midi = (octave + 1) * 12 + pc;
  return midi >= 0 && midi <= 127 ? midi : null;
}

export function getScalePitchClasses(rootPc: number, scaleId: ScaleId): Set<number> {
  return new Set(SCALES[scaleId].intervals.map((iv) => (rootPc + iv) % 12));
}

export function snapPitchToScale(
  pitch: number,
  rootPc: number,
  scaleId: ScaleId,
  minPitch = 0,
  maxPitch = 127
): number {
  const clamped = Math.max(minPitch, Math.min(maxPitch, Math.round(pitch)));
  const pcs = getScalePitchClasses(rootPc, scaleId);
  if (pcs.has(clamped % 12)) return clamped;
  for (let delta = 1; delta <= 6; delta++) {
    if (clamped + delta <= maxPitch && pcs.has((clamped + delta) % 12)) return clamped + delta;
    if (clamped - delta >= minPitch && pcs.has((clamped - delta) % 12)) return clamped - delta;
  }
  return clamped;
}

export interface InferredChord {
  stepStart: number;
  stepEnd: number;
  rootPc: number;
  tones: number[];
  label: string;
}

export function inferChordsFromMelody(
  melodyNotes: NoteEvent[],
  totalSteps: number,
  rootPc: number,
  scaleId: ScaleId
): InferredChord[] {
  const scale = SCALES[scaleId];
  const intervals = scale.intervals.length >= 5 ? scale.intervals : SCALES.minor.intervals;
  const scalePcs = intervals.map((iv) => (rootPc + iv) % 12);
  const windowSize = 8; // half-bar
  const chords: InferredChord[] = [];

  for (let start = 0; start < totalSteps; start += windowSize) {
    const end = Math.min(totalSteps, start + windowSize);
    const slice = melodyNotes.filter((n) => n.step < end && n.step + n.durationSteps > start);

    let bestDegree = 0;
    let bestScore = -1;

    for (let deg = 0; deg < scalePcs.length; deg++) {
      const r = scalePcs[deg];
      const third = scalePcs[(deg + 2) % scalePcs.length];
      const fifth = scalePcs[(deg + 4) % scalePcs.length];

      let score = deg === 0 ? 0.35 : 0;
      for (const n of slice) {
        const pc = n.pitch % 12;
        const w = n.step % 4 === 0 ? 2.0 : 1.0;
        if (pc === r) score += 3.0 * w;
        else if (pc === third) score += 2.4 * w;
        else if (pc === fifth) score += 2.0 * w;
      }
      if (score > bestScore) {
        bestScore = score;
        bestDegree = deg;
      }
    }

    const r = scalePcs[bestDegree];
    const third = scalePcs[(bestDegree + 2) % scalePcs.length];
    const fifth = scalePcs[(bestDegree + 4) % scalePcs.length];
    const thirdIv = (third - r + 12) % 12;
    const suffix = thirdIv === 3 ? 'm' : thirdIv === 4 ? '' : 'sus';

    chords.push({
      stepStart: start,
      stepEnd: end,
      rootPc: r,
      tones: [r, third, fifth],
      label: `${NOTE_NAMES[r]}${suffix}`,
    });
  }

  return chords;
}

export function createNoteId(prefix = 'n'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

import {
  createNoteId,
  inferChordsFromMelody,
  SCALES,
  snapPitchToScale,
  TRACK_PITCH_RANGES,
} from './musicTheory';
import type { NoteEvent, ScaleId, TrackRole } from './types';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Strictly enforces monophony on a single track using the Skyline algorithm:
 *  - If multiple notes share the same step, keeps the highest (for melody/voice) or lowest (for bass)
 *  - Trims durations so no note ever overlaps the next note
 */
export function enforceMonophonic(
  notes: NoteEvent[],
  totalSteps: number,
  pickMode: 'highest' | 'lowest' = 'highest'
): NoteEvent[] {
  const byStep = new Map<number, NoteEvent>();

  for (const n of notes) {
    const step = Math.max(0, Math.min(totalSteps - 1, Math.round(n.step)));
    const prev = byStep.get(step);
    if (!prev) {
      byStep.set(step, { ...n, step });
    } else if (
      (pickMode === 'highest' && n.pitch > prev.pitch) ||
      (pickMode === 'lowest' && n.pitch < prev.pitch)
    ) {
      byStep.set(step, { ...n, step });
    }
  }

  const sorted = Array.from(byStep.values()).sort((a, b) => a.step - b.step);
  for (let i = 0; i < sorted.length; i++) {
    const cur = sorted[i];
    const nextStart = i + 1 < sorted.length ? sorted[i + 1].step : totalSteps;
    const maxDur = Math.max(1, nextStart - cur.step);
    cur.durationSteps = Math.max(1, Math.min(maxDur, Math.round(cur.durationSteps)));
  }

  return sorted;
}

/**
 * Applies monophonic skyline enforcement independently per track.
 */
export function enforceAllMonophonic(notes: NoteEvent[], totalSteps: number): NoteEvent[] {
  const mel = enforceMonophonic(
    notes.filter((n) => n.track === 'melody'),
    totalSteps,
    'highest'
  );
  const bas = enforceMonophonic(
    notes.filter((n) => n.track === 'bass'),
    totalSteps,
    'lowest'
  );
  const vox = enforceMonophonic(
    notes.filter((n) => n.track === 'voice'),
    totalSteps,
    'highest'
  );
  return [...mel, ...bas, ...vox];
}

// Clean musical 4-bar chord degree progressions (0-indexed in scale)
const PROGRESSIONS: Record<string, number[][]> = {
  minor: [
    [0, 5, 2, 6], // i - VI - III - VII (epic / electro)
    [0, 3, 6, 2], // i - iv - VII - III (classic synth)
    [0, 5, 3, 4], // i - VI - iv - v (dark pop)
  ],
  major: [
    [0, 4, 5, 3], // I - V - vi - IV (anthemic)
    [0, 3, 4, 0], // I - IV - V - I (classic)
    [0, 5, 3, 4], // I - vi - IV - V (arcade)
  ],
  phrygian: [
    [0, 1, 0, 6], // i - bII - i - VII (acid techno)
    [0, 1, 2, 1], // i - bII - III - bII (dark psy/indus)
  ],
};

// Clean, genuinely musical 1-bar rhythmic cells (offsets + durations inside 16 steps)
const RHYTHM_CELLS: [number, number][][] = [
  // Catchy synth hook
  [[0, 3], [3, 3], [6, 2], [8, 4], [12, 2], [14, 2]],
  // Melodic anthem
  [[0, 4], [4, 2], [6, 2], [8, 4], [12, 4]],
  // Driving electro
  [[0, 2], [2, 2], [4, 4], [8, 2], [10, 2], [12, 2], [14, 2]],
  // Lyrical ballad
  [[0, 4], [4, 4], [8, 2], [10, 2], [12, 4]],
  // Acid groove
  [[0, 2], [3, 2], [6, 2], [8, 2], [11, 2], [14, 2]],
];

/**
 * Generates a genuinely musical, strictly monophonic 4-bar melody using
 * real chord progressions and A - A' - B - A'' motivic structure (NO random noise!).
 */
export function composeStructuredMelody(options: {
  rootPc: number;
  scaleId: ScaleId;
  totalSteps: number;
  seed: number;
  style?: 'acid' | 'calm' | 'fast' | 'normal';
}): NoteEvent[] {
  const rand = mulberry32(options.seed || Date.now());
  const scale = SCALES[options.scaleId];
  const intervals = scale.intervals;
  const numDegrees = intervals.length;

  const progPool =
    options.scaleId === 'phrygian'
      ? PROGRESSIONS.phrygian
      : scale.isMinor
        ? PROGRESSIONS.minor
        : PROGRESSIONS.major;
  const progression = progPool[Math.floor(rand() * progPool.length)];

  // Choose a clean rhythmic motif for Bar 1 (reused in Bar 2 & Bar 4 for catchiness!)
  const cellIndex =
    options.style === 'calm'
      ? 3
      : options.style === 'acid'
        ? 4
        : options.style === 'fast'
          ? 2
          : Math.floor(rand() * RHYTHM_CELLS.length);
  const cellA = RHYTHM_CELLS[cellIndex];
  const cellB = RHYTHM_CELLS[(cellIndex + 1) % RHYTHM_CELLS.length];

  // Helper: convert scale degree (can be negative or > numDegrees) to MIDI near octave 4-5
  const baseMidi = 60 + options.rootPc; // C4..B4
  const degreeToMidi = (deg: number): number => {
    const oct = Math.floor(deg / numDegrees);
    const rem = ((deg % numDegrees) + numDegrees) % numDegrees;
    return Math.max(55, Math.min(84, baseMidi + oct * 12 + intervals[rem]));
  };

  // Design a stepwise melodic contour relative to chord root (A-motif)
  const contourA: number[] = [0];
  for (let i = 1; i < cellA.length; i++) {
    const prev = contourA[i - 1];
    // Mostly stepwise motion (-1, +1, +2) with occasional 3rd/5th chord leap
    const moves = [-2, -1, 1, 2, 2, 0];
    const step = moves[Math.floor(rand() * moves.length)];
    contourA.push(Math.max(-2, Math.min(6, prev + step)));
  }

  const out: NoteEvent[] = [];
  const numBars = Math.ceil(options.totalSteps / 16);

  for (let bar = 0; bar < numBars; bar++) {
    const chordDeg = progression[bar % progression.length];
    const barStart = bar * 16;
    const isBridge = bar % 4 === 2; // Bar 3 lifts slightly (B section)
    const isCadence = bar % 4 === 3; // Bar 4 resolves cleanly to tonic
    const cell = isBridge ? cellB : cellA;

    for (let i = 0; i < cell.length; i++) {
      const [offset, dur] = cell[i];
      const step = barStart + offset;
      if (step >= options.totalSteps) continue;

      let deg: number;
      if (isCadence && i === cell.length - 1) {
        // Resolve cleanly on root or 5th at the end of Bar 4
        deg = rand() < 0.75 ? 0 : 4;
      } else if (i === 0) {
        // Land solidly on chord tone (root, 3rd, or 5th of current bar's chord)
        const chordTone = [0, 2, 4][Math.floor(rand() * 3)];
        deg = chordDeg + chordTone + (isBridge ? 2 : 0);
      } else {
        const rel = contourA[i % contourA.length];
        deg = chordDeg + rel + (isBridge ? 2 : 0);
      }

      const pitch = degreeToMidi(deg);
      const velocity = offset % 4 === 0 ? 110 : 94;

      out.push({
        id: createNoteId('mel'),
        track: 'melody',
        channel: 0,
        pitch,
        velocity,
        step,
        durationSteps: Math.min(options.totalSteps - step, dur),
      });
    }
  }

  return enforceMonophonic(out, options.totalSteps, 'highest');
}

/**
 * Generates a clean, tight, strictly monophonic bassline harmonically matched to the Melody.
 */
export function matchBassToMelody(options: {
  melody: NoteEvent[];
  rootPc: number;
  scaleId: ScaleId;
  totalSteps: number;
  seed: number;
  style?: 'acid' | 'calm' | 'fast' | 'normal';
}): NoteEvent[] {
  const rand = mulberry32(options.seed || Date.now());
  const chords = inferChordsFromMelody(
    options.melody,
    options.totalSteps,
    options.rootPc,
    options.scaleId
  );

  const out: NoteEvent[] = [];
  for (const ch of chords) {
    let rootMidi = 36 + ch.rootPc; // C2..B2
    if (rootMidi > 46) rootMidi -= 12;
    const octMidi = Math.min(52, rootMidi + 12);
    const fifthMidi = snapPitchToScale(rootMidi + 7, options.rootPc, options.scaleId, 28, 52);

    const hits: { offset: number; pitch: number; dur: number; vel: number }[] =
      options.style === 'calm'
        ? [
            { offset: 0, pitch: rootMidi, dur: 6, vel: 96 },
            { offset: 6, pitch: fifthMidi, dur: 2, vel: 88 },
          ]
        : options.style === 'acid'
          ? [
              { offset: 0, pitch: rootMidi, dur: 2, vel: 112 },
              { offset: 2, pitch: octMidi, dur: 1, vel: 98 },
              { offset: 3, pitch: rootMidi, dur: 2, vel: 106 },
              { offset: 6, pitch: fifthMidi, dur: 2, vel: 102 },
            ]
          : [
              { offset: 0, pitch: rootMidi, dur: 4, vel: 110 },
              { offset: 4, pitch: rootMidi, dur: 2, vel: 98 },
              { offset: 6, pitch: rand() < 0.55 ? fifthMidi : octMidi, dur: 2, vel: 102 },
            ];

    for (const h of hits) {
      const step = ch.stepStart + h.offset;
      if (step >= ch.stepEnd || step >= options.totalSteps) continue;
      out.push({
        id: createNoteId('bas'),
        track: 'bass',
        channel: 1,
        pitch: h.pitch,
        velocity: h.vel,
        step,
        durationSteps: Math.min(options.totalSteps - step, h.dur),
      });
    }
  }

  return enforceMonophonic(out, options.totalSteps, 'lowest');
}

/**
 * Generates a clean monophonic Voice / Counter-melody harmonized a 3rd or 6th from the Melody,
 * with smooth voice-leading and zero unison clashes.
 */
export function matchVoiceToMelody(options: {
  melody: NoteEvent[];
  rootPc: number;
  scaleId: ScaleId;
  totalSteps: number;
  seed: number;
}): NoteEvent[] {
  const chords = inferChordsFromMelody(
    options.melody,
    options.totalSteps,
    options.rootPc,
    options.scaleId
  );
  const [minP, maxP] = TRACK_PITCH_RANGES.voice;
  const out: NoteEvent[] = [];
  let prevPitch = 64 + options.rootPc;

  for (const ch of chords) {
    // Pick the chord tone (3rd or 5th) closest to prevPitch that doesn't collide with melody
    const melHere = options.melody.find(
      (m) => m.step >= ch.stepStart && m.step < ch.stepStart + 4
    );
    const candidates = [ch.tones[1], ch.tones[2], ch.tones[0]].map((pc) => {
      let p = 60 + pc;
      if (Math.abs(p - 12 - prevPitch) < Math.abs(p - prevPitch) && p - 12 >= minP) p -= 12;
      if (Math.abs(p + 12 - prevPitch) < Math.abs(p - prevPitch) && p + 12 <= maxP) p += 12;
      return Math.max(minP, Math.min(maxP, p));
    });

    let chosen = candidates[0];
    if (melHere) {
      const nonUnison = candidates.find((p) => p % 12 !== melHere.pitch % 12);
      if (nonUnison !== undefined) chosen = nonUnison;
    }
    prevPitch = chosen;

    out.push({
      id: createNoteId('vox'),
      track: 'voice',
      channel: 2,
      pitch: chosen,
      velocity: 82,
      step: ch.stepStart,
      durationSteps: Math.min(options.totalSteps - ch.stepStart, ch.stepEnd - ch.stepStart),
    });
  }

  return enforceMonophonic(out, options.totalSteps, 'highest');
}

/**
 * Creates a clean musical variation of an existing monophonic melody (never destructive noise!).
 * Cycles between:
 *  - Mode 0: Keep Bars 1-2 identical, invent a fresh answer in Bars 3-4
 *  - Mode 1: Rhythmic groove remix (syncopation + octave echoes on passing beats)
 *  - Mode 2: Ornamental passing notes connecting melodic leaps cleanly in scale
 */
export function createMusicalVariation(options: {
  melody: NoteEvent[];
  rootPc: number;
  scaleId: ScaleId;
  totalSteps: number;
  seed: number;
}): NoteEvent[] {
  const rand = mulberry32(options.seed || Date.now());
  const clean = enforceMonophonic(options.melody, options.totalSteps, 'highest');
  if (clean.length === 0) {
    return composeStructuredMelody({
      rootPc: options.rootPc,
      scaleId: options.scaleId,
      totalSteps: options.totalSteps,
      seed: options.seed,
    });
  }

  const variantType = options.seed % 3;
  const [minP, maxP] = TRACK_PITCH_RANGES.melody;

  if (variantType === 0) {
    // Keep first half recognizable, recompose second half cleanly
    const half = Math.floor(options.totalSteps / 2);
    const firstHalf = clean.filter((n) => n.step < half).map((n) => ({ ...n, id: createNoteId('var') }));
    const fresh = composeStructuredMelody({
      rootPc: options.rootPc,
      scaleId: options.scaleId,
      totalSteps: options.totalSteps,
      seed: options.seed + 7,
    })
      .filter((n) => n.step >= half)
      .map((n) => ({ ...n, id: createNoteId('var') }));
    return enforceMonophonic([...firstHalf, ...fresh], options.totalSteps, 'highest');
  }

  if (variantType === 1) {
    // Rhythmic remix: split long notes into crisp double-hits / octave bounce
    const remixed: NoteEvent[] = [];
    for (const n of clean) {
      if (n.durationSteps >= 4 && rand() < 0.6) {
        const halfDur = Math.floor(n.durationSteps / 2);
        remixed.push({ ...n, id: createNoteId('var'), durationSteps: halfDur });
        const bouncePitch =
          rand() < 0.5
            ? snapPitchToScale(n.pitch + 3, options.rootPc, options.scaleId, minP, maxP)
            : n.pitch;
        remixed.push({
          ...n,
          id: createNoteId('var'),
          step: n.step + halfDur,
          pitch: bouncePitch,
          durationSteps: n.durationSteps - halfDur,
          velocity: Math.max(76, n.velocity - 10),
        });
      } else {
        remixed.push({ ...n, id: createNoteId('var') });
      }
    }
    return enforceMonophonic(remixed, options.totalSteps, 'highest');
  }

  // Ornamental passing tones between gaps
  const ornamented: NoteEvent[] = [];
  for (let i = 0; i < clean.length; i++) {
    const cur = clean[i];
    const next = clean[i + 1];
    ornamented.push({ ...cur, id: createNoteId('var') });

    if (next && next.step - cur.step >= 4 && rand() < 0.55) {
      const midStep = cur.step + Math.floor((next.step - cur.step) / 2);
      const midPitch = snapPitchToScale(
        Math.round((cur.pitch + next.pitch) / 2),
        options.rootPc,
        options.scaleId,
        minP,
        maxP
      );
      ornamented.push({
        id: createNoteId('var'),
        track: 'melody',
        channel: 0,
        pitch: midPitch,
        velocity: 88,
        step: midStep,
        durationSteps: Math.max(1, next.step - midStep),
      });
    }
  }
  return enforceMonophonic(ornamented, options.totalSteps, 'highest');
}

export function transposeTrackNotes(
  notes: NoteEvent[],
  role: TrackRole | 'all',
  semitones: number
): NoteEvent[] {
  return notes.map((n) => {
    if (role !== 'all' && n.track !== role) return n;
    const [minP, maxP] = TRACK_PITCH_RANGES[n.track];
    let p = n.pitch + semitones;
    while (p < minP) p += 12;
    while (p > maxP) p -= 12;
    return { ...n, pitch: p };
  });
}

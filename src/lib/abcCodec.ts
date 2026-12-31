import { enforceMonophonic } from './monoEngine';
import { createNoteId, NOTE_NAMES, SCALES, TRACK_PITCH_RANGES } from './musicTheory';
import type { NoteEvent, ScaleId, TrackRole } from './types';

export interface ParsedAbcResult {
  title?: string;
  bpm?: number;
  rootPc?: number;
  scaleId?: ScaleId;
  notes: NoteEvent[];
  cleanedAbc: string;
}

// Key signature accidental tables (sharps > 0, flats < 0)
const SHARP_ORDER = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
const FLAT_ORDER = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];

// Fifths count for each major root pitch class (0=C..11=B)
const MAJOR_FIFTHS: Record<number, number> = {
  0: 0,   // C
  7: 1,   // G
  2: 2,   // D
  9: 3,   // A
  4: 4,   // E
  11: 5,  // B
  6: 6,   // F#
  5: -1,  // F
  10: -2, // Bb
  3: -3,  // Eb
  8: -4,  // Ab
  1: -5,  // Db
};

const LETTER_SEMITONE: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

function parseKeyHeader(rawKey: string): {
  rootPc: number;
  scaleId: ScaleId;
  keyAccidentals: Record<string, number>;
} {
  const cleaned = rawKey.trim();
  const m = cleaned.match(/^([A-Ga-g])([#b]?)\s*([a-zA-Z]*)/);
  if (!m) {
    return { rootPc: 0, scaleId: 'major', keyAccidentals: {} };
  }

  const letter = m[1].toUpperCase();
  const acc = m[2];
  const modeStr = (m[3] || '').toLowerCase();

  let rootPc = LETTER_SEMITONE[letter] ?? 0;
  if (acc === '#') rootPc = (rootPc + 1) % 12;
  else if (acc === 'b') rootPc = (rootPc + 11) % 12;

  let scaleId: ScaleId = 'major';
  let relativeMajorOffset = 0; // semitones from rootPc to relative major

  if (modeStr.startsWith('phr')) {
    scaleId = 'phrygian';
    relativeMajorOffset = 8; // E phrygian -> C major (+8)
  } else if (modeStr.startsWith('dor')) {
    scaleId = 'dorian';
    relativeMajorOffset = 10; // D dorian -> C major (+10)
  } else if (modeStr.startsWith('lyd')) {
    scaleId = 'lydian';
    relativeMajorOffset = 7; // F lydian -> C major (+7)
  } else if (modeStr.startsWith('m') && !modeStr.startsWith('maj')) {
    scaleId = 'minor';
    relativeMajorOffset = 3; // A minor -> C major (+3)
  }

  const relMajorPc = (rootPc + relativeMajorOffset) % 12;
  const fifths = MAJOR_FIFTHS[relMajorPc] ?? 0;
  const keyAccidentals: Record<string, number> = {};

  if (fifths > 0) {
    for (let i = 0; i < fifths; i++) keyAccidentals[SHARP_ORDER[i]] = 1;
  } else if (fifths < 0) {
    for (let i = 0; i < -fifths; i++) keyAccidentals[FLAT_ORDER[i]] = -1;
  }

  return { rootPc, scaleId, keyAccidentals };
}

function parseFractionToSteps(fracStr: string, defaultSteps: number): number {
  const s = fracStr.trim();
  if (!s) return defaultSteps;
  if (s.includes('/')) {
    const [numRaw, denRaw] = s.split('/');
    const num = numRaw === '' ? 1 : parseInt(numRaw, 10);
    // In ABC, "A/" means 1/2, "A//" means 1/4
    const slashes = (s.match(/\//g) || []).length;
    const den = denRaw === '' ? Math.pow(2, slashes) : parseInt(denRaw, 10);
    if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 0) return defaultSteps;
    return Math.max(0.5, (defaultSteps * num) / den);
  }
  const mult = parseInt(s, 10);
  return Number.isFinite(mult) && mult > 0 ? defaultSteps * mult : defaultSteps;
}

function parseUnitLengthToSteps(rawL: string): number {
  const m = rawL.trim().match(/^(\d+)\s*\/\s*(\d+)$/);
  if (!m) return 2; // default L:1/8 = 2 sixteenth-note steps
  const num = parseInt(m[1], 10);
  const den = parseInt(m[2], 10);
  if (!num || !den) return 2;
  // 1/16 = 1 step, 1/8 = 2 steps, 1/4 = 4 steps
  return Math.max(0.5, (16 * num) / den);
}

/**
 * Extracts the ABC score block cleanly from raw LLM output (even if wrapped in prose/markdown).
 */
export function extractAbcBlock(raw: string): string {
  // Prefer fenced ```abc ... ``` or ``` ... ``` block if present
  const fence = raw.match(/```(?:abc)?\s*\n([\s\S]*?)```/i);
  const candidate = fence ? fence[1] : raw;

  const lines = candidate.split(/\r?\n/);
  const kept: string[] = [];
  let started = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      if (started && kept.length > 4) break;
      continue;
    }
    // Strip inline comments
    const noComment = line.replace(/%.*$/, '').trim();
    if (!noComment) continue;

    // ABC header line: X:, T:, M:, L:, Q:, K:, V:
    if (/^[XTMLQKVCPZ]:/i.test(noComment)) {
      started = true;
      kept.push(noComment);
      continue;
    }
    // Music body line (contains barlines or note tokens, not prose sentences)
    if (
      started &&
      (/[|:\[\]]/.test(noComment) || /^[\^_=A-Ga-gzZ0-9/,.'\s"()~>-]+$/.test(noComment))
    ) {
      // Stop if line looks like English/French explanation text
      if (/\b(this|here|note|melody|cette|voici|basse|variation)\b/i.test(noComment) && !noComment.includes('|')) {
        break;
      }
      kept.push(noComment);
    } else if (!started && noComment.includes('|') && /[A-Ga-g]/.test(noComment)) {
      started = true;
      kept.push(noComment);
    }
  }

  return kept.join('\n').trim();
}

/**
 * Expands simple `|: ... :|` repeat sections once for playback length.
 */
function expandSimpleRepeats(body: string): string {
  return body.replace(/\|:([^|:]+):\|/g, (_m, inner) => `| ${inner} | ${inner} |`);
}

/**
 * Parses ABC notation into clean, strictly monophonic NoteEvent[] on a 16th-note tracker grid.
 */
export function parseAbcToNotes(
  rawText: string,
  options: {
    trackRole: TrackRole;
    totalSteps: number;
    fallbackRootPc?: number;
    fallbackScaleId?: ScaleId;
  }
): ParsedAbcResult {
  const cleanedAbc = extractAbcBlock(rawText);
  if (!cleanedAbc) {
    return { notes: [], cleanedAbc: '' };
  }

  let title: string | undefined;
  let bpm: number | undefined;
  let defaultSteps = 2; // L:1/8 -> 2 sixteenth steps
  let keyInfo = parseKeyHeader(
    options.fallbackRootPc !== undefined
      ? `${NOTE_NAMES[options.fallbackRootPc]}${options.fallbackScaleId === 'minor' ? 'm' : ''}`
      : 'C'
  );
  let sawKeyHeader = false;

  const bodyLines: string[] = [];
  for (const line of cleanedAbc.split('\n')) {
    const headerMatch = line.match(/^([A-Za-z]):\s*(.*)$/);
    if (headerMatch) {
      const tag = headerMatch[1].toUpperCase();
      const val = headerMatch[2].trim();
      if (tag === 'T' && !title) {
        title = val.slice(0, 32);
      } else if (tag === 'L') {
        defaultSteps = parseUnitLengthToSteps(val);
      } else if (tag === 'Q') {
        const qMatch = val.match(/=\s*(\d{2,3})/) || val.match(/^(\d{2,3})$/);
        if (qMatch) {
          const parsedBpm = parseInt(qMatch[1], 10);
          if (parsedBpm >= 50 && parsedBpm <= 230) bpm = parsedBpm;
        }
      } else if (tag === 'K') {
        keyInfo = parseKeyHeader(val);
        sawKeyHeader = true;
      }
      // Ignore X:, M:, V:, C:, etc.
      continue;
    }
    bodyLines.push(line);
  }

  // Clean body: remove inline chord symbols ("Am"), grace notes ({g}), decorations (!f!), inline fields [K:...]
  let body = bodyLines.join(' ');
  body = body.replace(/"[^"]*"/g, ' ');
  body = body.replace(/\{[^}]*\}/g, ' ');
  body = body.replace(/![^!]*!/g, ' ');
  body = body.replace(/\+[^+]+\+/g, ' ');
  body = body.replace(/\[[A-Za-z]:[^\]]*\]/g, ' ');
  body = expandSimpleRepeats(body);

  const [minPitch, maxPitch] = TRACK_PITCH_RANGES[options.trackRole];
  const channel = options.trackRole === 'melody' ? 0 : options.trackRole === 'bass' ? 1 : 2;
  const pickMode = options.trackRole === 'bass' ? 'lowest' : 'highest';

  const rawNotes: NoteEvent[] = [];
  let barAccidentals: Record<string, number> = {};
  let cursorSteps = 0;
  let pendingTie = false;
  let brokenNextScale = 1; // handles > and < broken rhythms

  let i = 0;
  const len = body.length;

  const parseSinglePitch = (idx: number): { midi: number; nextIdx: number } | null => {
    let p = idx;
    let explicitAcc: number | null = null;
    if (body[p] === '^') {
      explicitAcc = 1;
      p++;
      if (body[p] === '^') {
        explicitAcc = 2;
        p++;
      }
    } else if (body[p] === '_') {
      explicitAcc = -1;
      p++;
      if (body[p] === '_') {
        explicitAcc = -2;
        p++;
      }
    } else if (body[p] === '=') {
      explicitAcc = 0;
      p++;
    }

    const ch = body[p];
    if (!ch || !/[A-Ga-g]/.test(ch)) return null;
    p++;

    const upper = ch.toUpperCase();
    const isLower = ch === ch.toLowerCase();
    let octave = isLower ? 5 : 4;

    while (p < len && (body[p] === "'" || body[p] === ',')) {
      if (body[p] === "'") octave += 1;
      else octave -= 1;
      p++;
    }

    const accKey = `${upper}${octave}`;
    if (explicitAcc !== null) {
      barAccidentals[accKey] = explicitAcc;
    }

    const accShift =
      barAccidentals[accKey] !== undefined
        ? barAccidentals[accKey]
        : (keyInfo.keyAccidentals[upper] ?? 0);

    const midi = (octave + 1) * 12 + (LETTER_SEMITONE[upper] ?? 0) + accShift;
    return { midi, nextIdx: p };
  };

  const parseDurationSuffix = (idx: number): { steps: number; nextIdx: number } => {
    let p = idx;
    const start = p;
    while (p < len && /[0-9/]/.test(body[p])) p++;
    const rawDur = body.slice(start, p);
    return { steps: parseFractionToSteps(rawDur, defaultSteps), nextIdx: p };
  };

  while (i < len && cursorSteps < options.totalSteps) {
    const ch = body[i];

    // Skip whitespace, slurs, tuplet markers, repeats
    if (/[\s()~.:]/.test(ch)) {
      i++;
      continue;
    }

    // Barline resets bar-local accidentals
    if (ch === '|') {
      barAccidentals = {};
      i++;
      // Skip alternate ending digits like |1 or |2
      while (i < len && /[|:\]12]/.test(body[i])) i++;
      continue;
    }

    // Tie extends previous note
    if (ch === '-') {
      pendingTie = true;
      i++;
      continue;
    }

    // Broken rhythm (> dots previous note, halves next; < halves previous, dots next)
    if (ch === '>' || ch === '<') {
      const prev = rawNotes[rawNotes.length - 1];
      if (prev) {
        if (ch === '>') {
          const added = Math.max(0.5, prev.durationSteps * 0.5);
          prev.durationSteps = Math.max(1, Math.round(prev.durationSteps + added));
          cursorSteps += added;
          brokenNextScale = 0.5;
        } else {
          const removed = prev.durationSteps * 0.5;
          prev.durationSteps = Math.max(1, Math.round(prev.durationSteps - removed));
          cursorSteps = Math.max(0, cursorSteps - removed);
          brokenNextScale = 1.5;
        }
      }
      i++;
      continue;
    }

    // Rest (z or x)
    if (ch === 'z' || ch === 'Z' || ch === 'x') {
      i++;
      const { steps, nextIdx } = parseDurationSuffix(i);
      i = nextIdx;
      cursorSteps += steps * brokenNextScale;
      brokenNextScale = 1;
      pendingTie = false;
      continue;
    }

    // Chord [CEG]2 -> pick highest (melody/voice) or lowest (bass) for strict monophony
    if (ch === '[') {
      i++;
      const chordPitches: number[] = [];
      let chordDur = defaultSteps;
      while (i < len && body[i] !== ']') {
        const parsed = parseSinglePitch(i);
        if (parsed) {
          chordPitches.push(parsed.midi);
          i = parsed.nextIdx;
          const d = parseDurationSuffix(i);
          if (d.nextIdx > i) chordDur = d.steps;
          i = d.nextIdx;
        } else {
          i++;
        }
      }
      if (i < len && body[i] === ']') i++;
      const afterDur = parseDurationSuffix(i);
      if (afterDur.nextIdx > i) chordDur = afterDur.steps;
      i = afterDur.nextIdx;

      const dur = Math.max(1, Math.round(chordDur * brokenNextScale));
      brokenNextScale = 1;

      if (chordPitches.length > 0) {
        let chosen =
          pickMode === 'lowest' ? Math.min(...chordPitches) : Math.max(...chordPitches);
        while (chosen < minPitch) chosen += 12;
        while (chosen > maxPitch) chosen -= 12;

        const stepInt = Math.round(cursorSteps);
        if (pendingTie && rawNotes.length > 0 && rawNotes[rawNotes.length - 1].pitch === chosen) {
          rawNotes[rawNotes.length - 1].durationSteps += dur;
        } else if (stepInt < options.totalSteps) {
          rawNotes.push({
            id: createNoteId(options.trackRole.slice(0, 3)),
            track: options.trackRole,
            channel,
            pitch: chosen,
            velocity: stepInt % 4 === 0 ? 110 : 96,
            step: stepInt,
            durationSteps: Math.min(options.totalSteps - stepInt, dur),
          });
        }
        pendingTie = false;
      }
      cursorSteps += dur;
      continue;
    }

    // Single note
    if (/[\^_=A-Ga-g]/.test(ch)) {
      const parsed = parseSinglePitch(i);
      if (!parsed) {
        i++;
        continue;
      }
      i = parsed.nextIdx;
      const { steps, nextIdx } = parseDurationSuffix(i);
      i = nextIdx;

      const dur = Math.max(1, Math.round(steps * brokenNextScale));
      brokenNextScale = 1;

      let midi = parsed.midi;
      while (midi < minPitch) midi += 12;
      while (midi > maxPitch) midi -= 12;

      const stepInt = Math.round(cursorSteps);
      if (pendingTie && rawNotes.length > 0 && rawNotes[rawNotes.length - 1].pitch === midi) {
        rawNotes[rawNotes.length - 1].durationSteps += dur;
      } else if (stepInt < options.totalSteps) {
        rawNotes.push({
          id: createNoteId(options.trackRole.slice(0, 3)),
          track: options.trackRole,
          channel,
          pitch: midi,
          velocity: stepInt % 4 === 0 ? 110 : 96,
          step: stepInt,
          durationSteps: Math.min(options.totalSteps - stepInt, dur),
        });
      }
      pendingTie = false;
      cursorSteps += dur;
      continue;
    }

    i++;
  }

  const monoNotes = enforceMonophonic(rawNotes, options.totalSteps, pickMode);

  return {
    title,
    bpm,
    rootPc: sawKeyHeader ? keyInfo.rootPc : undefined,
    scaleId: sawKeyHeader ? keyInfo.scaleId : undefined,
    notes: monoNotes,
    cleanedAbc,
  };
}

// ---------- Serializer: NoteEvent[] -> Clean ABC Notation ----------

function midiToAbcPitch(
  midi: number,
  keyAccidentals: Record<string, number>,
  barState: Record<string, number>
): string {
  const pc = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  const names: [string, number][] = [
    ['C', 0], ['C', 1], ['D', 0], ['D', 1], ['E', 0], ['F', 0],
    ['F', 1], ['G', 0], ['G', 1], ['A', 0], ['A', 1], ['B', 0],
  ];
  const [letter, desiredAcc] = names[pc];
  const key = `${letter}${octave}`;
  const activeAcc = barState[key] !== undefined ? barState[key] : (keyAccidentals[letter] ?? 0);
  let prefix = '';
  if (desiredAcc !== activeAcc) {
    prefix = desiredAcc === 1 ? '^' : desiredAcc === -1 ? '_' : '=';
    barState[key] = desiredAcc;
  }

  if (octave >= 5) {
    const lower = letter.toLowerCase();
    const quotes = "'".repeat(octave - 5);
    return `${prefix}${lower}${quotes}`;
  }
  const commas = ','.repeat(Math.max(0, 4 - octave));
  return `${prefix}${letter}${commas}`;
}

function stepsToAbcDur(steps: number): string {
  // Using L:1/16 (1 step = 1 unit) makes exact serialization lossless and super compact!
  if (steps <= 1) return '';
  return String(steps);
}

/**
 * Serializes a single monophonic track to clean, bar-aligned ABC notation (`L:1/16`).
 */
export function notesToAbc(options: {
  notes: NoteEvent[];
  title: string;
  bpm: number;
  rootPc: number;
  scaleId: ScaleId;
  totalSteps: number;
}): string {
  const mono = enforceMonophonic(options.notes, options.totalSteps, 'highest');
  const keySuffix = SCALES[options.scaleId].isMinor ? 'm' : '';
  const keyStr = `${NOTE_NAMES[options.rootPc]}${keySuffix}`;
  const { keyAccidentals } = parseKeyHeader(keyStr);

  const bars: string[] = [];
  const numBars = Math.ceil(options.totalSteps / 16);

  for (let bar = 0; bar < numBars; bar++) {
    const barStart = bar * 16;
    const barEnd = Math.min(options.totalSteps, barStart + 16);
    const barNotes = mono.filter((n) => n.step >= barStart && n.step < barEnd);

    const tokens: string[] = [];
    const barState: Record<string, number> = {};
    let cursor = barStart;

    for (const n of barNotes) {
      if (n.step > cursor) {
        const gap = n.step - cursor;
        tokens.push(`z${stepsToAbcDur(gap)}`);
        cursor = n.step;
      }
      const dur = Math.min(barEnd - n.step, n.durationSteps);
      tokens.push(`${midiToAbcPitch(n.pitch, keyAccidentals, barState)}${stepsToAbcDur(dur)}`);
      cursor = n.step + dur;
    }

    if (cursor < barEnd) {
      tokens.push(`z${stepsToAbcDur(barEnd - cursor)}`);
    }

    bars.push(tokens.join(' '));
  }

  // Group 2 bars per line for readability
  const bodyLines: string[] = [];
  for (let i = 0; i < bars.length; i += 2) {
    const slice = bars.slice(i, i + 2);
    bodyLines.push(`| ${slice.join(' | ')} |`);
  }

  return [
    'X:1',
    `T:${options.title || 'KHAOS Pattern'}`,
    'M:4/4',
    'L:1/16',
    `Q:1/4=${options.bpm}`,
    `K:${keyStr}`,
    ...bodyLines,
  ].join('\n');
}

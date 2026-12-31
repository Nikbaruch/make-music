import { findFamousMelody, type FamousMelody } from './famousMelodies';
import { NOTE_NAMES, SCALES } from './musicTheory';
import type { GenerationMode, ScaleId, TrackRole } from './types';

export interface ParsedPrompt {
  famousSong: FamousMelody | null;
  bpm?: number;
  rootPc?: number;
  scaleId?: ScaleId;
  style?: 'acid' | 'calm' | 'fast' | 'normal';
  mode?: GenerationMode;
  programs?: Partial<Record<TrackRole, number>>;
  tags: string[];
}

const ROOT_PATTERNS: [RegExp, number][] = [
  [/\b(?:do|c)\s*(?:#|di[eè]se|sharp)(?!\w)/i, 1],
  [/\b(?:r[eé]|d)\s*(?:b|b[eé]mol|flat)\b/i, 1],
  [/\b(?:r[eé]|d)\s*(?:#|di[eè]se|sharp)(?!\w)/i, 3],
  [/\b(?:mi|e)\s*(?:b|b[eé]mol|flat)\b/i, 3],
  [/\b(?:fa|f)\s*(?:#|di[eè]se|sharp)(?!\w)/i, 6],
  [/\b(?:sol|g)\s*(?:b|b[eé]mol|flat)\b/i, 6],
  [/\b(?:sol|g)\s*(?:#|di[eè]se|sharp)(?!\w)/i, 8],
  [/\b(?:la|a)\s*(?:b|b[eé]mol|flat)\b/i, 8],
  [/\b(?:la|a)\s*(?:#|di[eè]se|sharp)(?!\w)/i, 10],
  [/\b(?:si|b)\s*(?:b|b[eé]mol|flat)\b/i, 10],
  [/\bdo\b/i, 0],
  [/\br[eé]\b/i, 2],
  [/\bmi\b/i, 4],
  [/\bfa\b/i, 5],
  [/\bsol\b/i, 7],
  [/\bsi\b/i, 11],
  [/(?:\b(?:in|en|key)\s+)([A-G])(#|b)?(?![a-z])/i, -1],
  [/\b([A-G])(#|b)(?!\w)/, -1],
  [/\b([A-G])\s*(?:min|maj|minor|major|mineur|majeur|phryg|dorian|lydian|pent)/i, -1],
];

const LETTER_TO_PC: Record<string, number> = {
  C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11,
};

function detectRoot(text: string): number | undefined {
  if (/\b(?:en|in|key)\s+la\b/i.test(text)) return 9;
  for (const [re, pc] of ROOT_PATTERNS) {
    const m = text.match(re);
    if (!m) continue;
    if (pc >= 0) return pc;
    const letter = m[1]?.toUpperCase();
    const acc = m[2]?.toLowerCase();
    if (letter && letter in LETTER_TO_PC) {
      let val = LETTER_TO_PC[letter];
      if (acc === '#') val = (val + 1) % 12;
      else if (acc === 'b') val = (val + 11) % 12;
      return val;
    }
  }
  return undefined;
}

export function parseMusicPrompt(raw: string): ParsedPrompt {
  const text = raw.trim();
  const lower = text.toLowerCase();
  const famousSong = findFamousMelody(text);
  const result: ParsedPrompt = { famousSong, tags: [] };
  if (!text) return result;

  // Explicit BPM
  const bpmMatch = lower.match(/\b(\d{2,3})\s*bpm\b/) || lower.match(/\bbpm\s*[:=]?\s*(\d{2,3})\b/);
  if (bpmMatch) {
    result.bpm = Math.max(55, Math.min(220, parseInt(bpmMatch[1], 10)));
  } else if (!famousSong) {
    if (/\b(dnb|jungle|rapide|fast|chiptune|8bit)\b/.test(lower)) result.bpm = 152;
    else if (/\b(acid|techno|rave|trance)\b/.test(lower)) result.bpm = 136;
    else if (/\b(electro|house|synthwave|funk)\b/.test(lower)) result.bpm = 122;
    else if (/\b(lent|slow|calme|calm|sad|triste|ambient|dream)\b/.test(lower)) result.bpm = 92;
  }

  // Root
  const root = detectRoot(text);
  if (root !== undefined) result.rootPc = root;

  // Scale
  if (/\b(phryg|acid\b|techno\b|indus)/.test(lower)) result.scaleId = 'phrygian';
  else if (/\b(harmoni|goth|baroque)/.test(lower)) result.scaleId = 'harmonicMinor';
  else if (/\b(dori|funk\b|electro|house\b)/.test(lower)) result.scaleId = 'dorian';
  else if (/\b(lydi|dream|space|ambient)/.test(lower)) result.scaleId = 'lydian';
  else if (/\b(pentatoni|chiptune|8bit|arcade)/.test(lower)) {
    result.scaleId = /\b(maj|bright|joyeu)/.test(lower) ? 'pentMajor' : 'pentMinor';
  } else if (/\b(majeur|major|joyeu|happy|bright)/.test(lower)) result.scaleId = 'major';
  else if (/\b(mineur|minor|dark|sombre|sad\b|triste)/.test(lower)) result.scaleId = 'minor';

  // Style
  if (/\b(acid|303|techno|indus|brutal)\b/.test(lower)) result.style = 'acid';
  else if (/\b(calme|calm|lent|slow|doux|douce|sad|triste|ambient|dream)\b/.test(lower)) result.style = 'calm';
  else if (/\b(rapide|fast|chiptune|8bit|arcade|dnb|trance)\b/.test(lower)) result.style = 'fast';
  else result.style = 'normal';

  // Instruments
  const programs: Partial<Record<TrackRole, number>> = {};
  if (/\bpiano\b/.test(lower)) programs.melody = 0;
  else if (/\b(8bit|8-bit|chiptune|square|arcade|gameboy)/.test(lower)) programs.melody = 80;
  else if (/\b(saw|synth|acid|techno|trance)/.test(lower)) programs.melody = 81;
  else if (/\b(fm|daft|electro)/.test(lower)) programs.melody = 82;
  else if (/\b(guitare?|guitar|rock)/.test(lower)) programs.melody = 29;
  else if (/\b(harp|pluck|canon)/.test(lower)) programs.melody = 46;
  else if (/\bfl[uû]te?\b/.test(lower)) programs.melody = 73;

  if (/\b(303|acid)\b/.test(lower)) programs.bass = 38;
  else if (/\b(sub|reese|lourd)/.test(lower)) programs.bass = 39;
  else if (/\b(e-bass|finger|rock)/.test(lower)) programs.bass = 33;

  if (/\b(choir|choeur|ch[oœ]ur)/.test(lower)) programs.voice = 52;
  else if (/\b(pad|warm|dream)/.test(lower)) programs.voice = 89;
  else if (/\b(strings?|violon)/.test(lower)) programs.voice = 48;
  else if (/\b(brass|imperial)/.test(lower)) programs.voice = 62;

  if (Object.keys(programs).length > 0) result.programs = programs;

  // Action mode
  const mentionsBass = /\b(basse?|bassline|303|sub)\b/.test(lower);
  const mentionsVoice = /\b(voix|voice|vox|choeur|choir|harmoni|contre-?chant)\b/.test(lower);
  const mentionsVar = /\b(variat|mutat|varie|remix)/.test(lower);

  if (mentionsVar) result.mode = 'variation';
  else if (!famousSong && mentionsBass && !mentionsVoice) result.mode = 'match_bass';
  else if (!famousSong && mentionsVoice && !mentionsBass) result.mode = 'match_voice';
  else result.mode = 'melody';

  // Compact UI tags
  if (famousSong) result.tags.push(`★ ${famousSong.shortLabel}`);
  if (result.rootPc !== undefined) result.tags.push(NOTE_NAMES[result.rootPc]);
  if (result.scaleId) result.tags.push(SCALES[result.scaleId].shortLabel);
  if (result.bpm) result.tags.push(`${result.bpm}`);

  return result;
}

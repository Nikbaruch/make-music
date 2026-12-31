import { createNoteId } from './musicTheory';
import type { NoteEvent, ScaleId } from './types';

// Each tuple: [step (16th note), semitoneOffsetFromBaseRoot, durationSteps, velocity?]
export type MonoTuple = [number, number, number, number?];

export interface FamousMelody {
  id: string;
  shortLabel: string;
  title: string;
  aliases: string[];
  bpm: number;
  rootPc: number; // 0=C .. 11=B
  baseOctave: number; // MIDI base = (baseOctave + 1) * 12 + rootPc
  scaleId: ScaleId;
  program: number; // GM instrument
  notes: MonoTuple[];
}

export const FAMOUS_MELODIES: FamousMelody[] = [
  {
    id: 'tetris',
    shortLabel: 'TETRIS',
    title: 'Tetris (Korobeiniki)',
    aliases: ['tetris', 'korobeiniki', 'russie', 'gameboy', 'game boy'],
    bpm: 138,
    rootPc: 4, // E minor
    baseOctave: 4, // E4 = 64
    scaleId: 'minor',
    program: 80, // 8bit square
    notes: [
      [0, 12, 4, 112], [4, 7, 2, 96], [6, 8, 2, 98], [8, 10, 4, 110], [12, 8, 2, 96], [14, 7, 2, 94],
      [16, 5, 4, 110], [20, 5, 2, 96], [22, 8, 2, 100], [24, 12, 4, 114], [28, 10, 2, 98], [30, 8, 2, 96],
      [32, 7, 6, 110], [38, 8, 2, 96], [40, 10, 4, 112], [44, 12, 4, 114],
      [48, 8, 4, 108], [52, 5, 4, 104], [56, 5, 6, 102],
    ],
  },
  {
    id: 'stranger',
    shortLabel: 'STRANGER',
    title: 'Stranger Things Arp',
    aliases: ['stranger things', 'stranger', 'synthwave', 'hawkins', '80s arp'],
    bpm: 84,
    rootPc: 0, // C major / Am7
    baseOctave: 4, // C4 = 60
    scaleId: 'major',
    program: 81, // Saw synth
    notes: [
      // Classic hypnotic 8-step pulsing Cmaj7 arpeggio across 4 bars
      [0, 0, 2, 108], [2, 4, 2, 96], [4, 7, 2, 102], [6, 11, 2, 98],
      [8, 12, 2, 112], [10, 11, 2, 98], [12, 7, 2, 102], [14, 4, 2, 94],
      [16, 0, 2, 108], [18, 4, 2, 96], [20, 7, 2, 102], [22, 11, 2, 98],
      [24, 12, 2, 112], [26, 11, 2, 98], [28, 7, 2, 102], [30, 4, 2, 94],
      [32, 0, 2, 110], [34, 4, 2, 98], [36, 7, 2, 104], [38, 11, 2, 100],
      [40, 12, 2, 116], [42, 11, 2, 100], [44, 7, 2, 104], [46, 4, 2, 96],
      [48, 0, 2, 108], [50, 4, 2, 96], [52, 7, 2, 102], [54, 11, 2, 98],
      [56, 12, 2, 114], [58, 11, 2, 98], [60, 7, 2, 102], [62, 4, 2, 94],
    ],
  },
  {
    id: 'elise',
    shortLabel: 'ELISE',
    title: 'Beethoven — Für Elise',
    aliases: ['elise', 'fur elise', 'für elise', 'lettre a elise', 'lettre à élise', 'beethoven'],
    bpm: 118,
    rootPc: 9, // A minor
    baseOctave: 4, // A4 = 69
    scaleId: 'harmonicMinor',
    program: 0, // Piano
    notes: [
      [0, 7, 2, 102], [2, 6, 2, 94], [4, 7, 2, 102], [6, 6, 2, 94],
      [8, 7, 2, 104], [10, 2, 2, 98], [12, 5, 2, 100], [14, 3, 2, 96],
      [16, 0, 6, 110], [22, -9, 2, 86], [24, -5, 2, 92], [26, 0, 2, 98],
      [28, 2, 6, 106], [34, -5, 2, 88], [36, -1, 2, 94], [38, 2, 2, 100],
      [40, 3, 6, 108], [46, -5, 2, 90], [48, 7, 2, 102], [50, 6, 2, 94],
      [52, 7, 2, 102], [54, 6, 2, 94], [56, 7, 2, 104], [58, 2, 2, 98],
      [60, 5, 2, 100], [62, 3, 2, 96],
    ],
  },
  {
    id: 'bach_toccata',
    shortLabel: 'BACH',
    title: 'Bach — Toccata D Minor',
    aliases: ['bach', 'toccata', 'fugue', 'orgue', 'organ', 'baroque', 'dracula', 'vampire'],
    bpm: 112,
    rootPc: 2, // D minor
    baseOctave: 4, // D4 = 62
    scaleId: 'harmonicMinor',
    program: 81,
    notes: [
      [0, 7, 1, 112], [1, 5, 1, 102], [2, 7, 6, 116],
      [8, 5, 2, 102], [10, 3, 2, 100], [12, 2, 2, 98], [14, 0, 2, 96],
      [16, -1, 2, 104], [18, 0, 6, 114],
      [28, -5, 1, 104], [29, -7, 1, 96], [30, -5, 6, 110],
      [36, -7, 2, 98], [38, -9, 2, 96], [40, -10, 2, 94], [42, -12, 2, 96],
      [44, -13, 2, 102], [46, -12, 6, 112],
      [52, -12, 2, 98], [54, -9, 2, 102], [56, -5, 2, 106], [58, -1, 2, 108],
      [60, 0, 4, 116],
    ],
  },
  {
    id: 'axel_f',
    shortLabel: 'AXEL F',
    title: 'Axel F (Beverly Hills Cop)',
    aliases: ['axel f', 'axel', 'beverly hills', 'flic de beverly', 'crazy frog'],
    bpm: 118,
    rootPc: 5, // F minor
    baseOctave: 4, // F4 = 65
    scaleId: 'minor',
    program: 81,
    notes: [
      [0, 0, 4, 114], [4, 3, 3, 106], [7, 0, 2, 102], [9, 0, 1, 96], [10, 5, 2, 108], [12, 0, 2, 102], [14, -2, 2, 98],
      [16, 0, 4, 114], [20, 7, 3, 110], [23, 0, 2, 102], [25, 0, 1, 96], [26, 8, 2, 112], [28, 7, 2, 106], [30, 3, 2, 100],
      [32, 0, 2, 108], [34, 7, 2, 110], [36, 12, 2, 116], [38, 0, 1, 98], [39, -2, 2, 102], [41, -2, 1, 94],
      [42, -5, 2, 100], [44, 2, 2, 106], [46, 0, 8, 114],
    ],
  },
  {
    id: 'imperial',
    shortLabel: 'IMPERIAL',
    title: 'Imperial March',
    aliases: ['imperial', 'star wars', 'vador', 'vader', 'empire', 'dark vader'],
    bpm: 104,
    rootPc: 7, // G minor
    baseOctave: 4, // G4 = 67
    scaleId: 'minor',
    program: 62, // Brass
    notes: [
      [0, 0, 4, 116], [4, 0, 4, 116], [8, 0, 4, 116], [12, -4, 3, 108], [15, 3, 1, 104],
      [16, 0, 4, 116], [20, -4, 3, 108], [23, 3, 1, 104], [24, 0, 8, 118],
      [32, 7, 4, 118], [36, 7, 4, 118], [40, 7, 4, 118], [44, 8, 3, 112], [47, 3, 1, 106],
      [48, -1, 4, 114], [52, -4, 3, 108], [55, 3, 1, 104], [56, 0, 8, 118],
    ],
  },
  {
    id: 'bella_ciao',
    shortLabel: 'BELLA CIAO',
    title: 'Bella Ciao',
    aliases: ['bella ciao', 'casa de papel', 'bella'],
    bpm: 128,
    rootPc: 4, // E minor
    baseOctave: 4, // E4 = 64
    scaleId: 'minor',
    program: 81,
    notes: [
      [0, 0, 2, 102], [2, 5, 2, 106], [4, 7, 2, 108], [6, 8, 2, 110], [8, 5, 6, 112],
      [16, 0, 2, 102], [18, 5, 2, 106], [20, 7, 2, 108], [22, 8, 2, 110], [24, 5, 6, 112],
      [32, 0, 2, 104], [34, 5, 2, 108], [36, 7, 2, 110], [38, 8, 4, 114],
      [42, 7, 2, 108], [44, 5, 2, 106], [46, 8, 4, 114], [50, 7, 2, 108], [52, 5, 2, 106],
      [54, 12, 3, 116], [57, 12, 3, 116], [60, 12, 4, 118],
    ],
  },
  {
    id: 'sandstorm',
    shortLabel: 'SANDSTORM',
    title: 'Darude — Sandstorm',
    aliases: ['sandstorm', 'darude', 'trance', 'rave'],
    bpm: 136,
    rootPc: 11, // B minor
    baseOctave: 4, // B4 = 71
    scaleId: 'minor',
    program: 81,
    notes: [
      [0, 0, 1, 114], [1, 0, 1, 104], [2, 0, 1, 106], [3, 0, 1, 104], [4, 0, 2, 116],
      [8, 0, 1, 114], [9, 0, 1, 104], [10, 0, 1, 106], [11, 0, 1, 104], [12, 0, 1, 108], [13, 0, 1, 104], [14, 0, 2, 116],
      [16, 5, 1, 116], [17, 5, 1, 106], [18, 5, 1, 108], [19, 5, 1, 106], [20, 5, 1, 110], [21, 5, 1, 106], [22, 5, 2, 116],
      [24, 3, 1, 114], [25, 3, 1, 104], [26, 3, 1, 106], [27, 3, 1, 104], [28, 3, 1, 108], [29, 3, 1, 104], [30, 3, 2, 114],
      [32, -2, 2, 112], [34, 0, 1, 114], [35, 0, 1, 104], [36, 0, 1, 106], [37, 0, 1, 104], [38, 0, 2, 116],
      [40, 0, 1, 114], [41, 0, 1, 104], [42, 0, 1, 106], [43, 0, 1, 104], [44, 0, 1, 108], [45, 0, 1, 104], [46, 0, 2, 116],
      [48, 5, 1, 116], [49, 5, 1, 106], [50, 5, 1, 108], [51, 5, 1, 106], [52, 5, 2, 116],
      [56, 3, 1, 114], [57, 3, 1, 106], [58, 3, 2, 114], [60, -2, 4, 112],
    ],
  },
  {
    id: 'aerodynamic',
    shortLabel: 'DAFT ARP',
    title: 'Daft Punk — Aerodynamic Arp',
    aliases: ['daft punk', 'daft', 'aerodynamic', 'french touch', 'electro arp'],
    bpm: 123,
    rootPc: 11, // B minor
    baseOctave: 4, // B4 = 71
    scaleId: 'minor',
    program: 82, // FM Lead
    notes: [
      // Bar 1: Bm (D5 F#4 B4 F#4)
      [0, 3, 1, 114], [1, -5, 1, 98], [2, 0, 1, 106], [3, -5, 1, 96],
      [4, 3, 1, 114], [5, -5, 1, 98], [6, 0, 1, 106], [7, -5, 1, 96],
      [8, 3, 1, 114], [9, -5, 1, 98], [10, 0, 1, 106], [11, -5, 1, 96],
      [12, 3, 1, 114], [13, -5, 1, 98], [14, 0, 1, 106], [15, -5, 1, 96],
      // Bar 2: G#dim / E7 (D5 G#4 B4 G#4)
      [16, 3, 1, 114], [17, -3, 1, 98], [18, 0, 1, 106], [19, -3, 1, 96],
      [20, 3, 1, 114], [21, -3, 1, 98], [22, 0, 1, 106], [23, -3, 1, 96],
      [24, 3, 1, 114], [25, -3, 1, 98], [26, 0, 1, 106], [27, -3, 1, 96],
      [28, 3, 1, 114], [29, -3, 1, 98], [30, 0, 1, 106], [31, -3, 1, 96],
      // Bar 3: A (C#5 A4 E4 A4)
      [32, 2, 1, 114], [33, -2, 1, 98], [34, -7, 1, 104], [35, -2, 1, 96],
      [36, 2, 1, 114], [37, -2, 1, 98], [38, -7, 1, 104], [39, -2, 1, 96],
      [40, 2, 1, 114], [41, -2, 1, 98], [42, -7, 1, 104], [43, -2, 1, 96],
      [44, 2, 1, 114], [45, -2, 1, 98], [46, -7, 1, 104], [47, -2, 1, 96],
      // Bar 4: F#m (C#5 F#4 A4 F#4)
      [48, 2, 1, 114], [49, -5, 1, 98], [50, -2, 1, 106], [51, -5, 1, 96],
      [52, 2, 1, 114], [53, -5, 1, 98], [54, -2, 1, 106], [55, -5, 1, 96],
      [56, 2, 1, 114], [57, -5, 1, 98], [58, -2, 1, 106], [59, -5, 1, 96],
      [60, 2, 1, 114], [61, -5, 1, 98], [62, -2, 1, 106], [63, -5, 1, 96],
    ],
  },
  {
    id: 'popcorn',
    shortLabel: 'POPCORN',
    title: 'Popcorn (Electro 1969)',
    aliases: ['popcorn', 'pop corn', 'kingsley', 'hot butter'],
    bpm: 134,
    rootPc: 11, // B minor
    baseOctave: 4, // B4 = 71
    scaleId: 'minor',
    program: 80,
    notes: [
      [0, 0, 2, 108], [2, -2, 2, 102], [4, 0, 2, 108], [6, -5, 2, 100], [8, -9, 2, 98], [10, -5, 2, 100], [12, -12, 4, 112],
      [16, 0, 2, 108], [18, -2, 2, 102], [20, 0, 2, 108], [22, -5, 2, 100], [24, -9, 2, 98], [26, -5, 2, 100], [28, -12, 4, 112],
      [32, 0, 2, 110], [34, 2, 2, 106], [36, 3, 2, 112], [38, 2, 2, 104], [40, 3, 2, 112], [42, 0, 2, 106],
      [44, 2, 2, 108], [46, 0, 2, 104], [48, 2, 2, 108], [50, -2, 2, 102], [52, 0, 2, 108], [54, -2, 2, 102],
      [56, 0, 2, 108], [58, -4, 2, 104], [60, 0, 4, 114],
    ],
  },
  {
    id: 'turkish',
    shortLabel: 'MOZART',
    title: 'Mozart — Marche Turque',
    aliases: ['mozart', 'marche turque', 'turkish march', 'rondo alla turca', 'turca'],
    bpm: 126,
    rootPc: 9, // A minor
    baseOctave: 4, // A4 = 69
    scaleId: 'harmonicMinor',
    program: 0,
    notes: [
      [0, 2, 1, 104], [1, 0, 1, 98], [2, -1, 1, 96], [3, 0, 1, 100], [4, 3, 4, 112],
      [8, 5, 1, 104], [9, 3, 1, 98], [10, 2, 1, 96], [11, 3, 1, 100], [12, 7, 4, 114],
      [16, 8, 1, 106], [17, 7, 1, 100], [18, 6, 1, 98], [19, 7, 1, 102],
      [20, 14, 1, 112], [21, 12, 1, 104], [22, 11, 1, 100], [23, 12, 1, 104],
      [24, 14, 1, 112], [25, 12, 1, 104], [26, 11, 1, 100], [27, 12, 1, 104],
      [28, 15, 4, 118], [32, 12, 4, 112], [36, 15, 4, 114],
      [40, 14, 2, 108], [42, 12, 2, 106], [44, 10, 2, 104], [46, 12, 2, 106],
      [48, 14, 2, 110], [50, 12, 2, 106], [52, 10, 2, 104], [54, 12, 2, 106],
      [56, 14, 2, 110], [58, 12, 2, 106], [60, 10, 2, 104], [62, 7, 2, 108],
    ],
  },
  {
    id: 'ode_joy',
    shortLabel: 'ODE JOY',
    title: 'Beethoven — Ode à la Joie',
    aliases: ['ode', 'joie', 'ode a la joie', 'ode à la joie', 'ode to joy', 'symphonie 9'],
    bpm: 118,
    rootPc: 0, // C major
    baseOctave: 4, // C4 = 60
    scaleId: 'major',
    program: 0,
    notes: [
      [0, 4, 4, 108], [4, 4, 4, 104], [8, 5, 4, 108], [12, 7, 4, 112],
      [16, 7, 4, 110], [20, 5, 4, 106], [24, 4, 4, 104], [28, 2, 4, 100],
      [32, 0, 4, 108], [36, 0, 4, 104], [40, 2, 4, 106], [44, 4, 4, 110],
      [48, 4, 6, 112], [54, 2, 2, 100], [56, 2, 8, 104],
    ],
  },
  {
    id: 'canon',
    shortLabel: 'CANON D',
    title: 'Pachelbel — Canon in D',
    aliases: ['canon', 'pachelbel', 'canon en re', 'canon in d'],
    bpm: 96,
    rootPc: 2, // D major
    baseOctave: 4, // D4 = 62
    scaleId: 'major',
    program: 46, // Harp/pluck
    notes: [
      [0, 16, 4, 106], [4, 14, 4, 104], [8, 12, 4, 104], [12, 11, 4, 102],
      [16, 9, 4, 102], [20, 7, 4, 100], [24, 9, 4, 104], [28, 11, 4, 106],
      [32, 12, 2, 108], [34, 16, 2, 106], [36, 19, 2, 112], [38, 17, 2, 106],
      [40, 16, 2, 108], [42, 12, 2, 104], [44, 16, 2, 108], [46, 14, 2, 104],
      [48, 12, 2, 106], [50, 9, 2, 102], [52, 12, 2, 106], [54, 19, 2, 112],
      [56, 17, 2, 108], [58, 21, 2, 114], [60, 19, 2, 110], [62, 17, 2, 106],
    ],
  },
  {
    id: 'satie',
    shortLabel: 'SATIE',
    title: 'Erik Satie — Gymnopédie No.1',
    aliases: ['satie', 'gymnopedie', 'gymnopédie', 'erik satie', 'triste piano', 'calme piano'],
    bpm: 80,
    rootPc: 2, // D major
    baseOctave: 4, // D4 = 62
    scaleId: 'major',
    program: 0,
    notes: [
      [4, 16, 4, 92], [8, 19, 4, 98], [12, 17, 4, 94],
      [16, 16, 4, 92], [20, 11, 4, 88], [24, 9, 4, 86], [28, 11, 4, 90],
      [32, 12, 8, 96], [40, 7, 8, 88],
      [48, 16, 4, 94], [52, 19, 4, 100], [56, 17, 4, 94], [60, 16, 4, 90],
    ],
  },
  {
    id: 'greensleeves',
    shortLabel: 'GREENSLEEVES',
    title: 'Greensleeves',
    aliases: ['greensleeves', 'medieval', 'médiéval', 'folk', 'celtic'],
    bpm: 108,
    rootPc: 9, // A minor
    baseOctave: 4, // A4 = 69
    scaleId: 'dorian',
    program: 73, // Flute
    notes: [
      [0, 0, 2, 98], [2, 3, 4, 106], [6, 5, 2, 102], [8, 7, 3, 110], [11, 9, 1, 104], [12, 7, 2, 104],
      [14, 5, 4, 106], [18, 2, 2, 100], [20, -2, 3, 102], [23, 0, 1, 98], [24, 2, 2, 102],
      [26, 3, 4, 106], [30, 0, 2, 100], [32, 0, 3, 102], [35, -1, 1, 98], [36, 0, 2, 102],
      [38, 2, 4, 106], [42, -1, 2, 100], [44, -5, 6, 104],
      [52, 0, 2, 100], [54, 3, 4, 108], [58, 5, 2, 104], [60, 7, 4, 112],
    ],
  },
  {
    id: 'dies_irae',
    shortLabel: 'DIES IRAE',
    title: 'Dies Irae (Dark Cinema)',
    aliases: ['dies irae', 'requiem', 'horreur', 'horror', 'cinema', 'dark'],
    bpm: 108,
    rootPc: 2, // D minor
    baseOctave: 4, // D4 = 62
    scaleId: 'minor',
    program: 81,
    notes: [
      [0, 3, 4, 112], [4, 2, 4, 106], [8, 3, 4, 112], [12, 0, 4, 108],
      [16, 2, 4, 106], [20, -2, 4, 104], [24, 0, 8, 116],
      [32, 3, 4, 112], [36, 3, 4, 112], [40, 5, 4, 116], [44, 3, 4, 110],
      [48, 2, 4, 106], [52, 0, 4, 108], [56, -2, 4, 104], [60, 0, 4, 116],
    ],
  },
];

function normalizeText(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function findFamousMelody(prompt: string): FamousMelody | null {
  const norm = normalizeText(prompt);
  if (!norm) return null;

  let bestMatch: { song: FamousMelody; score: number } | null = null;
  for (const song of FAMOUS_MELODIES) {
    for (const alias of song.aliases) {
      const na = normalizeText(alias);
      if (norm.includes(na)) {
        const score = na.length;
        if (!bestMatch || score > bestMatch.score) {
          bestMatch = { song, score };
        }
      }
    }
  }
  return bestMatch?.song ?? null;
}

export function renderFamousMelody(
  song: FamousMelody,
  targetRootPc?: number,
  totalSteps = 64
): NoteEvent[] {
  const effectiveRoot = targetRootPc ?? song.rootPc;
  const baseMidi = (song.baseOctave + 1) * 12 + effectiveRoot;
  const notes: NoteEvent[] = [];
  const phraseLen = 64;

  for (let offset = 0; offset < totalSteps; offset += phraseLen) {
    for (const [step, semitone, dur, vel] of song.notes) {
      const absStep = offset + step;
      if (absStep >= totalSteps) continue;
      const pitch = Math.max(48, Math.min(92, baseMidi + semitone));
      notes.push({
        id: createNoteId('mel'),
        track: 'melody',
        channel: 0,
        pitch,
        velocity: vel ?? 104,
        step: absStep,
        durationSteps: Math.max(1, Math.min(totalSteps - absStep, dur)),
      });
    }
  }
  return notes;
}

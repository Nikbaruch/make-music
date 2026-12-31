import { CreateWebWorkerMLCEngine, type MLCEngineInterface } from '@mlc-ai/web-llm';
import LLMWorker from '../workers/webllm.worker?worker';
import { notesToAbc, parseAbcToNotes } from './abcCodec';
import { NOTE_NAMES, SCALES } from './musicTheory';
import type {
  GenerationMode,
  LLMModelPreset,
  NoteEvent,
  ScaleId,
  TrackRole,
} from './types';

export const WEBLLM_PRESETS: LLMModelPreset[] = [
  {
    id: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC',
    label: 'Qwen2.5 1.5B',
    size: '~1.0 Go',
    tag: 'FAST',
  },
  {
    id: 'Qwen2.5-3B-Instruct-q4f16_1-MLC',
    label: 'Qwen2.5 3B',
    size: '~1.9 Go',
    tag: 'BEST',
  },
  {
    id: 'Llama-3.2-1B-Instruct-q4f16_1-MLC',
    label: 'Llama 3.2 1B',
    size: '~0.8 Go',
    tag: 'LITE',
  },
];

let engine: MLCEngineInterface | null = null;
let loadedModelId: string | null = null;

export function getLoadedModelId(): string | null {
  return loadedModelId;
}

export function isWebGPUAvailable(): boolean {
  return typeof navigator !== 'undefined' && 'gpu' in navigator;
}

export async function getStorageUsageBytes(): Promise<number> {
  try {
    const est = await navigator.storage?.estimate?.();
    return est?.usage ?? 0;
  } catch {
    return 0;
  }
}

export async function clearBrowserModelCache(): Promise<void> {
  if (engine) {
    try {
      await engine.unload();
    } catch {
      // ignore
    }
    engine = null;
    loadedModelId = null;
  }

  if (typeof caches !== 'undefined') {
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => caches.delete(k)));
  }

  if (typeof indexedDB !== 'undefined') {
    const dbNames = new Set<string>([
      'khaos-midi-onnx-cache',
      'webllm/config',
      'webllm/model',
      'webllm/wasm',
    ]);
    if (typeof indexedDB.databases === 'function') {
      try {
        const dbs = await indexedDB.databases();
        for (const db of dbs) {
          if (db.name) dbNames.add(db.name);
        }
      } catch {
        // ignore
      }
    }
    await Promise.all(
      Array.from(dbNames).map(
        (name) =>
          new Promise<void>((resolve) => {
            try {
              const req = indexedDB.deleteDatabase(name);
              req.onsuccess = () => resolve();
              req.onerror = () => resolve();
              req.onblocked = () => resolve();
            } catch {
              resolve();
            }
          })
      )
    );
  }
}

export async function loadWebLLMModel(
  modelId: string,
  onProgress: (pct: number, text: string) => void
): Promise<void> {
  if (!isWebGPUAvailable()) {
    throw new Error('WebGPU non disponible dans ce navigateur (utilise Chrome/Edge).');
  }

  if (engine && loadedModelId === modelId) {
    onProgress(100, `${modelId} READY`);
    return;
  }

  if (engine) {
    try {
      await engine.unload();
    } catch {
      // ignore
    }
    engine = null;
    loadedModelId = null;
  }

  const worker = new LLMWorker();
  engine = await CreateWebWorkerMLCEngine(worker, modelId, {
    initProgressCallback: (report) => {
      onProgress(Math.round((report.progress ?? 0) * 100), report.text || 'Loading...');
    },
  });
  loadedModelId = modelId;
}

export interface LLMComposeResult {
  title?: string;
  bpm?: number;
  notes: NoteEvent[];
  abc: string;
}

const ABC_SYSTEM_PROMPT = `You are a skilled monophonic music composer who writes ONLY valid ABC notation.
Rules:
- Output ONLY the ABC notation block starting with X:1. NO explanations, NO prose, NO markdown fences.
- Strictly MONOPHONIC (single voice, no chords like [CEG]).
- Always include headers: X:1, T:, M:4/4, L:1/8, Q:1/4=BPM, K:Key.
- Every 4/4 bar MUST sum to 8 eighth-notes (with L:1/8). Use barlines "|" cleanly.
- Write catchy, musical phrases with motif repetition (A - A' - B - A), clear contour, and natural rests (z).
- If asked for a famous tune, faithfully transcribe its recognizable main melody monophonically.

Example 1 (melody):
X:1
T:Dark Synth Hook
M:4/4
L:1/8
Q:1/4=124
K:Dm
| D2 FA G2 FE | D2 FA c2 A2 | B2 AG A2 GF | E2 FG D4 |

Example 2 (bassline in low octave with commas):
X:1
T:Bass Match
M:4/4
L:1/8
Q:1/4=124
K:Dm
| D,2 D,2 A,,2 D,2 | F,2 F,2 C,2 F,2 | G,2 G,2 D,2 G,2 | A,2 G,2 D,4 |`;

export async function composeWithWebLLM(options: {
  prompt: string;
  mode: GenerationMode;
  rootPc: number;
  scaleId: ScaleId;
  bpm: number;
  totalSteps: number;
  existingMelody: NoteEvent[];
}): Promise<LLMComposeResult | null> {
  if (!engine) return null;

  const targetRole: TrackRole =
    options.mode === 'match_bass'
      ? 'bass'
      : options.mode === 'match_voice'
        ? 'voice'
        : 'melody';

  const bars = Math.max(2, Math.round(options.totalSteps / 16));
  const keySuffix = SCALES[options.scaleId].isMinor ? 'm' : '';
  const keyAbc = `${NOTE_NAMES[options.rootPc]}${keySuffix}`;

  const melodyAbc =
    options.existingMelody.length > 0
      ? notesToAbc({
          notes: options.existingMelody,
          title: 'Current Melody',
          bpm: options.bpm,
          rootPc: options.rootPc,
          scaleId: options.scaleId,
          totalSteps: Math.min(options.totalSteps, 128),
        })
      : '';

  let userPrompt = '';
  let temp = 0.55;

  if (options.mode === 'melody') {
    userPrompt = `Write a ${bars}-bar strictly monophonic melody in ABC notation (M:4/4, L:1/8, Q:1/4=${options.bpm}, K:${keyAbc}) for: "${options.prompt}". Make it melodious, memorable, and faithful if a known song is mentioned.`;
    temp = 0.5;
  } else if (options.mode === 'match_bass') {
    userPrompt = `Given this melody in ABC notation:\n${melodyAbc}\n\nWrite a matching ${bars}-bar strictly monophonic BASSLINE in ABC notation (M:4/4, L:1/8, K:${keyAbc}) using low octaves (C, D, E, F, G, A, B,). Align chord roots bar-by-bar with the melody. Style hint: "${options.prompt}".`;
    temp = 0.35;
  } else if (options.mode === 'match_voice') {
    userPrompt = `Given this melody in ABC notation:\n${melodyAbc}\n\nWrite a matching ${bars}-bar strictly monophonic HARMONY / COUNTER-MELODY VOICE in ABC notation (M:4/4, L:1/8, K:${keyAbc}), mostly 3rds or 6ths away from the melody with smooth voice-leading. Style hint: "${options.prompt}".`;
    temp = 0.4;
  } else {
    userPrompt = `Given this melody in ABC notation:\n${melodyAbc}\n\nWrite a ${bars}-bar musical VARIATION in ABC notation (M:4/4, L:1/8, Q:1/4=${options.bpm}, K:${keyAbc}). Keep the core theme recognizable in bars 1-2 and evolve the rhythm or phrase ending in later bars. Hint: "${options.prompt}".`;
    temp = 0.6;
  }

  const reply = await engine.chat.completions.create({
    messages: [
      { role: 'system', content: ABC_SYSTEM_PROMPT },
      { role: 'user', content: userPrompt },
    ],
    temperature: temp,
    top_p: 0.9,
    max_tokens: bars >= 8 ? 520 : 280,
    stream: false,
  });

  const rawText = reply.choices?.[0]?.message?.content ?? '';
  const parsed = parseAbcToNotes(rawText, {
    trackRole: targetRole,
    totalSteps: options.totalSteps,
    fallbackRootPc: options.rootPc,
    fallbackScaleId: options.scaleId,
  });

  if (parsed.notes.length < 4) return null;

  return {
    title: parsed.title,
    bpm: parsed.bpm,
    notes: parsed.notes,
    abc: parsed.cleanedAbc,
  };
}

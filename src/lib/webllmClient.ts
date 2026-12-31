import { CreateWebWorkerMLCEngine, type MLCEngineInterface } from '@mlc-ai/web-llm';
import LLMWorker from '../workers/webllm.worker?worker';
import { enforceMonophonic } from './monoEngine';
import {
  createNoteId,
  midiToTrackerNote,
  NOTE_NAMES,
  SCALES,
  TRACK_PITCH_RANGES,
  trackerNoteToMidi,
} from './musicTheory';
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

  // Clear Cache Storage (WebLLM stores model shards & WASM here)
  if (typeof caches !== 'undefined') {
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => caches.delete(k)));
  }

  // Clear IndexedDB databases (WebLLM metadata + any legacy ONNX cache)
  if (typeof indexedDB !== 'undefined') {
    const dbNames = new Set<string>(['khaos-midi-onnx-cache', 'webllm/config', 'webllm/model', 'webllm/wasm']);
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
}

function parseNotePitch(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw >= 12 && raw <= 108 ? Math.round(raw) : null;
  }
  if (typeof raw === 'string') {
    const cleaned = raw.trim().replace(/^([A-Ga-g][#b]?)(-?\d)$/, '$1$2');
    const direct = trackerNoteToMidi(cleaned);
    if (direct !== null) return direct;
    // Handle "C4" without hyphen
    const m = cleaned.toUpperCase().match(/^([A-G])([#B]?)(-?\d)$/);
    if (m) {
      const base: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
      let pc = base[m[1]];
      if (m[2] === '#') pc += 1;
      else if (m[2] === 'B') pc -= 1;
      const oct = parseInt(m[3], 10);
      const midi = (oct + 1) * 12 + pc;
      return midi >= 12 && midi <= 108 ? midi : null;
    }
  }
  return null;
}

function extractJsonObject(text: string): Record<string, unknown> | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  const slice = text.slice(start, end + 1);
  try {
    return JSON.parse(slice) as Record<string, unknown>;
  } catch {
    // Strip trailing commas if small LLM added them
    try {
      return JSON.parse(slice.replace(/,\s*([}\]])/g, '$1')) as Record<string, unknown>;
    } catch {
      return null;
    }
  }
}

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
  const [minP, maxP] = TRACK_PITCH_RANGES[targetRole];
  const keyName = `${NOTE_NAMES[options.rootPc]} ${SCALES[options.scaleId].label}`;

  const melodyContext = options.existingMelody
    .slice(0, options.totalSteps > 64 ? 64 : 32)
    .map((n) => [n.step, midiToTrackerNote(n.pitch).replace('-', ''), n.durationSteps]);

  const systemPrompt = [
    'You are a precise monophonic music tracker composer.',
    'Output ONLY valid JSON with NO markdown and NO commentary:',
    '{"title":"short name","bpm":120,"notes":[[step,"D4",dur],...]}',
    `Grid: 16th-note steps from 0 to ${options.totalSteps - 1} (16 steps = 1 bar).`,
    'Rules:',
    '- Strictly MONOPHONIC: never put two notes on the same step, no overlapping durations.',
    '- Write real, catchy, musical phrases with clear rhythm and natural rests.',
    '- If the user names a famous song/theme, faithfully transcribe its recognizable main melody adapted monophonically.',
    '- Keep notes clean, melodious, and never random.',
  ].join('\n');

  let userPrompt = '';
  if (options.mode === 'melody') {
    userPrompt = `Compose a strictly monophonic lead melody (octaves 4-5, MIDI ${minP}-${maxP}) in ${keyName} around ${options.bpm} BPM for: "${options.prompt}". Return 16 to 36 clean notes across steps 0..${options.totalSteps - 1}.`;
  } else if (options.mode === 'match_bass') {
    userPrompt = `Given this melody [[step,note,dur],...]: ${JSON.stringify(melodyContext)} in ${keyName}, compose a matching strictly monophonic BASSLINE (octaves 2-3, MIDI ${minP}-${maxP}) aligned to its chord changes. Hint: "${options.prompt}".`;
  } else if (options.mode === 'match_voice') {
    userPrompt = `Given this melody [[step,note,dur],...]: ${JSON.stringify(melodyContext)} in ${keyName}, compose a matching strictly monophonic HARMONY / COUNTER-MELODY VOICE (octaves 3-5, MIDI ${minP}-${maxP}, 3rds/6ths, smooth motion). Hint: "${options.prompt}".`;
  } else {
    userPrompt = `Create a recognizable musical VARIATION of this melody: ${JSON.stringify(melodyContext)} in ${keyName}. Keep the theme recognizable but vary rhythm or bars 3-4. Hint: "${options.prompt}".`;
  }

  const reply = await engine.chat.completions.create({
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    temperature: 0.45,
    max_tokens: options.totalSteps > 64 ? 1200 : 720,
    stream: false,
  });

  const rawText = reply.choices?.[0]?.message?.content ?? '';
  const parsed = extractJsonObject(rawText);
  if (!parsed || !Array.isArray(parsed.notes)) return null;

  const channel = targetRole === 'melody' ? 0 : targetRole === 'bass' ? 1 : 2;
  const rawNotes: NoteEvent[] = [];

  for (const item of parsed.notes) {
    if (!Array.isArray(item) || item.length < 2) continue;
    const step = Math.round(Number(item[0]));
    if (!Number.isFinite(step) || step < 0 || step >= options.totalSteps) continue;

    let pitch = parseNotePitch(item[1]);
    if (pitch === null) continue;
    while (pitch < minP) pitch += 12;
    while (pitch > maxP) pitch -= 12;

    const dur = Math.max(1, Math.min(16, Math.round(Number(item[2] ?? 2)) || 2));
    rawNotes.push({
      id: createNoteId(targetRole.slice(0, 3)),
      track: targetRole,
      channel,
      pitch,
      velocity: step % 4 === 0 ? 108 : 96,
      step,
      durationSteps: dur,
    });
  }

  const clean = enforceMonophonic(
    rawNotes,
    options.totalSteps,
    targetRole === 'bass' ? 'lowest' : 'highest'
  );

  if (clean.length < 4) return null;

  const parsedBpm =
    typeof parsed.bpm === 'number' && parsed.bpm >= 55 && parsed.bpm <= 220
      ? Math.round(parsed.bpm)
      : undefined;

  return {
    title: typeof parsed.title === 'string' ? parsed.title.slice(0, 32) : undefined,
    bpm: parsedBpm,
    notes: clean,
  };
}

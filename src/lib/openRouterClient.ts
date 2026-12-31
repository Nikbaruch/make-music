import { notesToAbc, parseAbcToNotes } from './abcCodec';
import { NOTE_NAMES, SCALES } from './musicTheory';
import type { GenerationMode, NoteEvent, ScaleId, TrackRole } from './types';

export interface OpenRouterConfig {
  apiKey: string;
  model: string;
  baseUrl: string;
}

export interface OpenRouterPreset {
  id: string;
  label: string;
  tag: string;
}

export const OPENROUTER_PRESETS: OpenRouterPreset[] = [
  { id: 'anthropic/claude-sonnet-4.5', label: 'Claude Sonnet 4.5', tag: 'BEST MUSIC' },
  { id: 'google/gemini-2.5-pro', label: 'Gemini 2.5 Pro', tag: 'PRO' },
  { id: 'google/gemini-2.5-flash', label: 'Gemini 2.5 Flash', tag: 'FAST' },
  { id: 'openai/gpt-4o', label: 'GPT-4o', tag: 'CLASSIC' },
  { id: 'deepseek/deepseek-chat', label: 'DeepSeek Chat', tag: 'CHEAP' },
  { id: 'openrouter/auto', label: 'OpenRouter Auto', tag: 'AUTO' },
];

export const DEFAULT_OPENROUTER_URL = 'https://openrouter.ai/api/v1';
export const LOCAL_OLLAMA_URL = 'http://localhost:11434/v1';

const STORAGE_KEY = 'khaos_ft2_openrouter_cfg';

export function loadOpenRouterConfig(): OpenRouterConfig {
  const envKey =
    (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_OPENROUTER_API_KEY ?? '';
  const defaults: OpenRouterConfig = {
    apiKey: envKey,
    model: 'google/gemini-2.5-flash',
    baseUrl: DEFAULT_OPENROUTER_URL,
  };

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<OpenRouterConfig>;
    return {
      apiKey: parsed.apiKey ?? defaults.apiKey,
      model: parsed.model?.trim() || defaults.model,
      baseUrl: parsed.baseUrl?.trim() || defaults.baseUrl,
    };
  } catch {
    return defaults;
  }
}

export function saveOpenRouterConfig(cfg: OpenRouterConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage errors
  }
}

export function isConfigReady(cfg: OpenRouterConfig): boolean {
  const isLocal = cfg.baseUrl.includes('localhost') || cfg.baseUrl.includes('127.0.0.1');
  return Boolean(cfg.model.trim() && (isLocal || cfg.apiKey.trim().length > 8));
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

async function callChatCompletion(
  cfg: OpenRouterConfig,
  messages: { role: 'system' | 'user'; content: string }[],
  temperature: number,
  maxTokens: number
): Promise<string> {
  const base = cfg.baseUrl.replace(/\/+$/, '');
  const endpoint = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (cfg.apiKey.trim()) {
    headers.Authorization = `Bearer ${cfg.apiKey.trim()}`;
  }
  if (endpoint.includes('openrouter.ai')) {
    headers['HTTP-Referer'] =
      typeof window !== 'undefined' ? window.location.origin : 'https://khaos-ft2.local';
    headers['X-Title'] = 'KHAOS//FT2 MIDI Tracker';
  }

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: cfg.model.trim(),
      messages,
      temperature,
      max_tokens: maxTokens,
    }),
  });

  if (!resp.ok) {
    let detail = `HTTP ${resp.status}`;
    try {
      const errJson = (await resp.json()) as { error?: { message?: string } };
      if (errJson.error?.message) detail = errJson.error.message;
    } catch {
      // ignore
    }
    throw new Error(detail);
  }

  const data = (await resp.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  return data.choices?.[0]?.message?.content ?? '';
}

export async function testOpenRouterConnection(cfg: OpenRouterConfig): Promise<string> {
  const txt = await callChatCompletion(
    cfg,
    [
      {
        role: 'system',
        content: 'Reply with ONLY one short 2-bar ABC melody starting with X:1. No commentary.',
      },
      { role: 'user', content: 'C major test' },
    ],
    0.2,
    90
  );
  if (!txt.includes('X:') && !txt.includes('|')) {
    throw new Error('Réponse reçue mais format ABC non reconnu.');
  }
  return `OK · ${cfg.model}`;
}

export interface AIComposeResult {
  title?: string;
  bpm?: number;
  rootPc?: number;
  scaleId?: ScaleId;
  notes: NoteEvent[];
  abc: string;
}

const SYSTEM_PROMPT = `You are an expert music theorist, transcriber, and monophonic tracker composer.
You ALWAYS respond with ONLY valid ABC music notation — zero explanation, zero markdown fences, zero extra prose.

STRICT ABC RULES:
1. Start immediately with headers:
X:1
T:<Short Title>
M:4/4
L:1/8
Q:1/4=<BPM>
K:<Key e.g. Dm, C, F#m, Em, Bb>
2. Output a SINGLE STRICTLY MONOPHONIC VOICE (no chords like [CEG], one note at a time).
3. Every 4/4 bar MUST sum accurately to 8 eighth-notes (with L:1/8) or 16 sixteenth-notes (with L:1/16). Separate every bar with "|".
4. FAMOUS SONGS / THEMES: When the user names a known song, film theme, game theme, classical work, or iconic riff (in French or English), transcribe its authentic, instantly recognizable main melody accurately in monophonic ABC notation (real intervals, real syncopated rhythm, natural rests z).
5. ORIGINAL MELODIES: Write genuinely catchy, structured phrases (A - A' - B - A'' form), clear melodic arc, rhythmic groove, and harmonic resolution — NEVER random scale wandering.
6. OCTAVE NOTATION:
   - Melody: C D E F G A B (octave 4) and c d e f g a b (octave 5)
   - Bass: C, D, E, F, G, A, B, (octave 3) and C,, D,, E,, F,, G,, A,, B,, (octave 2)
   - Voice/Harmony: octave 4-5, smooth voice-leading in 3rds/6ths, avoiding unison with melody.`;

export async function composeWithOpenRouter(
  cfg: OpenRouterConfig,
  options: {
    prompt: string;
    mode: GenerationMode;
    rootPc: number;
    scaleId: ScaleId;
    bpm: number;
    totalSteps: number;
    explicitKeyRequested: boolean;
    explicitBpmRequested: boolean;
    existingMelody: NoteEvent[];
    existingBass: NoteEvent[];
  }
): Promise<AIComposeResult> {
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
          title: 'Melody',
          bpm: options.bpm,
          rootPc: options.rootPc,
          scaleId: options.scaleId,
          totalSteps: options.totalSteps,
        })
      : '';

  const bassAbc =
    options.existingBass.length > 0
      ? notesToAbc({
          notes: options.existingBass,
          title: 'Bass',
          bpm: options.bpm,
          rootPc: options.rootPc,
          scaleId: options.scaleId,
          totalSteps: options.totalSteps,
        })
      : '';

  let userPrompt = '';
  let temp = 0.55;

  if (options.mode === 'melody') {
    const keyInstruction = options.explicitKeyRequested
      ? `Transpose/write strictly in key K:${keyAbc}.`
      : `Use the song's authentic key (or K:${keyAbc} if creating an original melody).`;
    const bpmInstruction = options.explicitBpmRequested
      ? `Set Q:1/4=${options.bpm}.`
      : `Use the song's authentic tempo (or around Q:1/4=${options.bpm} if original).`;

    userPrompt = [
      `Request: "${options.prompt}"`,
      `Write exactly ${bars} bars of strictly MONOPHONIC melody in ABC notation (M:4/4, L:1/16 if fast/syncopated or L:1/8 if lyrical).`,
      keyInstruction,
      bpmInstruction,
      'If this refers to a known piece/song/theme, faithfully transcribe its real iconic hook monophonically so it is immediately recognizable when played back.',
    ].join('\n');
    temp = 0.45;
  } else if (options.mode === 'match_bass') {
    userPrompt = [
      `Existing monophonic MELODY (${bars} bars):`,
      melodyAbc,
      '',
      `Compose a matching ${bars}-bar strictly MONOPHONIC BASSLINE in ABC notation (M:4/4, L:1/8, Q:1/4=${options.bpm}, K:${keyAbc}).`,
      'Use low bass octaves (C,, to B,). Lock tightly to the harmonic chord changes of the melody with great rhythmic groove.',
      options.prompt ? `Style hint: "${options.prompt}"` : '',
    ].join('\n');
    temp = 0.4;
  } else if (options.mode === 'match_voice') {
    userPrompt = [
      `Existing MELODY (${bars} bars):`,
      melodyAbc,
      bassAbc ? `\nExisting BASS:\n${bassAbc}` : '',
      '',
      `Compose a matching ${bars}-bar strictly MONOPHONIC HARMONY / COUNTER-MELODY VOICE in ABC notation (M:4/4, L:1/8, Q:1/4=${options.bpm}, K:${keyAbc}).`,
      'Harmonize in expressive 3rds/6ths or lyrical contrary motion without clashing in unison with the melody.',
      options.prompt ? `Style hint: "${options.prompt}"` : '',
    ].join('\n');
    temp = 0.45;
  } else {
    userPrompt = [
      `Original MELODY (${bars} bars):`,
      melodyAbc,
      '',
      `Compose a musical ${bars}-bar MONOPHONIC VARIATION in ABC notation (M:4/4, L:1/8 or L:1/16, Q:1/4=${options.bpm}, K:${keyAbc}).`,
      'Keep the core theme clearly recognizable while adding fresh rhythmic syncopation, tasteful ornaments, or an evolved phrase ending.',
      options.prompt ? `Variation direction: "${options.prompt}"` : '',
    ].join('\n');
    temp = 0.65;
  }

  const rawReply = await callChatCompletion(
    cfg,
    [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: userPrompt },
    ],
    temp,
    bars >= 16 ? 1400 : bars >= 8 ? 900 : 520
  );

  const parsed = parseAbcToNotes(rawReply, {
    trackRole: targetRole,
    totalSteps: options.totalSteps,
    fallbackRootPc: options.rootPc,
    fallbackScaleId: options.scaleId,
  });

  if (parsed.notes.length < 3) {
    throw new Error('Le modèle n’a pas renvoyé de notes ABC valides.');
  }

  return {
    title: parsed.title,
    bpm: parsed.bpm,
    rootPc: parsed.rootPc,
    scaleId: parsed.scaleId,
    notes: parsed.notes,
    abc: parsed.cleanedAbc,
  };
}

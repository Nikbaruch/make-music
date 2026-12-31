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

export interface LiveOpenRouterModel {
  id: string;
  name: string;
  priceLabel: string;
}

export const OPENROUTER_PRESETS: OpenRouterPreset[] = [
  { id: 'anthropic/claude-sonnet-5.6', label: 'Claude Sonnet 5.6', tag: 'BEST MUSIC' },
  { id: 'google/gemini-3.8-flash', label: 'Gemini 3.8 Flash', tag: 'FAST' },
  { id: 'google/gemini-4-neon', label: 'Gemini 4 Neon', tag: 'PRO' },
  { id: 'anthropic/claude-haiku-5.5', label: 'Claude Haiku 5.5', tag: 'QUICK' },
  { id: 'openai/gpt-6-luna-pro', label: 'GPT-6 Luna Pro', tag: 'CHEAP' },
  { id: 'openrouter/free', label: 'OpenRouter Free', tag: 'FREE' },
];

const DEFAULT_MODEL = 'anthropic/claude-sonnet-5.6';

// Auto-migrate retired OpenRouter slugs saved in localStorage
const LEGACY_MODEL_MAP: Record<string, string> = {
  'google/gemini-2.5-flash': 'google/gemini-3.8-flash',
  'google/gemini-2.5-pro': 'google/gemini-4-neon',
  'anthropic/claude-sonnet-4.5': 'anthropic/claude-sonnet-5.6',
  'anthropic/claude-3.5-sonnet': 'anthropic/claude-sonnet-5.6',
  'openai/gpt-4o': 'openai/gpt-6.2-sol',
  'deepseek/deepseek-chat': 'deepseek/deepseek-v4.1-flash',
};

export const DEFAULT_OPENROUTER_URL = 'https://openrouter.ai/api/v1';
export const LOCAL_OLLAMA_URL = 'http://localhost:11434/v1';

const STORAGE_KEY = 'khaos_ft2_openrouter_cfg';

function migrateModelId(id: string | undefined): string {
  const clean = id?.trim();
  if (!clean) return DEFAULT_MODEL;
  return LEGACY_MODEL_MAP[clean] ?? clean;
}

export function loadOpenRouterConfig(): OpenRouterConfig {
  const envKey =
    (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_OPENROUTER_API_KEY ?? '';
  const defaults: OpenRouterConfig = {
    apiKey: envKey,
    model: DEFAULT_MODEL,
    baseUrl: DEFAULT_OPENROUTER_URL,
  };

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<OpenRouterConfig>;
    const migrated: OpenRouterConfig = {
      apiKey: parsed.apiKey?.trim() || defaults.apiKey,
      model: migrateModelId(parsed.model),
      baseUrl: parsed.baseUrl?.trim() || defaults.baseUrl,
    };
    // Persist migrated model slug so UI stays clean
    if (migrated.model !== parsed.model) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
    }
    return migrated;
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

export async function fetchLiveOpenRouterModels(): Promise<LiveOpenRouterModel[]> {
  const resp = await fetch('https://openrouter.ai/api/v1/models');
  if (!resp.ok) return [];
  const json = (await resp.json()) as {
    data?: { id: string; name?: string; pricing?: { prompt?: string; completion?: string } }[];
  };
  return (json.data ?? [])
    .filter((m) => !/:(batch|tee)$/.test(m.id))
    .map((m) => {
      const p = Number(m.pricing?.prompt ?? 0) * 1e6;
      const priceLabel =
        p === 0 ? 'FREE' : p < 0 ? 'AUTO' : `$${p < 1 ? p.toFixed(2) : p.toFixed(1)}/M`;
      return { id: m.id, name: m.name || m.id, priceLabel };
    });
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
  const isOpenRouter = endpoint.includes('openrouter.ai');

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (cfg.apiKey.trim()) {
    headers.Authorization = `Bearer ${cfg.apiKey.trim()}`;
  }
  if (isOpenRouter) {
    headers['HTTP-Referer'] =
      typeof window !== 'undefined' ? window.location.origin : 'https://khaos-ft2.local';
    headers['X-Title'] = 'KHAOS//FT2 MIDI Tracker';
  }

  const body: Record<string, unknown> = {
    model: migrateModelId(cfg.model),
    messages,
    temperature,
    max_tokens: maxTokens,
  };

  // Cap hidden reasoning tokens so the full ABC score is never truncated
  if (isOpenRouter) {
    body.reasoning = { max_tokens: 320 };
  }

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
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
    choices?: { message?: { content?: string }; finish_reason?: string }[];
  };
  const content = data.choices?.[0]?.message?.content ?? '';
  if (!content.trim()) {
    throw new Error('Réponse vide du modèle (réessaie ou change de modèle).');
  }
  return content;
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
    800
  );
  if (!txt.includes('X:') && !txt.includes('|')) {
    throw new Error('Réponse reçue mais format ABC non reconnu.');
  }
  return `OK · ${migrateModelId(cfg.model)}`;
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
K:<Key e.g. Dm, Cm, C, F#m, Em, Bb>
2. Output a SINGLE STRICTLY MONOPHONIC VOICE (no chords like [CEG], one note at a time).
3. Every 4/4 bar MUST sum accurately to 8 eighth-notes (with L:1/8) or 16 sixteenth-notes (with L:1/16). Separate every bar with "|".
4. FAMOUS SONGS / THEMES: When the user names a known song, film theme, game theme, classical work, or iconic riff (in French or English), transcribe its authentic, instantly recognizable main melody accurately in monophonic ABC notation (real intervals, real syncopated rhythm, natural rests z).
5. ORIGINAL MELODIES: Write genuinely catchy, structured phrases (A - A' - B - A'' form), clear melodic arc, rhythmic groove, and harmonic resolution — NEVER repeat a single note monotonically and NEVER wander randomly.
6. OCTAVE NOTATION:
   - Melody: C D E F G A B (octave 4), c d e f g a b (octave 5), c' d' e' (octave 6)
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
  let temp = 0.5;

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
    temp = 0.4;
  } else if (options.mode === 'match_bass') {
    userPrompt = [
      `Existing monophonic MELODY (${bars} bars):`,
      melodyAbc,
      '',
      `Compose a matching ${bars}-bar strictly MONOPHONIC BASSLINE in ABC notation (M:4/4, L:1/8, Q:1/4=${options.bpm}, K:${keyAbc}).`,
      'Use low bass octaves (C,, to B,). Lock tightly to the harmonic chord changes of the melody with great rhythmic groove.',
      options.prompt ? `Style hint: "${options.prompt}"` : '',
    ].join('\n');
    temp = 0.35;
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
    temp = 0.4;
  } else {
    userPrompt = [
      `Original MELODY (${bars} bars):`,
      melodyAbc,
      '',
      `Compose a musical ${bars}-bar MONOPHONIC VARIATION in ABC notation (M:4/4, L:1/8 or L:1/16, Q:1/4=${options.bpm}, K:${keyAbc}).`,
      'Keep the core theme clearly recognizable while adding fresh rhythmic syncopation, tasteful ornaments, or an evolved phrase ending.',
      options.prompt ? `Variation direction: "${options.prompt}"` : '',
    ].join('\n');
    temp = 0.6;
  }

  // Generous token ceiling so reasoning + full ABC score never get truncated
  const maxTokens = bars >= 16 ? 3600 : bars >= 8 ? 2800 : 2200;

  const rawReply = await callChatCompletion(
    cfg,
    [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: userPrompt },
    ],
    temp,
    maxTokens
  );

  const parsed = parseAbcToNotes(rawReply, {
    trackRole: targetRole,
    totalSteps: options.totalSteps,
    fallbackRootPc: options.rootPc,
    fallbackScaleId: options.scaleId,
  });

  if (parsed.notes.length < 3) {
    throw new Error('ABC incomplet renvoyé par le modèle (essaie Claude Sonnet 5.6 ou Gemini 3.8 Flash).');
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

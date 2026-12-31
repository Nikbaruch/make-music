import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FT2TopDeck, TrackerViewMode } from './components/FT2TopDeck';
import { ModelVaultPanel } from './components/ModelVaultPanel';
import { PromptBar } from './components/PromptBar';
import { TrackerGrid } from './components/TrackerGrid';
import { FAMOUS_MELODIES, renderFamousMelody } from './lib/famousMelodies';
import {
  exportNotesToMidiBytes,
  exportTrackerTable,
  importMidiFromBuffer,
} from './lib/midiCodec';
import {
  composeStructuredMelody,
  createMusicalVariation,
  enforceMonophonic,
  matchBassToMelody,
  matchVoiceToMelody,
  transposeTrackNotes,
} from './lib/monoEngine';
import {
  createNoteId,
  DEFAULT_TRACKS,
  NOTE_NAMES,
  SCALES,
} from './lib/musicTheory';
import { parseMusicPrompt } from './lib/promptParser';
import { synthEngine } from './lib/synthEngine';
import {
  clearBrowserModelCache,
  composeWithWebLLM,
  loadWebLLMModel,
  WEBLLM_PRESETS,
} from './lib/webllmClient';
import type {
  EngineStatus,
  GenerationMode,
  NoteEvent,
  ScaleId,
  TrackConfig,
  TrackRole,
} from './lib/types';

const SCALE_LIST = Object.keys(SCALES) as ScaleId[];

function createStarterSong(): { notes: NoteEvent[]; bpm: number; rootPc: number; scaleId: ScaleId; title: string } {
  const tetris = FAMOUS_MELODIES[0];
  const mel = renderFamousMelody(tetris, tetris.rootPc, 64);
  const bas = matchBassToMelody({
    melody: mel,
    rootPc: tetris.rootPc,
    scaleId: tetris.scaleId,
    totalSteps: 64,
    seed: 1,
    style: 'normal',
  });
  return {
    notes: [...mel, ...bas],
    bpm: tetris.bpm,
    rootPc: tetris.rootPc,
    scaleId: tetris.scaleId,
    title: tetris.title,
  };
}

export default function App() {
  const starter = useRef(createStarterSong());

  const [prompt, setPrompt] = useState(starter.current.title);
  const [title, setTitle] = useState(starter.current.title);
  const [bpm, setBpm] = useState(starter.current.bpm);
  const [rootPc, setRootPc] = useState(starter.current.rootPc);
  const [scaleId, setScaleId] = useState<ScaleId>(starter.current.scaleId);
  const [totalSteps, setTotalSteps] = useState(64);

  const [tracks, setTracks] = useState<Record<TrackRole, TrackConfig>>({
    ...DEFAULT_TRACKS,
    melody: { ...DEFAULT_TRACKS.melody, program: 80 }, // 8-bit Square for Tetris
  });
  const [selectedRole, setSelectedRole] = useState<TrackRole>('melody');
  const [notes, setNotes] = useState<NoteEvent[]>(starter.current.notes);
  const [history, setHistory] = useState<NoteEvent[][]>([]);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const [viewMode, setViewMode] = useState<TrackerViewMode>('tracker');
  const [vaultOpen, setVaultOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // WebLLM state
  const [engineStatus, setEngineStatus] = useState<EngineStatus>('unloaded');
  const [statusText, setStatusText] = useState('Prêt à charger un LLM local WebGPU');
  const [loadProgress, setLoadProgress] = useState(0);
  const [loadedModelId, setLoadedModelId] = useState<string | null>(null);
  const variationCounterRef = useRef(1);

  const flashToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((c) => (c === msg ? null : c)), 2400);
  }, []);

  const pushHistory = useCallback((snap: NoteEvent[]) => {
    setHistory((prev) => [...prev.slice(-19), snap]);
  }, []);

  useEffect(() => {
    synthEngine.updateState(notes, tracks, bpm, totalSteps);
  }, [notes, tracks, bpm, totalSteps]);

  const handlePlay = async () => {
    await synthEngine.ensureStarted();
    synthEngine.updateState(notes, tracks, bpm, totalSteps);
    await synthEngine.start((s) => setCurrentStep(s));
    setIsPlaying(true);
  };

  const handleStop = () => {
    synthEngine.stop();
    setIsPlaying(false);
    setCurrentStep(0);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        e.preventDefault();
        if (isPlaying) handleStop();
        else handlePlay();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Shifting KEY transposes the entire monophonic pattern cleanly!
  const handleShiftRoot = (delta: 1 | -1) => {
    setRootPc((prev) => (prev + delta + 12) % 12);
    setNotes((prev) => transposeTrackNotes(prev, 'all', delta));
  };

  const handleLoadModel = async (modelId: string) => {
    setEngineStatus('loading');
    setLoadProgress(2);
    setStatusText(`Chargement ${modelId}...`);
    try {
      await loadWebLLMModel(modelId, (pct, txt) => {
        setLoadProgress(pct);
        setStatusText(txt);
      });
      setLoadedModelId(modelId);
      setEngineStatus('ready');
      setStatusText(`Prêt · ${modelId}`);
      flashToast('AI WEBGPU READY');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setEngineStatus('error');
      setStatusText(msg);
      flashToast(`ERR: ${msg}`);
    }
  };

  const handleRun = async (overrideMode?: GenerationMode, overridePrompt?: string) => {
    const text = (overridePrompt ?? prompt).trim();
    const parsed = parseMusicPrompt(text);
    const mode: GenerationMode = overrideMode ?? parsed.mode ?? 'melody';

    const nextBpm = parsed.bpm ?? (parsed.famousSong ? parsed.famousSong.bpm : bpm);
    const nextRoot = parsed.rootPc ?? (parsed.famousSong ? parsed.famousSong.rootPc : rootPc);
    const nextScale = parsed.scaleId ?? (parsed.famousSong ? parsed.famousSong.scaleId : scaleId);

    setBpm(nextBpm);
    setRootPc(nextRoot);
    setScaleId(nextScale);

    // Apply requested or song-default instrument cleanly
    if (parsed.programs || parsed.famousSong) {
      setTracks((prev) => ({
        melody: {
          ...prev.melody,
          program:
            parsed.programs?.melody ??
            (mode === 'melody' && parsed.famousSong ? parsed.famousSong.program : prev.melody.program),
        },
        bass: { ...prev.bass, program: parsed.programs?.bass ?? prev.bass.program },
        voice: { ...prev.voice, program: parsed.programs?.voice ?? prev.voice.program },
      }));
    }

    pushHistory(notes);
    const currentMelody = notes.filter((n) => n.track === 'melody');
    const seed = Date.now() & 0xfffff;

    // 1) Famous Song exact monophonic hit!
    if (mode === 'melody' && parsed.famousSong) {
      const mel = renderFamousMelody(parsed.famousSong, nextRoot, totalSteps);
      const bas = matchBassToMelody({
        melody: mel,
        rootPc: nextRoot,
        scaleId: nextScale,
        totalSteps,
        seed,
        style: parsed.style,
      });
      setNotes([...mel, ...bas]);
      setTitle(parsed.famousSong.title);
      flashToast(`★ ${parsed.famousSong.shortLabel} (${NOTE_NAMES[nextRoot]})`);
      return;
    }

    // 2) WebLLM Local AI (when loaded) for open-ended songs, styles, bass, voice, variations
    if (engineStatus === 'ready') {
      setEngineStatus('generating');
      try {
        const llmRes = await composeWithWebLLM({
          prompt: text || `${NOTE_NAMES[nextRoot]} ${SCALES[nextScale].label}`,
          mode,
          rootPc: nextRoot,
          scaleId: nextScale,
          bpm: nextBpm,
          totalSteps,
          existingMelody: currentMelody,
        });

        setEngineStatus('ready');

        if (llmRes && llmRes.notes.length >= 4) {
          if (llmRes.bpm && !parsed.bpm) setBpm(llmRes.bpm);
          if (mode === 'melody') {
            const bas = matchBassToMelody({
              melody: llmRes.notes,
              rootPc: nextRoot,
              scaleId: nextScale,
              totalSteps,
              seed,
              style: parsed.style,
            });
            setNotes([...llmRes.notes, ...bas]);
            if (llmRes.title) setTitle(llmRes.title);
          } else if (mode === 'match_bass') {
            setNotes([...notes.filter((n) => n.track !== 'bass'), ...llmRes.notes]);
          } else if (mode === 'match_voice') {
            setNotes([...notes.filter((n) => n.track !== 'voice'), ...llmRes.notes]);
          } else {
            setNotes([...notes.filter((n) => n.track !== 'melody'), ...llmRes.notes]);
          }
          flashToast(`AI·ABC · ${llmRes.title ?? mode.toUpperCase()} (${llmRes.notes.length}N)`);
          return;
        }
        flashToast('AI ABC VIDE → FALLBACK MONO');
      } catch (err) {
        setEngineStatus('ready');
        console.warn('[WebLLM] fallback to structured mono engine:', err);
        flashToast('AI ERR → FALLBACK MONO');
      }
    }

    // 3) Clean Structured Monophonic Engine (instant, musical, never chaotic!)
    if (mode === 'melody') {
      const mel = composeStructuredMelody({
        rootPc: nextRoot,
        scaleId: nextScale,
        totalSteps,
        seed,
        style: parsed.style,
      });
      const bas = matchBassToMelody({
        melody: mel,
        rootPc: nextRoot,
        scaleId: nextScale,
        totalSteps,
        seed: seed + 3,
        style: parsed.style,
      });
      setNotes([...mel, ...bas]);
      setTitle(text ? text.slice(0, 26) : `${NOTE_NAMES[nextRoot]} ${SCALES[nextScale].shortLabel}`);
      flashToast(`MONO ${NOTE_NAMES[nextRoot]} ${SCALES[nextScale].shortLabel}`);
    } else if (mode === 'match_bass') {
      const mel =
        currentMelody.length > 0
          ? currentMelody
          : composeStructuredMelody({ rootPc: nextRoot, scaleId: nextScale, totalSteps, seed });
      const bas = matchBassToMelody({
        melody: mel,
        rootPc: nextRoot,
        scaleId: nextScale,
        totalSteps,
        seed,
        style: parsed.style,
      });
      setNotes([...notes.filter((n) => n.track !== 'bass' && n.track !== 'melody'), ...mel, ...bas]);
      flashToast('BASS MATCHED');
    } else if (mode === 'match_voice') {
      const mel =
        currentMelody.length > 0
          ? currentMelody
          : composeStructuredMelody({ rootPc: nextRoot, scaleId: nextScale, totalSteps, seed });
      const vox = matchVoiceToMelody({
        melody: mel,
        rootPc: nextRoot,
        scaleId: nextScale,
        totalSteps,
        seed,
      });
      setNotes([...notes.filter((n) => n.track !== 'voice' && n.track !== 'melody'), ...mel, ...vox]);
      flashToast('VOICE MATCHED');
    } else {
      variationCounterRef.current += 1;
      const vari = createMusicalVariation({
        melody: currentMelody,
        rootPc: nextRoot,
        scaleId: nextScale,
        totalSteps,
        seed: variationCounterRef.current,
      });
      setNotes([...notes.filter((n) => n.track !== 'melody'), ...vari]);
      flashToast(`VARIATION #${variationCounterRef.current}`);
    }
  };

  const handleSetCellNote = (role: TrackRole, step: number, pitch: number, durationSteps = 2) => {
    pushHistory(notes);
    setNotes((prev) => {
      const others = prev.filter((n) => n.track !== role);
      const lane = prev.filter((n) => n.track === role && n.step !== step);
      lane.push({
        id: createNoteId(role.slice(0, 3)),
        track: role,
        channel: tracks[role].channel,
        pitch,
        velocity: 102,
        step,
        durationSteps: Math.min(totalSteps - step, durationSteps),
      });
      return [...others, ...enforceMonophonic(lane, totalSteps, role === 'bass' ? 'lowest' : 'highest')];
    });
  };

  const handleDeleteCellNote = (role: TrackRole, step: number) => {
    pushHistory(notes);
    setNotes((prev) => prev.filter((n) => !(n.track === role && n.step === step)));
  };

  const handleTransposeCell = (role: TrackRole, step: number, delta: number) => {
    setNotes((prev) =>
      prev.map((n) => {
        if (n.track === role && n.step === step) {
          const p = Math.max(12, Math.min(115, n.pitch + delta));
          synthEngine.auditionNote(role, p, n.velocity);
          return { ...n, pitch: p };
        }
        return n;
      })
    );
  };

  const handleResizeCellDuration = (role: TrackRole, step: number, delta: number) => {
    setNotes((prev) => {
      const others = prev.filter((n) => n.track !== role);
      const lane = prev
        .filter((n) => n.track === role)
        .map((n) =>
          n.step === step
            ? { ...n, durationSteps: Math.max(1, Math.min(totalSteps - n.step, n.durationSteps + delta)) }
            : n
        );
      return [...others, ...enforceMonophonic(lane, totalSteps, role === 'bass' ? 'lowest' : 'highest')];
    });
  };

  const handleClearCache = async () => {
    await clearBrowserModelCache();
    setLoadedModelId(null);
    setEngineStatus('unloaded');
    setLoadProgress(0);
    setStatusText('Cache vidé · Prêt à charger un modèle');
    flashToast('CACHE VIDÉ');
  };

  const handleChangeTotalSteps = (nextSteps: number) => {
    setTotalSteps(nextSteps);
    setNotes((prev) => {
      if (nextSteps < totalSteps) {
        return prev
          .filter((n) => n.step < nextSteps)
          .map((n) => ({ ...n, durationSteps: Math.min(nextSteps - n.step, n.durationSteps) }));
      }
      return prev;
    });
    flashToast(`LEN ${nextSteps} ROWS (${nextSteps / 16} BARS)`);
  };

  const handleImportMidi = async (file: File) => {
    try {
      const imported = importMidiFromBuffer(await file.arrayBuffer(), Math.max(128, totalSteps));
      pushHistory(notes);
      setBpm(Math.max(60, Math.min(220, imported.bpm)));
      setTotalSteps(imported.totalSteps);
      setNotes(imported.notes);
      setTitle(file.name.replace(/\.(mid|midi)$/i, ''));
      flashToast(`MONO IMP · ${imported.notes.length} NOTES`);
    } catch {
      flashToast('ERR .MID');
    }
  };

  const downloadBlob = (blob: Blob, name: string) => {
    const u = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = u;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(u);
  };

  const loadedModelLabel =
    WEBLLM_PRESETS.find((p) => p.id === loadedModelId)?.label.replace('Qwen2.5 ', 'Q') ?? null;

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-black">
      <FT2TopDeck
        title={title}
        bpm={bpm}
        onChangeBpm={setBpm}
        totalSteps={totalSteps}
        onChangeTotalSteps={handleChangeTotalSteps}
        rootPc={rootPc}
        onShiftRoot={handleShiftRoot}
        scaleId={scaleId}
        onCycleScale={() => {
          const i = SCALE_LIST.indexOf(scaleId);
          setScaleId(SCALE_LIST[(i + 1) % SCALE_LIST.length]);
        }}
        tracks={tracks}
        selectedRole={selectedRole}
        onSelectRole={setSelectedRole}
        onUpdateTrack={(role, patch) =>
          setTracks((prev) => ({ ...prev, [role]: { ...prev[role], ...patch } }))
        }
        isPlaying={isPlaying}
        onPlay={handlePlay}
        onStop={handleStop}
        onOpenVault={() => setVaultOpen(true)}
        onImportMidi={handleImportMidi}
        onExportMidi={() => {
          const bytes = exportNotesToMidiBytes(notes, bpm, tracks);
          downloadBlob(
            new Blob([bytes.buffer as ArrayBuffer], { type: 'audio/midi' }),
            `khaos_${NOTE_NAMES[rootPc].replace('#', 's')}_${bpm}.mid`
          );
          flashToast('SAVED .MID');
        }}
        onExportCSV={() => {
          const csv = exportTrackerTable(notes, totalSteps, tracks, bpm, ',');
          downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `khaos_${bpm}.csv`);
          flashToast('SAVED .CSV');
        }}
        onUndo={() =>
          setHistory((prev) => {
            if (!prev.length) return prev;
            setNotes(prev[prev.length - 1]);
            return prev.slice(0, -1);
          })
        }
        canUndo={history.length > 0}
        onClearAll={() => {
          pushHistory(notes);
          setNotes([]);
        }}
        viewMode={viewMode}
        onCycleViewMode={() =>
          setViewMode((v) =>
            v === 'tracker' ? 'pianoroll' : v === 'pianoroll' ? 'raw' : 'tracker'
          )
        }
        engineStatus={engineStatus}
        loadedModelLabel={loadedModelLabel}
      />

      <PromptBar
        prompt={prompt}
        onChangePrompt={setPrompt}
        onRun={handleRun}
        engineStatus={engineStatus}
      />

      <TrackerGrid
        view={viewMode}
        notes={notes}
        totalSteps={totalSteps}
        bpm={bpm}
        rootPc={rootPc}
        scaleId={scaleId}
        tracks={tracks}
        currentStep={currentStep}
        isPlaying={isPlaying}
        selectedRole={selectedRole}
        onSelectRole={setSelectedRole}
        onSetCellNote={handleSetCellNote}
        onDeleteCellNote={handleDeleteCellNote}
        onTransposeCell={handleTransposeCell}
        onResizeCellDuration={handleResizeCellDuration}
      />

      {toast && (
        <div className="fixed bottom-9 right-3 z-40 ft-panel px-2.5 py-1 text-[11px] font-bold text-[#ccff00] shadow-lg">
          {toast}
        </div>
      )}

      <ModelVaultPanel
        open={vaultOpen}
        onClose={() => setVaultOpen(false)}
        status={engineStatus}
        statusText={statusText}
        progress={loadProgress}
        loadedModelId={loadedModelId}
        onLoadModel={handleLoadModel}
        onClearCache={handleClearCache}
      />
    </div>
  );
}

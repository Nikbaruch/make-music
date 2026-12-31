import * as Tone from 'tone';
import { findInstrumentPreset } from './musicTheory';
import type { NoteEvent, TrackConfig, TrackRole } from './types';

function midiToFreq(pitch: number): number {
  return Tone.Frequency(pitch, 'midi').toFrequency();
}

export class ChaosSynthEngine {
  private initialized = false;
  private isPlaying = false;
  private repeatEventId: number | null = null;
  private currentStep = 0;

  private masterLimiter!: Tone.Limiter;
  private reverb!: Tone.Reverb;
  private waveformAnalyser!: Tone.Analyser;

  private melodySynth!: Tone.PolySynth<Tone.Synth>;
  private melodyFilter!: Tone.Filter;
  private melodyGain!: Tone.Volume;

  private bassSynth!: Tone.PolySynth<Tone.MonoSynth>;
  private bassFilter!: Tone.Filter;
  private bassGain!: Tone.Volume;

  private voiceSynth!: Tone.PolySynth<Tone.AMSynth>;
  private voiceChorus!: Tone.Chorus;
  private voiceGain!: Tone.Volume;

  private notesRef: NoteEvent[] = [];
  private totalStepsRef = 64;
  private onStepCallback: ((step: number) => void) | null = null;

  private activePrograms: Record<TrackRole, number> = {
    melody: -1,
    bass: -1,
    voice: -1,
  };

  async ensureStarted(): Promise<void> {
    await Tone.start();
    if (this.initialized) return;

    this.waveformAnalyser = new Tone.Analyser('waveform', 128);
    this.masterLimiter = new Tone.Limiter(-1).connect(this.waveformAnalyser);
    this.waveformAnalyser.toDestination();

    this.reverb = new Tone.Reverb({ decay: 1.8, wet: 0.2 }).connect(this.masterLimiter);

    // Melody
    this.melodyGain = new Tone.Volume(-4).connect(this.reverb);
    this.melodyFilter = new Tone.Filter({ type: 'lowpass', frequency: 4200, Q: 2 }).connect(
      this.melodyGain
    );
    this.melodySynth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'fatsawtooth', count: 2, spread: 14 },
      envelope: { attack: 0.006, decay: 0.16, sustain: 0.45, release: 0.18 },
    }).connect(this.melodyFilter);
    this.melodySynth.maxPolyphony = 4;

    // Bass
    this.bassGain = new Tone.Volume(-3).connect(this.masterLimiter);
    this.bassFilter = new Tone.Filter({ type: 'lowpass', frequency: 800, Q: 3.5 }).connect(
      this.bassGain
    );
    this.bassSynth = new Tone.PolySynth(Tone.MonoSynth, {
      oscillator: { type: 'sawtooth' },
      envelope: { attack: 0.005, decay: 0.2, sustain: 0.5, release: 0.12 },
      filterEnvelope: {
        attack: 0.006,
        decay: 0.16,
        sustain: 0.28,
        release: 0.15,
        baseFrequency: 110,
        octaves: 3,
      },
    }).connect(this.bassFilter);
    this.bassSynth.maxPolyphony = 2;

    // Voice / Harmony
    this.voiceGain = new Tone.Volume(-7).connect(this.reverb);
    this.voiceChorus = new Tone.Chorus({ frequency: 2, delayTime: 3.2, depth: 0.45, wet: 0.4 })
      .start()
      .connect(this.voiceGain);
    this.voiceSynth = new Tone.PolySynth(Tone.AMSynth, {
      harmonicity: 2,
      oscillator: { type: 'triangle' },
      modulation: { type: 'sine' },
      envelope: { attack: 0.06, decay: 0.28, sustain: 0.7, release: 0.45 },
    }).connect(this.voiceChorus);
    this.voiceSynth.maxPolyphony = 4;

    this.initialized = true;
  }

  updateState(
    notes: NoteEvent[],
    tracks: Record<TrackRole, TrackConfig>,
    bpm: number,
    totalSteps: number
  ) {
    this.notesRef = notes;
    this.totalStepsRef = totalSteps;
    if (!this.initialized) return;

    Tone.getTransport().bpm.rampTo(Math.max(50, Math.min(240, bpm)), 0.05);

    const anySolo = Object.values(tracks).some((t) => t.solo);
    const shouldSound = (role: TrackRole) => {
      const t = tracks[role];
      if (!t.enabled) return false;
      return anySolo ? t.solo : !t.muted;
    };

    this.melodyGain.volume.value = shouldSound('melody') ? tracks.melody.volume : -Infinity;
    this.bassGain.volume.value = shouldSound('bass') ? tracks.bass.volume : -Infinity;
    this.voiceGain.volume.value = shouldSound('voice') ? tracks.voice.volume : -Infinity;

    this.applyPatches(tracks);
  }

  private applyPatches(tracks: Record<TrackRole, TrackConfig>) {
    if (this.activePrograms.melody !== tracks.melody.program) {
      this.activePrograms.melody = tracks.melody.program;
      const preset = findInstrumentPreset(tracks.melody.program, 'melody');
      if (preset.synthVoice === 'squareLead') {
        this.melodySynth.set({
          oscillator: { type: 'square' },
          envelope: { attack: 0.004, decay: 0.12, sustain: 0.42, release: 0.1 },
        });
        this.melodyFilter.frequency.value = 3400;
      } else if (preset.synthVoice === 'piano') {
        this.melodySynth.set({
          oscillator: { type: 'triangle' },
          envelope: { attack: 0.004, decay: 0.42, sustain: 0.18, release: 0.35 },
        });
        this.melodyFilter.frequency.value = 5400;
      } else if (preset.synthVoice === 'pluck') {
        this.melodySynth.set({
          oscillator: { type: 'sawtooth' },
          envelope: { attack: 0.002, decay: 0.16, sustain: 0.08, release: 0.2 },
        });
        this.melodyFilter.frequency.value = 3000;
      } else if (preset.synthVoice === 'fmLead') {
        this.melodySynth.set({
          oscillator: { type: 'fmsawtooth', modulationIndex: 3.5 },
          envelope: { attack: 0.006, decay: 0.18, sustain: 0.46, release: 0.2 },
        });
        this.melodyFilter.frequency.value = 4600;
      } else {
        this.melodySynth.set({
          oscillator: { type: 'fatsawtooth', count: 2, spread: 14 },
          envelope: { attack: 0.006, decay: 0.16, sustain: 0.45, release: 0.18 },
        });
        this.melodyFilter.frequency.value = 4200;
      }
    }

    if (this.activePrograms.bass !== tracks.bass.program) {
      this.activePrograms.bass = tracks.bass.program;
      const preset = findInstrumentPreset(tracks.bass.program, 'bass');
      if (preset.synthVoice === 'subBass') {
        this.bassSynth.set({
          oscillator: { type: 'triangle' },
          filterEnvelope: { baseFrequency: 70, octaves: 1.8 },
        });
        this.bassFilter.frequency.value = 440;
      } else if (preset.synthVoice === 'fmBass') {
        this.bassSynth.set({
          oscillator: { type: 'square' },
          filterEnvelope: { baseFrequency: 130, octaves: 2.4 },
        });
        this.bassFilter.frequency.value = 920;
      } else {
        this.bassSynth.set({
          oscillator: { type: 'sawtooth' },
          filterEnvelope: { baseFrequency: 110, octaves: 3.2 },
        });
        this.bassFilter.frequency.value = 840;
      }
    }

    if (this.activePrograms.voice !== tracks.voice.program) {
      this.activePrograms.voice = tracks.voice.program;
      const preset = findInstrumentPreset(tracks.voice.program, 'voice');
      if (preset.synthVoice === 'brass') {
        this.voiceSynth.set({
          oscillator: { type: 'sawtooth' },
          envelope: { attack: 0.03, decay: 0.18, sustain: 0.65, release: 0.25 },
        });
      } else if (preset.synthVoice === 'strings') {
        this.voiceSynth.set({
          oscillator: { type: 'fatsawtooth', count: 2, spread: 12 },
          envelope: { attack: 0.12, decay: 0.28, sustain: 0.75, release: 0.6 },
        });
      } else {
        this.voiceSynth.set({
          oscillator: { type: 'triangle' },
          envelope: { attack: 0.06, decay: 0.28, sustain: 0.7, release: 0.45 },
        });
      }
    }
  }

  private triggerNote(note: NoteEvent, time: number, bpm: number) {
    const vel = Math.max(0.15, Math.min(1, note.velocity / 127));
    const durSec = Math.max(0.05, (note.durationSteps * 60) / bpm / 4 * 0.92);
    const freq = midiToFreq(note.pitch);

    if (note.track === 'melody') {
      this.melodySynth.triggerAttackRelease(freq, durSec, time, vel);
    } else if (note.track === 'bass') {
      this.bassSynth.triggerAttackRelease(freq, durSec, time, vel);
    } else {
      this.voiceSynth.triggerAttackRelease(freq, durSec, time, vel * 0.85);
    }
  }

  async auditionNote(role: TrackRole, pitch: number, velocity = 100) {
    await this.ensureStarted();
    this.triggerNote(
      {
        id: 'aud',
        track: role,
        channel: role === 'melody' ? 0 : role === 'bass' ? 1 : 2,
        pitch,
        velocity,
        step: 0,
        durationSteps: role === 'voice' ? 4 : 2,
      },
      Tone.now(),
      Tone.getTransport().bpm.value || 120
    );
  }

  async start(onStep: (step: number) => void) {
    await this.ensureStarted();
    this.stop();
    this.onStepCallback = onStep;
    this.currentStep = 0;
    this.isPlaying = true;

    const transport = Tone.getTransport();
    this.repeatEventId = transport.scheduleRepeat((time) => {
      const step = this.currentStep;
      const bpm = transport.bpm.value || 120;
      for (const note of this.notesRef) {
        if (note.step === step) this.triggerNote(note, time, bpm);
      }
      Tone.getDraw().schedule(() => {
        if (this.isPlaying && this.onStepCallback) this.onStepCallback(step);
      }, time);
      this.currentStep = (step + 1) % this.totalStepsRef;
    }, '16n');

    transport.start('+0.02');
  }

  stop() {
    this.isPlaying = false;
    const transport = Tone.getTransport();
    if (this.repeatEventId !== null) {
      transport.clear(this.repeatEventId);
      this.repeatEventId = null;
    }
    transport.stop();
    transport.position = 0;
    this.currentStep = 0;

    if (this.initialized) {
      try {
        this.melodySynth.releaseAll();
        this.bassSynth.releaseAll();
        this.voiceSynth.releaseAll();
      } catch {
        // ignore
      }
    }
  }

  getWaveform(): Float32Array {
    if (!this.initialized) return new Float32Array(128);
    return this.waveformAnalyser.getValue() as Float32Array;
  }
}

export const synthEngine = new ChaosSynthEngine();

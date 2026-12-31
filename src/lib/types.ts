export type TrackRole = 'melody' | 'bass' | 'voice';

export type ScaleId =
  | 'minor'
  | 'major'
  | 'dorian'
  | 'phrygian'
  | 'harmonicMinor'
  | 'lydian'
  | 'pentMinor'
  | 'pentMajor';

export type GenerationMode = 'melody' | 'match_bass' | 'match_voice' | 'variation';

export type EngineStatus = 'unloaded' | 'loading' | 'ready' | 'generating' | 'error';

export interface NoteEvent {
  id: string;
  track: TrackRole;
  channel: number;
  pitch: number; // MIDI 0..127
  velocity: number; // 1..127
  step: number; // 16th-note index 0..totalSteps-1
  durationSteps: number; // >= 1
}

export interface TrackConfig {
  role: TrackRole;
  label: string;
  shortLabel: string;
  channel: number;
  program: number; // GM 0..127
  color: string;
  muted: boolean;
  solo: boolean;
  volume: number; // dB
  enabled: boolean;
}

export interface LLMModelPreset {
  id: string;
  label: string;
  size: string;
  tag: string;
}

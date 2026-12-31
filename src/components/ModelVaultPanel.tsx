import React from 'react';
import { isWebGPUAvailable, WEBLLM_PRESETS } from '../lib/webllmClient';
import type { EngineStatus } from '../lib/types';

interface ModelVaultPanelProps {
  open: boolean;
  onClose: () => void;
  status: EngineStatus;
  statusText: string;
  progress: number;
  loadedModelId: string | null;
  onLoadModel: (modelId: string) => void;
}

export const ModelVaultPanel: React.FC<ModelVaultPanelProps> = ({
  open,
  onClose,
  status,
  statusText,
  progress,
  loadedModelId,
  onLoadModel,
}) => {
  if (!open) return null;
  const webgpu = isWebGPUAvailable();
  const isLoading = status === 'loading';

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3">
      <div className="w-full max-w-md ft-panel p-2 space-y-2 text-[11px]">
        <div className="flex items-center justify-between ft-well px-2 py-1">
          <span className="font-pixel text-xs text-[#ccff00]">WEBLLM // LOCAL AI</span>
          <button onClick={onClose} className="ft-btn w-6 h-5 text-[10px] font-bold">
            X
          </button>
        </div>

        <div className="ft-well px-2 py-1.5 space-y-1">
          <div className="text-[10px] text-[#dce7ff] truncate">
            {webgpu ? statusText : 'WebGPU requis (Chrome / Edge)'}
          </div>
          {isLoading && (
            <div className="w-full h-2.5 bg-[#121824] border border-[#4e658f]">
              <div
                className="h-full bg-[#ccff00] transition-all duration-150"
                style={{ width: `${Math.max(4, progress)}%` }}
              />
            </div>
          )}
        </div>

        <div className="space-y-1">
          {WEBLLM_PRESETS.map((preset) => {
            const active = loadedModelId === preset.id && status === 'ready';
            return (
              <div
                key={preset.id}
                className="ft-well px-2 py-1.5 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <span className="font-bold text-white">{preset.label}</span>{' '}
                  <span className="text-[#ffe94a]">[{preset.size}]</span>{' '}
                  <span className="text-[#00f0ff] text-[9px]">{preset.tag}</span>
                </div>
                <button
                  disabled={isLoading || !webgpu}
                  onClick={() => onLoadModel(preset.id)}
                  className={`ft-btn px-2.5 h-6 text-[10px] font-bold uppercase ${
                    active ? 'ft-btn-cyan ft-btn-down' : 'ft-btn-lime'
                  }`}
                >
                  {active ? 'READY' : 'LOAD'}
                </button>
              </div>
            );
          })}
        </div>

        <div className="text-[9px] text-[#8fa7d4] px-1">
          0 clé API · Cache local navigateur · Thèmes connus + import .MID dispo sans téléchargement.
        </div>
      </div>
    </div>
  );
};

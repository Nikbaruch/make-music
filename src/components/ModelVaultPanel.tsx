import React, { useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_OPENROUTER_URL,
  fetchLiveOpenRouterModels,
  getStorageUsageBytes,
  type LiveOpenRouterModel,
  LOCAL_OLLAMA_URL,
  OPENROUTER_PRESETS,
  type OpenRouterConfig,
  testOpenRouterConnection,
} from '../lib/openRouterClient';

interface ModelVaultPanelProps {
  open: boolean;
  onClose: () => void;
  config: OpenRouterConfig;
  onSaveConfig: (cfg: OpenRouterConfig) => void;
  onClearCache: () => Promise<void>;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(2)} Go`;
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)} Mo`;
  return `${Math.round(bytes / 1024)} Ko`;
}

export const ModelVaultPanel: React.FC<ModelVaultPanelProps> = ({
  open,
  onClose,
  config,
  onSaveConfig,
  onClearCache,
}) => {
  const [apiKey, setApiKey] = useState(config.apiKey);
  const [model, setModel] = useState(config.model);
  const [baseUrl, setBaseUrl] = useState(config.baseUrl);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testMsg, setTestMsg] = useState<string | null>(null);
  const [usageBytes, setUsageBytes] = useState(0);
  const [clearing, setClearing] = useState(false);
  const [liveModels, setLiveModels] = useState<LiveOpenRouterModel[]>([]);
  const [filter, setFilter] = useState('');

  useEffect(() => {
    if (!open) return;
    setApiKey(config.apiKey);
    setModel(config.model);
    setBaseUrl(config.baseUrl);
    setTestMsg(null);
    setFilter('');
    getStorageUsageBytes().then(setUsageBytes);
    if (liveModels.length === 0) {
      fetchLiveOpenRouterModels()
        .then(setLiveModels)
        .catch(() => {});
    }
  }, [open, config, liveModels.length]);

  const filteredLive = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return [];
    return liveModels
      .filter((m) => m.id.toLowerCase().includes(q) || m.name.toLowerCase().includes(q))
      .slice(0, 8);
  }, [filter, liveModels]);

  if (!open) return null;

  const isLocal = baseUrl.includes('localhost') || baseUrl.includes('127.0.0.1');

  const handleSave = () => {
    onSaveConfig({
      apiKey: apiKey.trim(),
      model: model.trim() || OPENROUTER_PRESETS[0].id,
      baseUrl: baseUrl.trim() || DEFAULT_OPENROUTER_URL,
    });
    onClose();
  };

  const handleTest = async () => {
    const nextCfg: OpenRouterConfig = {
      apiKey: apiKey.trim(),
      model: model.trim() || OPENROUTER_PRESETS[0].id,
      baseUrl: baseUrl.trim() || DEFAULT_OPENROUTER_URL,
    };
    onSaveConfig(nextCfg);
    setTesting(true);
    setTestMsg('Test en cours...');
    try {
      const ok = await testOpenRouterConnection(nextCfg);
      setTestMsg(`✓ ${ok}`);
    } catch (err) {
      setTestMsg(`✗ ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setTesting(false);
    }
  };

  const handleClear = async () => {
    setClearing(true);
    try {
      await onClearCache();
      setUsageBytes(await getStorageUsageBytes());
    } finally {
      setClearing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3">
      <div className="w-full max-w-lg ft-panel p-2 space-y-2 text-[11px] max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between ft-well px-2 py-1">
          <span className="font-pixel text-xs text-[#ccff00]">OPENROUTER // AI CONFIG</span>
          <button onClick={onClose} className="ft-btn w-6 h-5 text-[10px] font-bold">
            X
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={() => {
              setBaseUrl(DEFAULT_OPENROUTER_URL);
              if (!model.includes('/')) setModel(OPENROUTER_PRESETS[0].id);
            }}
            className={`ft-btn flex-1 h-6 text-[10px] font-bold uppercase ${
              !isLocal ? 'ft-btn-lime ft-btn-down' : ''
            }`}
          >
            OPENROUTER API
          </button>
          <button
            onClick={() => {
              setBaseUrl(LOCAL_OLLAMA_URL);
              setModel('chatmusician');
            }}
            className={`ft-btn flex-1 h-6 text-[10px] font-bold uppercase ${
              isLocal ? 'ft-btn-cyan ft-btn-down' : ''
            }`}
          >
            OLLAMA / LOCAL
          </button>
        </div>

        {!isLocal && (
          <div className="ft-well p-2 space-y-1">
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-[#ccff00] font-bold">CLÉ API OPENROUTER</span>
              <span className="text-[#7c94bf]">localStorage uniquement</span>
            </div>
            <div className="flex items-center gap-1">
              <input
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="sk-or-v1-..."
                className="flex-1 bg-[#0a0f18] border border-[#3a4d70] px-2 py-1 text-xs text-[#f2ffdb] font-bold focus:outline-none focus:border-[#ccff00] select-text"
              />
              <button
                type="button"
                onClick={() => setShowKey((s) => !s)}
                className="ft-btn px-2 h-7 text-[10px] font-bold"
              >
                {showKey ? 'HIDE' : 'SHOW'}
              </button>
            </div>
          </div>
        )}

        <div className="ft-well p-2 space-y-1.5">
          <div className="flex items-center justify-between text-[10px]">
            <span className="text-[#00f0ff] font-bold">MODÈLE ACTIF</span>
            {liveModels.length > 0 && !isLocal && (
              <span className="text-[#7c94bf]">{liveModels.length} modèles live</span>
            )}
          </div>

          {!isLocal && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1">
              {OPENROUTER_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setModel(p.id)}
                  className={`ft-btn px-1.5 py-1 text-[10px] font-bold flex flex-col items-start ${
                    model === p.id ? 'ft-btn-cyan ft-btn-down' : ''
                  }`}
                >
                  <span className="truncate w-full text-left">{p.label}</span>
                  <span className="text-[8px] opacity-80">{p.tag}</span>
                </button>
              ))}
            </div>
          )}

          <input
            type="text"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            placeholder="ex: anthropic/claude-sonnet-5.6"
            className="w-full bg-[#0a0f18] border border-[#3a4d70] px-2 py-1 text-xs text-[#ffe94a] font-bold focus:outline-none focus:border-[#00f0ff] select-text"
          />

          {/* Live OpenRouter Search */}
          {!isLocal && liveModels.length > 0 && (
            <div className="space-y-1">
              <input
                type="text"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Rechercher un autre modèle live (claude, gemini, gpt, free...)"
                className="w-full bg-[#060910] border border-[#2a3854] px-2 py-1 text-[10px] text-[#cfe0ff] focus:outline-none focus:border-[#ccff00] select-text"
              />
              {filteredLive.length > 0 && (
                <div className="max-h-32 overflow-y-auto border border-[#2c3b59] bg-black divide-y divide-[#172033]">
                  {filteredLive.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setModel(m.id);
                        setFilter('');
                      }}
                      className="w-full px-2 py-1 text-left text-[10px] hover:bg-[#1f2c47] flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="text-[#dce7ff] truncate">{m.id}</span>
                      <span className="text-[#ffe94a] shrink-0">{m.priceLabel}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {isLocal && (
            <input
              type="text"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="http://localhost:11434/v1"
              className="w-full bg-[#0a0f18] border border-[#3a4d70] px-2 py-1 text-[10px] text-[#9eb6e0] focus:outline-none select-text"
            />
          )}
        </div>

        {testMsg && (
          <div
            className={`ft-well px-2 py-1 text-[10px] font-bold break-words ${
              testMsg.startsWith('✓') ? 'text-[#ccff00]' : 'text-[#ff5c93]'
            }`}
          >
            {testMsg}
          </div>
        )}

        <div className="flex items-center justify-between gap-1.5">
          <button
            type="button"
            disabled={testing}
            onClick={handleTest}
            className="ft-btn px-3 h-7 text-[10px] font-bold uppercase text-[#00f0ff]"
          >
            {testing ? '...' : 'TEST API'}
          </button>

          <button
            type="button"
            onClick={handleSave}
            className="ft-btn ft-btn-lime px-4 h-7 text-[11px] font-pixel font-bold uppercase"
          >
            SAVE ✓
          </button>
        </div>

        {usageBytes > 100_000 && (
          <div className="ft-well px-2 py-1 flex items-center justify-between gap-2">
            <span className="text-[10px] text-[#9eb6e0]">
              ANCIEN CACHE LOCAL: <strong className="text-[#ffe94a]">{formatBytes(usageBytes)}</strong>
            </span>
            <button
              type="button"
              disabled={clearing}
              onClick={handleClear}
              className="ft-btn ft-btn-magenta px-2 h-5 text-[9px] font-bold uppercase"
            >
              {clearing ? '...' : 'CLR CACHE'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

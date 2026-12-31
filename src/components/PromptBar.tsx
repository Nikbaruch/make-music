import React, { useMemo } from 'react';
import { FAMOUS_MELODIES } from '../lib/famousMelodies';
import { parseMusicPrompt } from '../lib/promptParser';
import type { EngineStatus, GenerationMode } from '../lib/types';

interface PromptBarProps {
  prompt: string;
  onChangePrompt: (v: string) => void;
  onRun: (mode?: GenerationMode, overridePrompt?: string) => void;
  engineStatus: EngineStatus;
}

const FEATURED_THEMES = FAMOUS_MELODIES.slice(0, 10);

export const PromptBar: React.FC<PromptBarProps> = ({
  prompt,
  onChangePrompt,
  onRun,
  engineStatus,
}) => {
  const parsed = useMemo(() => parseMusicPrompt(prompt), [prompt]);
  const isGenerating = engineStatus === 'generating';

  return (
    <div className="ft-panel px-2 py-2 shrink-0 border-t-2 border-b-2 border-[#ccff00]/80 space-y-1.5">
      {/* Main Hero Prompt Row */}
      <div className="flex flex-wrap items-center gap-1.5">
        <div className="flex-1 min-w-[260px] flex items-center gap-2 ft-well px-2.5 py-1.5 border-[#ccff00]/70 focus-within:border-[#ccff00]">
          <span className="font-pixel text-xs text-[#ccff00] shrink-0">&gt;_</span>
          <input
            type="text"
            value={prompt}
            onChange={(e) => onChangePrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !isGenerating) {
                e.preventDefault();
                onRun();
              }
            }}
            placeholder="Demande une musique connue ou un style (ex: Tetris, Stranger Things, Lettre à Élise en Do, Bach 140 bpm...)"
            className="flex-1 min-w-0 bg-transparent text-[#f5ffe4] placeholder:text-[#5d7196] text-xs sm:text-[13px] font-bold focus:outline-none select-text"
          />

          {parsed.tags.length > 0 && (
            <div className="hidden md:flex items-center gap-1 shrink-0">
              {parsed.tags.map((tag) => (
                <span
                  key={tag}
                  className={`px-1.5 py-0.5 text-[9px] font-bold border ${
                    tag.startsWith('★')
                      ? 'bg-[#ccff00] text-black border-[#ccff00]'
                      : 'bg-[#00f0ff]/15 text-[#00f0ff] border-[#00f0ff]/50'
                  }`}
                >
                  {tag}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* 4 Simple Clear Action Buttons: GEN · BASS · VOX · VAR */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            disabled={isGenerating}
            onClick={() => onRun('melody')}
            className="ft-btn ft-btn-lime h-9 px-4 text-xs font-pixel font-bold uppercase"
          >
            {isGenerating ? '...' : 'GEN ▶'}
          </button>
          <button
            disabled={isGenerating}
            onClick={() => onRun('match_bass')}
            className="ft-btn ft-btn-magenta h-9 px-3 text-[11px] font-bold uppercase"
          >
            BASS
          </button>
          <button
            disabled={isGenerating}
            onClick={() => onRun('match_voice')}
            className="ft-btn ft-btn-cyan h-9 px-3 text-[11px] font-bold uppercase"
          >
            VOX
          </button>
          <button
            disabled={isGenerating}
            onClick={() => onRun('variation')}
            className="ft-btn ft-btn-amber h-9 px-3 text-[11px] font-bold uppercase"
          >
            VAR
          </button>
        </div>
      </div>

      {/* 1-Click Famous Themes Strip */}
      <div className="flex items-center gap-1 overflow-x-auto">
        <span className="text-[9px] text-[#8ba5d6] font-bold mr-0.5 shrink-0">THÈMES:</span>
        {FEATURED_THEMES.map((song) => (
          <button
            key={song.id}
            disabled={isGenerating}
            onClick={() => {
              onChangePrompt(song.title);
              onRun('melody', song.title);
            }}
            className="ft-btn px-2 h-5 text-[9px] font-bold uppercase shrink-0"
          >
            {song.shortLabel}
          </button>
        ))}
      </div>
    </div>
  );
};

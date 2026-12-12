import React from 'react';
import { Loader2, Sparkles } from 'lucide-react';

interface ThinkingIndicatorProps {
  isLight?: boolean;
}

/**
 * Lightweight, high-performance thinking indicator with minimal animation overhead.
 * Avoids interval re-renders, heavy canvas blurs, and continuous shimmer effects.
 */
export const ThinkingIndicator: React.FC<ThinkingIndicatorProps> = ({ isLight = false }) => {
  return (
    <div className="flex w-full justify-start animate-in fade-in duration-150">
      <div
        className={`rounded-2xl px-4 py-2.5 text-sm flex items-center gap-2.5 border transition-colors shadow-xs select-none ${
          isLight
            ? 'bg-white border-slate-200/90 text-slate-700 shadow-slate-200/50'
            : 'bg-[#10162b] border-white/[0.12] text-neutral-200 shadow-black/30'
        }`}
      >
        <Loader2
          className={`w-4 h-4 animate-spin shrink-0 ${
            isLight ? 'text-blue-700' : 'text-cyan-400'
          }`}
        />
        <span
          className={`text-sm font-medium tracking-wide ${
            isLight ? 'text-blue-800' : 'text-cyan-300'
          }`}
        >
          Crimson is formulating answer...
        </span>
        <Sparkles
          className={`w-3 h-3 opacity-60 shrink-0 ${
            isLight ? 'text-blue-700' : 'text-cyan-400'
          }`}
        />
      </div>
    </div>
  );
};

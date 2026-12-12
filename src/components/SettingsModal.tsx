import React from 'react';
import { X, Sun, Moon, Trash2, History } from 'lucide-react';
import { ThemeMode } from '../types/assistant';

import { LUA_LOGO_URL } from '../constants/assets';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  theme: ThemeMode;
  onToggleTheme: (newTheme: ThemeMode) => void;
  onClearChat?: () => void;
  onOpenHistory?: () => void;
  onOpenExport?: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  theme,
  onToggleTheme,
  onClearChat,
  onOpenHistory,
  onOpenExport,
}) => {
  if (!isOpen) return null;

  const isLight = theme === 'light';

  return (
    <div className="fixed top-0 right-0 bottom-0 left-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 sm:backdrop-blur-sm">
      <div
        className={`relative w-full max-w-xs max-h-[90vh] overflow-y-auto scroll-touch rounded-2xl p-4 sm:p-5 border shadow-2xl transition-all ${
          isLight
            ? 'bg-white text-slate-800 border-slate-200 shadow-slate-300/50'
            : 'bg-black text-white border-neutral-800 shadow-black'
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-lg p-0.5 bg-white border border-slate-200 shadow-sm overflow-hidden flex items-center justify-center">
              <img src={LUA_LOGO_URL} alt="Lua" className="w-full h-full object-contain" />
            </div>
            <span className="text-sm font-bold tracking-wide">Settings</span>
          </div>
          <button
            onClick={onClose}
            className={`p-1.5 rounded-lg transition-colors ${
              isLight ? 'hover:bg-slate-100 text-slate-500' : 'hover:bg-neutral-900 text-neutral-400'
            }`}
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 1. Theme Toggle: 2 Themes with Apple Glass Texture in Both */}
        <div className="mb-4">
          <label className={`text-xs font-medium block mb-2 ${isLight ? 'text-slate-500' : 'text-neutral-400'}`}>
            Theme Appearance (Frosted Apple Glass)
          </label>
          <div
            className={`p-1 rounded-xl flex items-center gap-1 border ${
              isLight ? 'bg-slate-100 border-slate-200' : 'bg-neutral-950 border-neutral-800'
            }`}
          >
            <button
              onClick={() => onToggleTheme('celestial')}
              className={`flex-1 py-2 px-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                theme === 'celestial'
                  ? 'bg-neutral-900 text-white font-semibold shadow-sm border border-cyan-500/40'
                  : 'text-neutral-400 hover:text-white'
              }`}
              title="Celestial Dark Mode (Frosted Glass)"
            >
              <Moon className="w-3.5 h-3.5 text-cyan-400" />
              <span>Celestial Dark</span>
            </button>
            <button
              onClick={() => onToggleTheme('light')}
              className={`flex-1 py-2 px-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                theme === 'light'
                  ? 'bg-white text-slate-900 shadow-sm font-semibold border border-amber-500/30'
                  : 'text-neutral-400 hover:text-white'
              }`}
              title="Daylight Light Mode (Frosted Glass)"
            >
              <Sun className="w-3.5 h-3.5 text-amber-500" />
              <span>Daylight Light</span>
            </button>
          </div>
        </div>

        {/* 2. Chat History (if user is authenticated) */}
        {onOpenHistory && (
          <div className="pt-3 border-t border-inherit/20 mb-3">
            <button
              onClick={() => {
                onClose();
                onOpenHistory();
              }}
              className={`w-full py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-between transition-all cursor-pointer border ${
                isLight
                  ? 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200'
                  : 'bg-neutral-900/80 hover:bg-neutral-800 text-neutral-200 border-neutral-800'
              }`}
            >
              <div className="flex items-center gap-2">
                <History className={`w-3.5 h-3.5 ${isLight ? 'text-blue-700' : 'text-cyan-400'}`} />
                <span>Chat History & Sessions</span>
              </div>
              <span className={`text-[10px] font-mono ${isLight ? 'text-blue-700 font-semibold' : 'text-cyan-500'}`}>Open →</span>
            </button>
          </div>
        )}

        {/* 3. Export Conversation */}
        {onOpenExport && (
          <div className="pt-2 border-t border-inherit/20 mb-2">
            <button
              onClick={() => {
                onClose();
                onOpenExport();
              }}
              className={`w-full py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-between transition-all cursor-pointer border ${
                isLight
                  ? 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200'
                  : 'bg-neutral-900/80 hover:bg-neutral-800 text-neutral-200 border-neutral-800'
              }`}
            >
              <span>Export Conversation</span>
              <span className={`text-[10px] font-mono ${isLight ? 'text-blue-900 font-semibold' : 'text-cyan-400'}`}>Export →</span>
            </button>
          </div>
        )}

        {/* 4. Clear Chat */}
        {onClearChat && (
          <div className="pt-2 border-t border-inherit/20">
            <button
              onClick={() => {
                onClearChat();
                onClose();
              }}
              className="w-full py-2 px-3 rounded-xl text-xs font-medium flex items-center justify-center gap-2 text-rose-400 hover:text-rose-300 hover:bg-rose-950/40 transition-colors cursor-pointer border border-transparent hover:border-rose-900/50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Current Chat</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

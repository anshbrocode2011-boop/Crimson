import React, { useState } from 'react';
import { triggerHaptic } from '../utils/haptics';
import { copyTextToClipboard } from '../utils/compat';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
}

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  messages: Message[];
  isLight: boolean;
  username?: string;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  onClose,
  messages,
  isLight,
  username = 'User',
}) => {
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const buildTranscript = (): string => {
    let transcript = `# Crimson AI Conversation Transcript\n`;
    transcript += `*Exported on ${new Date().toLocaleString()}*\n\n`;
    transcript += `---\n\n`;

    for (const msg of messages) {
      const author = msg.role === 'user' ? username : 'Crimson Assistant';
      const time = new Date(msg.timestamp).toLocaleTimeString();
      transcript += `### ${author} • ${time}\n\n${msg.content.trim()}\n\n---\n\n`;
    }

    return transcript;
  };

  const handleCopy = () => {
    const text = buildTranscript();
    void copyTextToClipboard(text).then((ok) => {
      if (ok) {
        setCopied(true);
        triggerHaptic('tap');
        setTimeout(() => setCopied(false), 2000);
      }
    });
  };

  const handleDownload = (format: 'md' | 'txt') => {
    const text = buildTranscript();
    const mime = format === 'md' ? 'text/markdown' : 'text/plain';
    const blob = new Blob([text], { type: `${mime};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `crimson-transcript-${Date.now()}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
    triggerHaptic('switch');
    onClose();
  };

  return (
    <div className="fixed top-0 right-0 bottom-0 left-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 sm:backdrop-blur-sm">
      <div
        className={`w-full max-w-md max-h-[90vh] overflow-y-auto scroll-touch rounded-2xl p-4 sm:p-6 border shadow-2xl transition-all ${
          isLight
            ? 'bg-white text-slate-800 border-slate-200 shadow-slate-300'
            : 'bg-neutral-950 text-white border-white/[0.18] shadow-2xl'
        }`}
      >
        <div className="flex items-center justify-between pb-3 border-b border-inherit/20 mb-4">
          <div>
            <h3 className={`text-base sm:text-lg font-bold tracking-tight ${
              isLight ? 'text-blue-950' : 'text-neutral-100'
            }`}>
              Export Conversation
            </h3>
            <p className="text-[11px] opacity-70 mt-0.5">
              {messages.length} messages in current thread
            </p>
          </div>
          <button
            onClick={onClose}
            className={`text-xs font-semibold px-2 py-1 rounded-md transition-colors cursor-pointer ${
              isLight ? 'hover:bg-slate-100 text-slate-500' : 'hover:bg-white/10 text-neutral-400'
            }`}
          >
            Close
          </button>
        </div>

        <div className="space-y-2.5 my-3">
          <button
            type="button"
            onClick={handleCopy}
            className={`w-full py-2.5 px-4 rounded-xl text-xs sm:text-sm font-semibold transition-all flex items-center justify-between border cursor-pointer active:scale-98 ${
              copied
                ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                : isLight
                ? 'bg-white hover:bg-slate-50 text-blue-950 border-slate-200 hover:border-blue-900 shadow-xs'
                : 'bg-white/[0.06] hover:bg-white/[0.12] text-white border-white/[0.14] hover:border-cyan-400/50'
            }`}
          >
            <span>Copy Complete Markdown</span>
            <span className="text-[11px] font-mono opacity-80">
              {copied ? 'Copied to Clipboard!' : 'Clipboard'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleDownload('md')}
            className={`w-full py-2.5 px-4 rounded-xl text-xs sm:text-sm font-semibold transition-all flex items-center justify-between border cursor-pointer active:scale-98 ${
              isLight
                ? 'bg-white hover:bg-slate-50 text-blue-950 border-slate-200 hover:border-blue-900 shadow-xs'
                : 'bg-white/[0.06] hover:bg-white/[0.12] text-white border-white/[0.14] hover:border-cyan-400/50'
            }`}
          >
            <span>Download Markdown File</span>
            <span className="text-[11px] font-mono opacity-80">.md format</span>
          </button>

          <button
            type="button"
            onClick={() => handleDownload('txt')}
            className={`w-full py-2.5 px-4 rounded-xl text-xs sm:text-sm font-semibold transition-all flex items-center justify-between border cursor-pointer active:scale-98 ${
              isLight
                ? 'bg-white hover:bg-slate-50 text-blue-950 border-slate-200 hover:border-blue-900 shadow-xs'
                : 'bg-white/[0.06] hover:bg-white/[0.12] text-white border-white/[0.14] hover:border-cyan-400/50'
            }`}
          >
            <span>Download Plain Text File</span>
            <span className="text-[11px] font-mono opacity-80">.txt format</span>
          </button>
        </div>

        <div className="pt-3 border-t border-inherit/15 flex items-center justify-end mt-4">
          <button
            type="button"
            onClick={onClose}
            className={`px-4 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition-colors ${
              isLight ? 'bg-slate-100 hover:bg-slate-200 text-slate-700' : 'bg-white/10 hover:bg-white/15 text-white'
            }`}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

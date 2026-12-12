import React, { useState } from 'react';
import { Plus, Trash2, MessageSquare, X, Clock, ChevronRight } from 'lucide-react';
import { triggerHaptic } from '../utils/haptics';
import { UniqueHistoryIcon } from './UniqueHistoryIcon';

export interface ChatSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messageCount: number;
  snippet: string;
}

interface ChatHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  sessions: ChatSession[];
  activeSessionId: string | null;
  onSelectSession: (sessionId: string) => void;
  onNewChat: () => void;
  onDeleteSession: (sessionId: string) => void;
  onClearAllSessions: () => void;
  isLight?: boolean;
}

export const ChatHistoryModal: React.FC<ChatHistoryModalProps> = ({
  isOpen,
  onClose,
  sessions,
  activeSessionId,
  onSelectSession,
  onNewChat,
  onDeleteSession,
  onClearAllSessions,
  isLight = false,
}) => {
  const [confirmClear, setConfirmClear] = useState(false);
  if (!isOpen) return null;

  const formatDate = (timestamp: number) => {
    const date = new Date(timestamp);
    const now = new Date();
    const isToday = date.toDateString() === now.toDateString();
    const isYesterday = new Date(now.setDate(now.getDate() - 1)).toDateString() === date.toDateString();

    if (isToday) {
      return `Today, ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    }
    if (isYesterday) {
      return `Yesterday, ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    }
    return date.toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  };

  return (
    <div className="fixed top-0 right-0 bottom-0 left-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-black/75 sm:backdrop-blur-sm">
      {/* Container Drawer Card */}
      <div
        className={`relative w-full max-w-md max-h-[88vh] rounded-2xl sm:rounded-3xl flex flex-col overflow-hidden shadow-2xl border transition-all ${
          isLight
            ? 'bg-white text-slate-800 border-slate-200 shadow-slate-300/60'
            : 'bg-[#0c0f17] text-neutral-200 border-neutral-800 shadow-black'
        }`}
      >
        {/* Header Bar */}
        <div
          className={`px-5 py-4 flex items-center justify-between border-b shrink-0 ${
            isLight ? 'bg-slate-50/80 border-slate-200' : 'bg-neutral-900/60 border-neutral-800'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div className={`p-2 rounded-xl ${isLight ? 'bg-blue-600/10 text-blue-700' : 'bg-cyan-500/10 text-cyan-400'}`}>
              <UniqueHistoryIcon className="w-4 h-4" isLight={isLight} />
            </div>
            <div>
              <h3 className="text-sm font-bold tracking-tight">Chat History</h3>
              <p className="text-[10px] text-neutral-400">
                {sessions.length} {sessions.length === 1 ? 'saved session' : 'saved sessions'}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className={`p-1.5 rounded-full transition-colors cursor-pointer ${
              isLight ? 'hover:bg-slate-200 text-slate-500' : 'hover:bg-neutral-800 text-neutral-400 hover:text-white'
            }`}
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Action: Start New Chat */}
        <div className="p-4 border-b border-inherit/10 shrink-0">
          <button
            onClick={() => {
              triggerHaptic('switch');
              onNewChat();
              onClose();
            }}
            className={`w-full py-2.5 px-4 rounded-2xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-98 ${
              isLight
                ? 'bg-blue-700 hover:bg-blue-800 text-white shadow-[0_0_15px_rgba(29,78,216,0.3)]'
                : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950 shadow-[0_0_15px_rgba(0,242,254,0.3)]'
            }`}
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>Start Fresh Conversation</span>
          </button>
        </div>

        {/* Sessions List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5 scrollbar-thin scrollbar-thumb-neutral-700 min-h-[160px]">
          {sessions.length === 0 ? (
            <div className="h-40 flex flex-col items-center justify-center text-center p-4">
              <MessageSquare className="w-8 h-8 text-neutral-500/40 mb-2" />
              <p className="text-xs font-medium text-neutral-400">No previous sessions yet</p>
              <p className="text-[10px] text-neutral-500 mt-1 max-w-xs">
                Your future conversations while logged in will automatically be saved and accessible here.
              </p>
            </div>
          ) : (
            sessions.map((session) => {
              const isActive = session.id === activeSessionId;
              return (
                <div
                  key={session.id}
                  onClick={() => {
                    triggerHaptic('tap');
                    onSelectSession(session.id);
                    onClose();
                  }}
                  className={`group relative p-3.5 rounded-2xl border transition-all cursor-pointer flex items-start justify-between gap-3 ${
                    isActive
                      ? isLight
                        ? 'bg-blue-50/90 border-blue-600/50 shadow-sm'
                        : 'bg-cyan-950/20 border-cyan-500/50 shadow-[0_0_15px_rgba(0,242,254,0.15)]'
                      : isLight
                      ? 'bg-slate-50/80 hover:bg-slate-100/90 border-slate-200/90'
                      : 'bg-neutral-900/50 hover:bg-neutral-900 border-neutral-800'
                  }`}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-semibold text-xs truncate max-w-[210px] sm:max-w-[260px]">
                        {session.title || 'Conversation'}
                      </span>
                      {isActive && (
                        <span className={`px-1.5 py-0.2 rounded-full text-[9px] font-mono font-medium ${
                          isLight ? 'bg-blue-600/15 text-blue-800' : 'bg-cyan-500/20 text-cyan-400'
                        }`}>
                          Active
                        </span>
                      )}
                    </div>

                    <p className="text-[11px] text-neutral-400 line-clamp-1 leading-normal mb-1.5">
                      {session.snippet || 'No messages'}
                    </p>

                    <div className="flex items-center gap-2.5 text-[10px] text-neutral-500 font-mono">
                      <span className="flex items-center gap-1">
                        <Clock className="w-2.5 h-2.5" />
                        {formatDate(session.updatedAt || session.createdAt)}
                      </span>
                      <span>•</span>
                      <span>{session.messageCount} msgs</span>
                    </div>
                  </div>

                  {/* Actions: Delete Button */}
                  <div className="flex items-center gap-1 shrink-0 pt-0.5">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        triggerHaptic('tap');
                        onDeleteSession(session.id);
                      }}
                      className="p-1.5 rounded-lg opacity-60 hover:opacity-100 hover:bg-rose-500/10 hover:text-rose-400 transition-all cursor-pointer"
                      title="Delete conversation"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                    <ChevronRight className="w-3.5 h-3.5 text-neutral-500 opacity-40 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer: Clear All History */}
        {sessions.length > 0 && (
          <div
            className={`p-3 border-t flex justify-between items-center text-[11px] shrink-0 ${
              isLight ? 'bg-slate-50 border-slate-200' : 'bg-neutral-900/50 border-neutral-800'
            }`}
          >
            <span className="text-neutral-500 text-[10px]">
              Chat history is saved locally for your account
            </span>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('switch');
                if (confirmClear) {
                  setConfirmClear(false);
                  onClearAllSessions();
                } else {
                  setConfirmClear(true);
                  setTimeout(() => setConfirmClear(false), 4000);
                }
              }}
              className={`px-2.5 py-1 rounded-lg transition-colors font-medium cursor-pointer shrink-0 whitespace-nowrap ${
                confirmClear
                  ? 'bg-rose-600 text-white'
                  : 'text-rose-400 hover:text-rose-300 hover:bg-rose-950/30'
              }`}
            >
              {confirmClear ? 'Confirm Clear' : 'Clear All'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

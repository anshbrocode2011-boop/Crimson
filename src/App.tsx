import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Settings, Send, RefreshCw, LogOut, User as UserIcon, LogIn, Paperclip, X, FileCode, Plus, MessageSquare, ChevronDown, Loader2 } from 'lucide-react';
import { LuaBall } from './components/LuaBall';
import { ParticleCanvas } from './components/ParticleCanvas';
import { SettingsModal } from './components/SettingsModal';
import { ChatMessage, MessageAttachment } from './components/ChatMessage';
import { AuthModal, AuthUser } from './components/AuthModal';
import { OnboardingModal, OnboardingAnswers } from './components/OnboardingModal';
import { ChatHistoryModal, ChatSession } from './components/ChatHistoryModal';
import { ThinkingIndicator } from './components/ThinkingIndicator';
import { UniqueHistoryIcon } from './components/UniqueHistoryIcon';
import { ExportModal } from './components/ExportModal';
import { LUA_LOGO_URL } from './constants/assets';
import { Sentiment, ThemeMode } from './types/assistant';
import { triggerHaptic } from './utils/haptics';
import { processSelectedFile } from './utils/fileOptimizer';
import { safeStorage, getSafeTimeZone } from './utils/compat';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sentiment?: Sentiment;
  timestamp: number;
  attachment?: MessageAttachment;
  durationMs?: number;
}

interface StoredSession extends ChatSession {
  messages: Message[];
}

export default function App() {
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState<boolean>(false);
  const [showOnboarding, setShowOnboarding] = useState<boolean>(false);
  const [theme, setTheme] = useState<ThemeMode>('celestial');
  const [sentiment, setSentiment] = useState<Sentiment>('idle');
  const [isThinking, setIsThinking] = useState<boolean>(false);
  const [isSpeakingAloud, setIsSpeakingAloud] = useState<boolean>(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [input, setInput] = useState<string>('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [latestAssistantId, setLatestAssistantId] = useState<string | null>(null);
  const [attachment, setAttachment] = useState<MessageAttachment | null>(null);
  const [isProcessingFile, setIsProcessingFile] = useState<boolean>(false);
  const [fileError, setFileError] = useState<string | null>(null);

  // Bookmarking & Saved Solutions
  const [bookmarkedIds, setBookmarkedIds] = useState<string[]>(() => {
    try {
      return JSON.parse(safeStorage.getItem('lua_bookmarks') || '[]');
    } catch {
      return [];
    }
  });
  const [showBookmarksOnly, setShowBookmarksOnly] = useState<boolean>(false);

  // Conversation Export Modal
  const [isExportModalOpen, setIsExportModalOpen] = useState<boolean>(false);

  // Multi-session history state for logged-in users
  const [sessions, setSessions] = useState<StoredSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);

  // Scroll tracking to prevent smooth auto-scroll from hijacking user scrolling
  const chatContainerRef = useRef<HTMLDivElement>(null);
  const userHasScrolledUpRef = useRef<boolean>(false);
  const [showScrollBottomBtn, setShowScrollBottomBtn] = useState<boolean>(false);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 1. Initial Load: check if user is already logged in, otherwise stay as guest
  useEffect(() => {
    safeStorage.removeItem('lua_offline_store');
    safeStorage.removeItem('lua_cache_v1');

    const savedTheme = safeStorage.getItem('lua_theme');
    if (savedTheme === 'light' || savedTheme === 'celestial') {
      setTheme(savedTheme);
    } else {
      setTheme('celestial');
    }

    const activeUserRaw = safeStorage.getItem('lua_active_user');
    if (activeUserRaw) {
      try {
        const parsed: AuthUser = JSON.parse(activeUserRaw);
        if (parsed && parsed.username) {
          setCurrentUser(parsed);
          loadUserSessions(parsed.id);
          return;
        }
      } catch {
        safeStorage.removeItem('lua_active_user');
      }
    }

    // Load guest chat / sessions if available
    const rawGuest = safeStorage.getItem('lua_sessions_guest');
    if (rawGuest) {
      try {
        const parsed: StoredSession[] = JSON.parse(rawGuest);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setSessions(parsed);
          setActiveSessionId(parsed[0].id);
          setMessages(parsed[0].messages || []);
          return;
        }
      } catch {}
    }

    const savedGuestChat = localStorage.getItem('lua_chat_guest');
    if (savedGuestChat) {
      try {
        const parsedMsgs: Message[] = JSON.parse(savedGuestChat);
        if (Array.isArray(parsedMsgs) && parsedMsgs.length > 0) {
          setMessages(parsedMsgs);
          const newSessId = `sess-${Date.now()}`;
          const initSess: StoredSession = {
            id: newSessId,
            title: parsedMsgs[0]?.content.slice(0, 36) || 'Conversation',
            createdAt: Date.now(),
            updatedAt: Date.now(),
            messageCount: parsedMsgs.length,
            snippet: parsedMsgs[parsedMsgs.length - 1]?.content.slice(0, 75) || '',
            messages: parsedMsgs,
          };
          setSessions([initSess]);
          setActiveSessionId(newSessId);
        }
      } catch {}
    }
  }, []);

  // Helper: load user sessions and active chat
  const loadUserSessions = (userId: string) => {
    try {
      const raw = localStorage.getItem(`lua_sessions_${userId}`);
      if (raw) {
        const parsedSessions: StoredSession[] = JSON.parse(raw);
        if (Array.isArray(parsedSessions) && parsedSessions.length > 0) {
          setSessions(parsedSessions);
          const first = parsedSessions[0];
          setActiveSessionId(first.id);
          setMessages(first.messages || []);
          return;
        }
      }
    } catch {}

    // Fallback: migrate existing flat chat to first session
    const legacyChatRaw = localStorage.getItem(`lua_chat_${userId}`);
    const legacyMsgs: Message[] = legacyChatRaw ? JSON.parse(legacyChatRaw) : [];
    const newSessionId = `sess-${Date.now()}`;
    const initialSession: StoredSession = {
      id: newSessionId,
      title: legacyMsgs[0]?.content.slice(0, 36) || 'Welcome Conversation',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      messageCount: legacyMsgs.length,
      snippet: legacyMsgs[legacyMsgs.length - 1]?.content.slice(0, 75) || 'Started chatting with Crimson',
      messages: legacyMsgs,
    };

    setSessions([initialSession]);
    setActiveSessionId(newSessionId);
    setMessages(legacyMsgs);
    localStorage.setItem(`lua_sessions_${userId}`, JSON.stringify([initialSession]));
  };

  // 2. Theme synchronization across html and body
  useEffect(() => {
    document.body.classList.remove('mode-light', 'mode-celestial', 'mode-glass');
    document.body.classList.add(`mode-${theme}`);
    document.documentElement.classList.remove('mode-light', 'mode-celestial', 'mode-glass');
    document.documentElement.classList.add(`mode-${theme}`);
    localStorage.setItem('lua_theme', theme);
  }, [theme]);

  // 2b. Dynamic SEO canonical, OpenGraph, Twitter image, and JSON-LD URL resolution
  useEffect(() => {
    try {
      const origin = window.location.origin;
      const canonicalUrl = origin + window.location.pathname;
      const absoluteLogo = `${origin}/assets/crimson_logo.jpg`;

      let canonicalEl = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
      if (!canonicalEl) {
        canonicalEl = document.createElement('link');
        canonicalEl.rel = 'canonical';
        document.head.appendChild(canonicalEl);
      }
      canonicalEl.href = canonicalUrl;

      const ogUrlEl = document.querySelector<HTMLMetaElement>('meta[property="og:url"]');
      if (ogUrlEl) ogUrlEl.content = canonicalUrl;

      const ogImgEl = document.querySelector<HTMLMetaElement>('meta[property="og:image"]');
      if (ogImgEl) ogImgEl.content = absoluteLogo;

      const twImgEl = document.querySelector<HTMLMetaElement>('meta[name="twitter:image"]');
      if (twImgEl) twImgEl.content = absoluteLogo;

      const jsonLdEl = document.getElementById('crimson-jsonld');
      if (jsonLdEl?.textContent) {
        const schema = JSON.parse(jsonLdEl.textContent);
        if (Array.isArray(schema['@graph'])) {
          for (const node of schema['@graph']) {
            if (node['@type'] === 'WebSite' || node['@type'] === 'WebApplication') {
              node.url = canonicalUrl;
            }
            if (node['@type'] === 'WebApplication') {
              node.image = absoluteLogo;
            }
          }
          jsonLdEl.textContent = JSON.stringify(schema);
        }
      }
    } catch {}

    // Silent keep-alive ping on mount and every 4 minutes while visible to keep server & TLS pool warm
    const pingServer = () => {
      if (document.visibilityState === 'hidden') return;
      void fetch('/api/ping', { method: 'GET', cache: 'no-store' }).catch(() => {});
    };
    pingServer();
    const keepAliveTimer = window.setInterval(pingServer, 4 * 60 * 1000);

    // Sync exact visible viewport height for older Android browsers (Chrome 68 / Samsung Internet 9) & soft keyboard
    let maxObservedHeight = window.innerHeight || 640;
    const syncViewportHeight = () => {
      const vv = window.visualViewport;
      const visibleHeight = Math.round(vv && vv.height ? vv.height : window.innerHeight || 640);
      if (visibleHeight > maxObservedHeight) {
        maxObservedHeight = visibleHeight;
      }
      document.documentElement.style.setProperty('--app-height', `${visibleHeight}px`);
      const isNarrow = (window.innerWidth || 360) <= 640;
      const keyboardLikelyOpen =
        isNarrow && (maxObservedHeight - visibleHeight > 120 || visibleHeight < 420);
      document.documentElement.classList.toggle('keyboard-open', keyboardLikelyOpen);
    };

    syncViewportHeight();
    window.addEventListener('resize', syncViewportHeight, { passive: true });
    window.addEventListener('orientationchange', syncViewportHeight, { passive: true });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', syncViewportHeight);
    }

    return () => {
      window.clearInterval(keepAliveTimer);
      window.removeEventListener('resize', syncViewportHeight);
      window.removeEventListener('orientationchange', syncViewportHeight);
      if (window.visualViewport) {
        window.visualViewport.removeEventListener('resize', syncViewportHeight);
      }
    };
  }, []);

  // 3. Save chat history and sync sessions (debounced so streaming chunks never block the main thread)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const sessionKey = currentUser ? `lua_sessions_${currentUser.id}` : 'lua_sessions_guest';
      const chatKey = currentUser ? `lua_chat_${currentUser.id}` : 'lua_chat_guest';
      try {
        localStorage.setItem(chatKey, JSON.stringify(messages));
      } catch {}

      if (activeSessionId) {
        setSessions((prevSessions) => {
          const index = prevSessions.findIndex((s) => s.id === activeSessionId);
          if (index === -1) {
            if (messages.length === 0) return prevSessions;
            const newSession: StoredSession = {
              id: activeSessionId,
              title: messages[0]?.content.slice(0, 36) || 'New Conversation',
              createdAt: Date.now(),
              updatedAt: Date.now(),
              messageCount: messages.length,
              snippet: messages[messages.length - 1]?.content.slice(0, 75) || '',
              messages,
            };
            const updated = [newSession, ...prevSessions];
            try {
              localStorage.setItem(sessionKey, JSON.stringify(updated));
            } catch {}
            return updated;
          }

          const existing = prevSessions[index];
          const updatedSession: StoredSession = {
            ...existing,
            title: messages[0]?.content.slice(0, 36) || existing.title,
            updatedAt: Date.now(),
            messageCount: messages.length,
            snippet: messages[messages.length - 1]?.content.slice(0, 75) || existing.snippet,
            messages,
          };

          const updated = [...prevSessions];
          updated[index] = updatedSession;
          updated.sort((a, b) => b.updatedAt - a.updatedAt);
          try {
            localStorage.setItem(sessionKey, JSON.stringify(updated));
          } catch {}
          return updated;
        });
      }
    }, 450);

    return () => clearTimeout(timer);
  }, [messages, currentUser, activeSessionId]);

  // 4. Intelligent Scroll Controller: Zero-jank scroll tracking & rAF-throttled visibility updates
  const scrollRafRef = useRef<number | null>(null);
  const showScrollBtnRef = useRef<boolean>(false);

  const scrollToBottom = (smooth = true) => {
    userHasScrolledUpRef.current = false;
    if (showScrollBtnRef.current) {
      showScrollBtnRef.current = false;
      setShowScrollBottomBtn(false);
    }
    const el = chatContainerRef.current;
    if (el) {
      if (smooth && typeof el.scrollTo === 'function') {
        try {
          el.scrollTo({
            top: el.scrollHeight,
            behavior: 'smooth',
          });
          return;
        } catch {
          // Older WebViews may throw on ScrollToOptions
        }
      }
      el.scrollTop = el.scrollHeight;
    }
  };

  const handleContainerScroll = useCallback(() => {
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const el = chatContainerRef.current;
      if (!el) return;
      const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
      if (el.scrollHeight > el.clientHeight + 60) {
        if (distanceFromBottom > 110) {
          userHasScrolledUpRef.current = true;
          if (!showScrollBtnRef.current) {
            showScrollBtnRef.current = true;
            setShowScrollBottomBtn(true);
          }
        } else if (distanceFromBottom <= 35) {
          userHasScrolledUpRef.current = false;
          if (showScrollBtnRef.current) {
            showScrollBtnRef.current = false;
            setShowScrollBottomBtn(false);
          }
        }
      } else {
        userHasScrolledUpRef.current = false;
        if (showScrollBtnRef.current) {
          showScrollBtnRef.current = false;
          setShowScrollBottomBtn(false);
        }
      }
    });
  }, []);

  useEffect(() => {
    if (!userHasScrolledUpRef.current) {
      scrollToBottom(false);
    }
  }, [messages.length, isThinking]);

  // When switching sessions or loading messages, always scroll down to the newest message
  useEffect(() => {
    if (messages.length > 0) {
      userHasScrolledUpRef.current = false;
      setShowScrollBottomBtn(false);
      const timer = setTimeout(() => {
        scrollToBottom(false);
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [activeSessionId]);

  // Handle Authentication (Login / Register)
  const handleAuthenticated = (user: AuthUser, isNewRegistration?: boolean) => {
    setCurrentUser(user);
    setIsAuthModalOpen(false);
    localStorage.setItem('lua_active_user', JSON.stringify(user));

    if (isNewRegistration) {
      setShowOnboarding(true);
    }

    loadUserSessions(user.id);
    setSentiment('happy');
    triggerHaptic('switch');
  };

  // Handle Onboarding Completion
  const handleOnboardingComplete = (answers: OnboardingAnswers) => {
    setShowOnboarding(false);
    if (answers.theme) {
      setTheme(answers.theme);
    }
    if (currentUser) {
      localStorage.setItem(`lua_onboarding_${currentUser.id}`, JSON.stringify(answers));
    }
    triggerHaptic('thinking');
    setSentiment('happy');
  };

  // Handle Logout (Returns to guest mode, chat stays usable)
  const handleLogout = () => {
    setCurrentUser(null);
    setShowOnboarding(false);
    setIsHistoryOpen(false);
    setActiveSessionId(null);
    localStorage.removeItem('lua_active_user');

    // Load guest history or empty
    const savedGuest = localStorage.getItem('lua_chat_guest');
    setMessages(savedGuest ? JSON.parse(savedGuest) : []);
    triggerHaptic('tap');
  };

  // Start a fresh conversation session
  const handleStartNewChat = () => {
    const newSessId = `sess-${Date.now()}`;
    setActiveSessionId(newSessId);
    setMessages([]);
    setLatestAssistantId(null);
    setSentiment('happy');
    triggerHaptic('switch');
  };

  // Switch to a past session from History
  const handleSelectSession = (sessionId: string) => {
    const found = sessions.find((s) => s.id === sessionId);
    if (found) {
      setActiveSessionId(found.id);
      setMessages(found.messages || []);
      setLatestAssistantId(null);
      setSentiment('happy');
      triggerHaptic('tap');
    }
  };

  // Delete an individual session
  const handleDeleteSession = (sessionId: string) => {
    const sessionKey = currentUser ? `lua_sessions_${currentUser.id}` : 'lua_sessions_guest';
    const remaining = sessions.filter((s) => s.id !== sessionId);
    setSessions(remaining);
    localStorage.setItem(sessionKey, JSON.stringify(remaining));

    if (sessionId === activeSessionId) {
      if (remaining.length > 0) {
        setActiveSessionId(remaining[0].id);
        setMessages(remaining[0].messages || []);
      } else {
        handleStartNewChat();
      }
    }
  };

  // Clear all saved sessions
  const handleClearAllSessions = () => {
    const sessionKey = currentUser ? `lua_sessions_${currentUser.id}` : 'lua_sessions_guest';
    setSessions([]);
    localStorage.removeItem(sessionKey);
    handleStartNewChat();
  };

  // Handle File & Image Attachments (seamlessly accepts 5MB+ photos with client optimization)
  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileError(null);
    setIsProcessingFile(true);

    try {
      const optimized = await processSelectedFile(file);
      setAttachment({
        name: optimized.name,
        mimeType: optimized.mimeType,
        data: optimized.data,
        previewUrl: optimized.previewUrl,
        size: optimized.size,
      });
      triggerHaptic('tap');
    } catch (err: any) {
      console.warn('File processing error:', err);
      setFileError(err?.message || 'Unable to attach this file. Please select a valid photo or document.');
      setTimeout(() => setFileError(null), 5000);
    } finally {
      setIsProcessingFile(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleRemoveAttachment = () => {
    setAttachment(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    triggerHaptic('tap');
  };

  // 5. Send message (usable by guests and authenticated users alike)
  const handleSendMessage = async (textToSend?: string) => {
    const query = (textToSend !== undefined ? textToSend : input).trim();
    const currentAttachment = attachment;
    if ((!query && !currentAttachment) || isThinking) return;

    const effectiveText = query || (currentAttachment ? `Attached: ${currentAttachment.name}` : '');

    setInput('');
    setAttachment(null);
    triggerHaptic('tap');

    // Ensure session ID exists for logged-in users
    if (currentUser && !activeSessionId) {
      setActiveSessionId(`sess-${Date.now()}`);
    }

    const userMsgId = `user-${Date.now()}`;
    const userMessage: Message = {
      id: userMsgId,
      role: 'user',
      content: effectiveText,
      timestamp: Date.now(),
      attachment: currentAttachment || undefined,
    };

    const newHistory = [...messages, userMessage];
    setMessages(newHistory);
    setLatestAssistantId(null);
    userHasScrolledUpRef.current = false;
    setShowScrollBottomBtn(false);
    setTimeout(() => scrollToBottom(false), 30);

    setIsThinking(true);
    setSentiment('thinking');
    triggerHaptic('thinking');

    const requestStartTime = Date.now();
    let measuredDurationMs = 0;

    try {
      const canStream =
        typeof ReadableStream !== 'undefined' && typeof TextDecoder !== 'undefined';

      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(canStream ? { Accept: 'text/event-stream' } : {}),
        },
        body: JSON.stringify({
          stream: canStream,
          message: effectiveText,
          clientTime: (() => {
            try {
              return new Date().toLocaleString('en-US', {
                weekday: 'long',
                year: 'numeric',
                month: 'long',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                timeZoneName: 'short',
              });
            } catch {
              return new Date().toString();
            }
          })(),
          clientTimeZone: getSafeTimeZone(),
          attachment: currentAttachment
            ? {
                name: currentAttachment.name,
                mimeType: currentAttachment.mimeType,
                data: currentAttachment.data,
                size: currentAttachment.size,
              }
            : undefined,
          messages: newHistory.map((m) => ({
            role: m.role,
            content: m.content,
          })),
        }),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const contentType = response.headers.get('content-type') || '';

      if (
        canStream &&
        contentType.includes('text/event-stream') &&
        response.body &&
        typeof response.body.getReader === 'function'
      ) {
        const assistantMsgId = `assistant-${Date.now()}`;
        let fullReply = '';
        let finalSentiment: Sentiment = 'happy';
        let messageAdded = false;

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let streamFlushRaf: number | null = null;

        const flushStreamFrame = () => {
          streamFlushRaf = null;
          if (!fullReply) return;
          if (!messageAdded) {
            messageAdded = true;
            setIsThinking(false);
            const newMsg: Message = {
              id: assistantMsgId,
              role: 'assistant',
              content: fullReply,
              sentiment: 'speaking',
              durationMs: measuredDurationMs || (Date.now() - requestStartTime),
              timestamp: Date.now(),
            };
            setMessages((prev) => [...prev, newMsg]);
            setLatestAssistantId(assistantMsgId);
          } else {
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantMsgId ? { ...m, content: fullReply } : m))
            );
          }
          if (!userHasScrolledUpRef.current && chatContainerRef.current) {
            chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
          }
        };

        const processSseLine = (rawLine: string) => {
          const trimmed = rawLine.trim();
          if (!trimmed.startsWith('data:')) return;
          const dataStr = trimmed.slice(5).trim();
          if (!dataStr) return;

          try {
            const parsed = JSON.parse(dataStr);
            if (parsed.chunk) {
              fullReply += parsed.chunk;
              if (streamFlushRaf === null) {
                streamFlushRaf = requestAnimationFrame(flushStreamFrame);
              }
            }
            if (parsed.done) {
              if (parsed.sentiment) {
                finalSentiment = parsed.sentiment as Sentiment;
              }
              if (parsed.durationMs) {
                measuredDurationMs = parsed.durationMs;
              }
            }
          } catch {}
        };

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            processSseLine(line);
          }
        }

        // Flush any trailing decoder bytes & buffered SSE line without trailing newline
        buffer += decoder.decode();
        if (buffer.trim()) {
          for (const rem of buffer.split('\n')) {
            processSseLine(rem);
          }
        }

        if (streamFlushRaf !== null) {
          cancelAnimationFrame(streamFlushRaf);
        }

        const finalDuration = measuredDurationMs || (Date.now() - requestStartTime);

        if (messageAdded) {
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantMsgId ? { ...m, content: fullReply, sentiment: finalSentiment, durationMs: finalDuration } : m))
          );
          setSentiment(finalSentiment);
          setIsThinking(false);
          triggerHaptic('switch');
        } else if (fullReply.trim()) {
          const assistantMessage: Message = {
            id: assistantMsgId,
            role: 'assistant',
            content: fullReply,
            sentiment: finalSentiment,
            durationMs: finalDuration,
            timestamp: Date.now(),
          };
          setMessages((prev) => [...prev, assistantMessage]);
          setLatestAssistantId(assistantMsgId);
          setSentiment(finalSentiment);
          setIsThinking(false);
          triggerHaptic('switch');
        } else {
          // Stream closed without text — automatically recover with a standard JSON request
          const retryRes = await fetch('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              message: effectiveText,
              messages: newHistory.map((m) => ({ role: m.role, content: m.content })),
            }),
          });
          const retryData = retryRes.ok ? await retryRes.json() : null;
          const fallbackText = retryData?.reply || 'I could not complete that response on the first try. Please send your question once more and I will answer right away.';
          const assistantMessage: Message = {
            id: assistantMsgId,
            role: 'assistant',
            content: fallbackText,
            sentiment: (retryData?.sentiment as Sentiment) || 'gentle',
            durationMs: retryData?.durationMs || (Date.now() - requestStartTime),
            timestamp: Date.now(),
          };
          setMessages((prev) => [...prev, assistantMessage]);
          setLatestAssistantId(assistantMsgId);
          setSentiment(assistantMessage.sentiment || 'gentle');
          setIsThinking(false);
        }

        if (!userHasScrolledUpRef.current && chatContainerRef.current) {
          requestAnimationFrame(() => {
            if (chatContainerRef.current) {
              chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
            }
          });
        }
      } else {
        const data = await response.json();
        const replyText = data.reply || "I am right here! How can I help you today?";
        const nextSentiment: Sentiment = data.sentiment || 'happy';
        const finalDuration = data.durationMs || (Date.now() - requestStartTime);

        const assistantMsgId = `assistant-${Date.now()}`;
        const assistantMessage: Message = {
          id: assistantMsgId,
          role: 'assistant',
          content: replyText,
          sentiment: nextSentiment,
          durationMs: finalDuration,
          timestamp: Date.now(),
        };

        setMessages((prev) => [...prev, assistantMessage]);
        setLatestAssistantId(assistantMsgId);
        setSentiment(nextSentiment);
        setIsThinking(false);
        triggerHaptic('switch');
      }
    } catch (err) {
      console.warn('Chat request error:', err);
      const assistantMsgId = `assistant-${Date.now()}`;
      const assistantMessage: Message = {
        id: assistantMsgId,
        role: 'assistant',
        content: `I encountered a momentary connection hiccup while generating your answer. Please tap send or ask again, and I will answer right away!`,
        sentiment: 'gentle',
        timestamp: Date.now(),
      };
      setMessages((prev) => [...prev, assistantMessage]);
      setLatestAssistantId(assistantMsgId);
      setSentiment('gentle');
    } finally {
      setIsThinking(false);
    }
  };

  // Playful reaction on tapping ball
  const handleBallClick = () => {
    triggerHaptic('tap');
    const sentiments: Sentiment[] = ['happy', 'curious', 'surprised', 'gentle', 'sleepy', 'idle'];
    const currentIndex = sentiments.indexOf(sentiment);
    const nextSentiment = sentiments[(currentIndex + 1) % sentiments.length];
    setSentiment(nextSentiment);
  };

  // Reset conversation in current session
  const handleClearChat = () => {
    setMessages([]);
    setLatestAssistantId(null);
    userHasScrolledUpRef.current = false;
    setShowScrollBottomBtn(false);

    if (currentUser) {
      localStorage.removeItem(`lua_chat_${currentUser.id}`);
    } else {
      localStorage.removeItem('lua_chat_guest');
    }

    if (activeSessionId) {
      const sessionKey = currentUser ? `lua_sessions_${currentUser.id}` : 'lua_sessions_guest';
      setSessions((prev) => {
        const remaining = prev.filter((s) => s.id !== activeSessionId);
        localStorage.setItem(sessionKey, JSON.stringify(remaining));
        return remaining;
      });
      setActiveSessionId(null);
    }

    setSentiment('happy');
    triggerHaptic('tap');
  };

  // Toggle bookmark for a message (stable callback for React.memo)
  const handleToggleBookmark = useCallback((id?: string) => {
    if (!id) return;
    setBookmarkedIds((prev) => {
      const updated = prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id];
      localStorage.setItem('lua_bookmarks', JSON.stringify(updated));
      return updated;
    });
    triggerHaptic('tap');
  }, []);

  const handleSpeechStateChange = useCallback((speaking: boolean) => {
    setIsSpeakingAloud(speaking);
  }, []);


  // Filter messages for saved bookmarks
  const displayedMessages = messages.filter((m) => {
    if (showBookmarksOnly && !bookmarkedIds.includes(m.id)) return false;
    return true;
  });

  const isLight = theme === 'light';

  const promptSuggestions = [
    'Solve quadratic equation: 2x^2 + 5x - 3 = 0',
    'Calculate derivative: d/dx (sin(x) * x^2)',
    'Write a clean Python script for data analysis',
    'Explain quantum computing simply',
  ];

  return (
    <div
      className={`relative w-full app-shell-height overflow-hidden flex flex-col items-center justify-between transition-colors duration-300 bg-transparent ${
        isLight ? 'text-slate-800' : 'text-white'
      }`}
    >
      {/* Background Star Particles Canvas */}
      <ParticleCanvas />

      {/* Ambient Lighting Mesh */}
      <div className="ambient-glow top-1/2 left-1/2 pointer-events-none" />

      {/* Top Header Bar - Compact Single-Row on Small Phones (J2 Core 320px/360px) to 56-inch Smart TV */}
      <header
        className="relative z-30 w-full max-w-6xl xl:max-w-7xl 2xl:max-w-[1600px] min-[1920px]:max-w-[1960px] min-[2560px]:max-w-[2360px] px-2 py-1.5 min-[380px]:px-3.5 sm:px-6 sm:py-3 min-[1920px]:px-10 min-[1920px]:py-4 flex items-center justify-between gap-1.5 sm:gap-2 border-0 bg-transparent transition-colors duration-200 shrink-0"
      >
        {/* Left Section: Brand + Quick History & New Chat */}
        <div className="flex items-center gap-1.5 min-[380px]:gap-2.5 sm:gap-3 min-w-0">
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <div className={`w-7 h-7 sm:w-8 sm:h-8 min-[1920px]:w-10 min-[1920px]:h-10 rounded-xl p-0.5 overflow-hidden flex items-center justify-center shrink-0 border transition-colors ${
              isLight
                ? 'bg-white border-slate-200/90 shadow-xs'
                : 'bg-[#10162b] border-white/[0.15] shadow-xs'
            }`}>
              <img src={LUA_LOGO_URL} alt="Crimson Logo" referrerPolicy="no-referrer" className="w-full h-full object-contain" />
            </div>
            <div className="flex flex-col text-left">
              <span className={`text-xs sm:text-sm min-[1920px]:text-base font-bold tracking-wider uppercase leading-tight whitespace-nowrap ${isLight ? 'text-slate-900' : 'text-neutral-100'}`}>
                Crimson
              </span>
              <span className={`hidden sm:block text-[9px] min-[1920px]:text-[11px] font-mono tracking-normal leading-none ${
                isLight ? 'text-blue-700 font-semibold' : 'text-cyan-400'
              }`}>
                Celestial AI
              </span>
            </div>
          </div>

          {/* Inline History & New Chat Buttons (Zero vertical bloat on J2 Core) */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('switch');
                setIsHistoryOpen(true);
              }}
              className={`relative w-8 h-8 sm:w-9 sm:h-9 min-[1920px]:w-11 min-[1920px]:h-11 rounded-xl flex items-center justify-center border transition-colors cursor-pointer active:scale-90 group ${
                isLight
                  ? 'bg-white hover:bg-slate-50 text-blue-800 border-slate-200/90 hover:border-blue-600/50'
                  : 'bg-[#10162b] hover:bg-[#182140] text-cyan-300 hover:text-white border-white/[0.15] hover:border-cyan-400/50'
              }`}
              title={`Chat History (${sessions.length} saved)`}
              aria-label="Chat History"
            >
              <UniqueHistoryIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 min-[1920px]:w-5 min-[1920px]:h-5 group-hover:-rotate-45 transition-transform duration-200 shrink-0" isLight={isLight} />
              {sessions.length > 0 && (
                <span
                  className={`absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full border ${
                    isLight
                      ? 'bg-blue-600 border-white'
                      : 'bg-cyan-400 border-[#0a0d1b]'
                  }`}
                  title={`${sessions.length} saved session${sessions.length > 1 ? 's' : ''}`}
                />
              )}
            </button>

            <button
              type="button"
              onClick={handleStartNewChat}
              className={`w-8 h-8 sm:w-9 sm:h-9 min-[1920px]:w-11 min-[1920px]:h-11 rounded-xl flex items-center justify-center border transition-colors cursor-pointer active:scale-90 group ${
                isLight
                  ? 'bg-white hover:bg-slate-50 text-slate-600 hover:text-blue-800 border-slate-200/90 hover:border-blue-600/40'
                  : 'bg-[#10162b] hover:bg-[#182140] text-slate-300 hover:text-white border-white/[0.12] hover:border-cyan-400/40'
              }`}
              title="Start New Chat"
              aria-label="New Chat"
            >
              <Plus className={`w-3.5 h-3.5 sm:w-4 sm:h-4 min-[1920px]:w-5 min-[1920px]:h-5 group-hover:rotate-90 transition-transform duration-200 shrink-0 ${isLight ? 'text-blue-700' : 'text-cyan-400'}`} />
            </button>
          </div>
        </div>

        {/* Right Section: Compact Mobile Companion Orb (400px+ during chat) + User / Auth + Settings */}
        <div className="flex items-center gap-1 min-[380px]:gap-1.5 sm:gap-2 min-[1920px]:gap-3 shrink-0">
          {/* Tablet / Large Phone Compact Crimson Orb docked cleanly in header (hidden below 400px so 320-360px J2 Core never overflows) */}
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleBallClick}
              title={`Tap Crimson (${isSpeakingAloud ? 'speaking' : isThinking ? 'thinking' : sentiment})`}
              aria-label="Morph Crimson Companion"
              className={`hidden min-[400px]:flex lg:hidden items-center gap-1 px-1.5 py-0.5 rounded-xl border transition-colors cursor-pointer active:scale-95 shrink-0 ${
                isThinking
                  ? isLight
                    ? 'border-blue-600 bg-blue-50 text-blue-900'
                    : 'border-cyan-400 bg-[#0d1c33] text-cyan-200'
                  : isLight
                  ? 'bg-white border-slate-200 text-slate-800'
                  : 'bg-[#10162b] border-white/[0.16] text-white'
              }`}
            >
              <div className="w-6 h-6 relative flex items-center justify-center overflow-hidden">
                <div className="mini-orb-scale">
                  <LuaBall
                    sentiment={sentiment}
                    isListening={false}
                    isSpeaking={isSpeakingAloud}
                    onBallClick={() => {}}
                    compact={true}
                  />
                </div>
              </div>
              <span className="hidden min-[440px]:inline text-[10px] font-medium capitalize pr-0.5 text-neutral-400">
                {isSpeakingAloud ? 'speaking' : sentiment}
              </span>
            </button>
          )}

          {currentUser ? (
            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('switch');
                  setIsHistoryOpen(true);
                }}
                className={`px-2 py-1.5 sm:px-3 sm:py-1.5 min-[1920px]:px-4 min-[1920px]:py-2 rounded-xl text-[11px] sm:text-xs min-[1920px]:text-sm font-semibold flex items-center gap-1 sm:gap-1.5 border transition-colors cursor-pointer active:scale-95 whitespace-nowrap ${
                  isLight
                    ? 'bg-white border-slate-200 text-slate-800 hover:border-blue-600/50'
                    : 'bg-[#10162b] border-white/[0.16] text-neutral-100 hover:border-cyan-500/50'
                }`}
                title="Click to view saved chat history & sessions"
                aria-label="User Account and Chat History"
              >
                <UserIcon className={`w-3.5 h-3.5 min-[1920px]:w-4 min-[1920px]:h-4 shrink-0 ${isLight ? 'text-blue-700' : 'text-cyan-400'}`} />
                <span className={`hidden min-[355px]:inline font-semibold truncate max-w-[52px] min-[380px]:max-w-[85px] sm:max-w-[130px] ${
                  isLight ? 'text-blue-800' : 'text-cyan-300'
                }`}>
                  {currentUser.username}
                </span>
                <span className={`hidden sm:inline text-[10px] min-[1920px]:text-xs font-mono tabular-nums opacity-75`}>
                  ({sessions.length})
                </span>
              </button>

              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearChat}
                  className={`hidden min-[420px]:flex p-2 min-[1920px]:p-2.5 rounded-xl transition-colors cursor-pointer active:scale-90 ${
                    isLight
                      ? 'hover:bg-slate-200 text-slate-600'
                      : 'hover:bg-neutral-900 text-neutral-400 hover:text-neutral-200'
                  }`}
                  title="Reset conversation"
                  aria-label="Reset conversation"
                >
                  <RefreshCw className="w-3.5 h-3.5 min-[1920px]:w-4 min-[1920px]:h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={handleLogout}
                className={`p-2 min-[1920px]:p-2.5 rounded-xl transition-colors cursor-pointer active:scale-90 ${
                  isLight
                    ? 'hover:bg-rose-100 text-rose-600'
                    : 'hover:bg-rose-950/40 text-neutral-400 hover:text-rose-400'
                }`}
                title="Sign Out"
                aria-label="Sign Out"
              >
                <LogOut className="w-3.5 h-3.5 min-[1920px]:w-4 min-[1920px]:h-4" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearChat}
                  className={`hidden min-[380px]:flex p-2 min-[1920px]:p-2.5 rounded-xl transition-colors cursor-pointer active:scale-90 ${
                    isLight
                      ? 'hover:bg-slate-200 text-slate-600'
                      : 'hover:bg-neutral-900 text-neutral-400 hover:text-neutral-200'
                  }`}
                  title="Reset conversation"
                  aria-label="Reset conversation"
                >
                  <RefreshCw className="w-3.5 h-3.5 min-[1920px]:w-4 min-[1920px]:h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  triggerHaptic('switch');
                  setIsAuthModalOpen(true);
                }}
                className={`px-2 py-1.5 min-[360px]:px-2.5 sm:px-3 sm:py-1.5 min-[1920px]:px-4 min-[1920px]:py-2 rounded-xl text-[11px] sm:text-xs min-[1920px]:text-sm font-bold flex items-center gap-1 sm:gap-1.5 transition-colors cursor-pointer shadow-sm active:scale-95 whitespace-nowrap ${
                  isLight
                    ? 'bg-slate-900 hover:bg-slate-800 text-white'
                    : 'bg-white hover:bg-neutral-100 text-slate-950'
                }`}
              >
                <LogIn className="w-3.5 h-3.5 min-[1920px]:w-4 min-[1920px]:h-4" />
                <span>Sign In</span>
              </button>
            </div>
          )}

          {/* Settings Modal Toggle */}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('switch');
              setIsSettingsOpen(true);
            }}
            className={`w-8 h-8 sm:w-9 sm:h-9 min-[1920px]:w-11 min-[1920px]:h-11 rounded-xl flex items-center justify-center transition-colors active:scale-95 cursor-pointer shrink-0 ${
              isLight
                ? 'bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 shadow-xs'
                : 'bg-[#10162b] hover:bg-[#182140] text-neutral-300 hover:text-white border border-white/[0.12] shadow-xs'
            }`}
            title="Settings"
            aria-label="Settings"
          >
            <Settings className="w-4 h-4 min-[1920px]:w-5 min-[1920px]:h-5 transition-transform duration-300 hover:rotate-90" />
          </button>
        </div>
      </header>

      {/* Main Responsive Interactive Stage: 320px J2 Core to 56-inch 4K Smart TV */}
      <main className="relative z-10 w-full max-w-6xl xl:max-w-7xl 2xl:max-w-[1600px] min-[1920px]:max-w-[1960px] min-[2560px]:max-w-[2360px] flex-1 min-h-0 overflow-hidden flex flex-col lg:flex-row items-stretch justify-center">
        {messages.length === 0 ? (
          /* Empty State: Centered Welcoming Atmosphere */
          <div className="h-full w-full overflow-y-auto px-2.5 sm:px-6 py-1.5 sm:py-4 custom-scrollbar scroll-touch flex flex-col">
            <div className="m-auto w-full max-w-xl 2xl:max-w-2xl min-[1920px]:max-w-3xl flex flex-col items-center justify-center text-center py-1 sm:py-4">
              {/* Centered Hero LuaBall using universal CSS transform (works on Chrome 68 / J2 Core to 56" TV) */}
              <div className="hero-orb-slot my-0.5 sm:my-2 cursor-pointer">
                <div className="hero-orb-inner">
                  <LuaBall
                    sentiment={sentiment}
                    isListening={false}
                    isSpeaking={isSpeakingAloud}
                    onBallClick={handleBallClick}
                  />
                </div>
              </div>

              <h1 className={`mt-1 text-base min-[360px]:text-lg min-[380px]:text-xl sm:text-2xl min-[1920px]:text-3xl min-[2560px]:text-4xl font-bold tracking-tight text-center ${isLight ? 'text-slate-900' : 'text-neutral-100'}`}>
                Welcome {currentUser ? currentUser.username : 'to Crimson'}
              </h1>
              <p className="mt-1 sm:mt-1.5 text-[12px] min-[380px]:text-sm sm:text-[15.5px] min-[1920px]:text-lg min-[2560px]:text-xl text-neutral-400 max-w-lg min-[1920px]:max-w-2xl leading-snug sm:leading-relaxed px-2 sm:px-4">
                Ask any question, solve step-by-step mathematics, explore complete code, attach images, or listen with natural read aloud.
              </p>

              {/* Prompt Suggestions Grid */}
              <div className="mt-3 sm:mt-5 grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3 min-[1920px]:gap-4 w-full px-0.5 sm:px-2">
                {promptSuggestions.map((promptText, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleSendMessage(promptText)}
                    className={`p-2.5 sm:p-4 min-[1920px]:p-5 rounded-xl sm:rounded-2xl text-left text-[12.5px] min-[380px]:text-sm sm:text-[15px] min-[1920px]:text-lg min-[2560px]:text-xl leading-snug transition-colors border cursor-pointer hover:shadow-md active:scale-98 ${
                      isLight
                        ? 'bg-white hover:bg-slate-50 border-slate-200/90 hover:border-blue-600 text-slate-700 shadow-xs'
                        : 'bg-[#10162b] hover:bg-[#161e38] border-white/[0.14] hover:border-cyan-400/50 text-slate-200 hover:text-white shadow-xs'
                    }`}
                  >
                    <span>{promptText}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          /* Active Conversation / Reading Mode: Expansive Screen Fulfillment for Phones, Monitors & 56" TVs */
          <div className="relative w-full h-full flex flex-col lg:flex-row items-stretch overflow-hidden">
            {/* Scrollable Conversation Stream */}
            <div
              ref={chatContainerRef}
              onScroll={handleContainerScroll}
              className="flex-1 min-w-0 min-h-0 h-full overflow-y-auto px-2 min-[380px]:px-3 sm:px-6 2xl:px-8 min-[1920px]:px-12 py-2.5 sm:py-3 space-y-3 sm:space-y-4 2xl:space-y-6 custom-scrollbar scroll-touch relative z-10"
            >
              <div className="w-full max-w-4xl xl:max-w-5xl 2xl:max-w-6xl min-[1920px]:max-w-[1440px] min-[2560px]:max-w-[1720px] mx-auto space-y-3 sm:space-y-4 2xl:space-y-6">

                {/* Filter Tabs: All vs Saved */}
                {messages.length > 0 && (
                  <div className="flex items-center justify-between pb-1 text-xs min-[1920px]:text-sm font-medium border-b border-inherit/15">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setShowBookmarksOnly(false)}
                        className={`px-3 py-1.5 min-[1920px]:px-4 min-[1920px]:py-2 rounded-lg text-xs min-[1920px]:text-sm font-semibold transition-colors cursor-pointer ${
                          !showBookmarksOnly
                            ? isLight
                              ? 'bg-blue-900 text-white shadow-xs'
                              : 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                            : isLight
                            ? 'text-slate-600 hover:text-slate-900'
                            : 'text-neutral-400 hover:text-white'
                        }`}
                      >
                        All ({messages.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowBookmarksOnly(true)}
                        className={`px-3 py-1.5 min-[1920px]:px-4 min-[1920px]:py-2 rounded-lg text-xs min-[1920px]:text-sm font-semibold transition-colors cursor-pointer ${
                          showBookmarksOnly
                            ? isLight
                              ? 'bg-blue-900 text-white shadow-xs'
                              : 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
                            : isLight
                            ? 'text-slate-600 hover:text-slate-900'
                            : 'text-neutral-400 hover:text-white'
                        }`}
                      >
                        Saved ({bookmarkedIds.length})
                      </button>
                    </div>
                  </div>
                )}

                {/* Empty State when Saved Filter yields no matches */}
                {showBookmarksOnly && displayedMessages.length === 0 ? (
                  <div className={`p-6 sm:p-8 rounded-2xl text-center border ${
                    isLight ? 'bg-white border-slate-200 text-slate-600' : 'bg-[#10162b] border-white/10 text-neutral-400'
                  }`}>
                    <p className="text-sm sm:text-base min-[1920px]:text-lg font-medium">No saved solutions yet.</p>
                    <p className="text-xs sm:text-sm min-[1920px]:text-base opacity-75 mt-1">Tap the "Save" button on any assistant answer to bookmark it here.</p>
                  </div>
                ) : (
                  displayedMessages.map((msg) => (
                    <ChatMessage
                      key={msg.id}
                      messageId={msg.id}
                      role={msg.role}
                      content={msg.content}
                      attachment={msg.attachment}
                      isLight={isLight}
                      themeMode={theme}
                      durationMs={msg.durationMs}
                      isBookmarked={bookmarkedIds.includes(msg.id)}
                      onToggleBookmark={handleToggleBookmark}
                      onSpeechStateChange={handleSpeechStateChange}
                    />
                  ))
                )}

                {/* Enhanced Animated Thinking Indicator */}
                {isThinking && (
                  <ThinkingIndicator isLight={isLight} />
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Floating Jump to Latest Button when User is Scrolled Up */}
              {showScrollBottomBtn && (
                <button
                  type="button"
                  onClick={() => scrollToBottom(true)}
                  className={`fixed bottom-24 right-4 sm:bottom-28 sm:right-8 lg:bottom-28 lg:right-[310px] xl:right-[350px] 2xl:right-[410px] min-[1920px]:right-[440px] z-30 px-3.5 py-2 min-[1920px]:px-5 min-[1920px]:py-3 rounded-full text-xs sm:text-sm min-[1920px]:text-base font-semibold flex items-center gap-1.5 shadow-lg border transition-colors cursor-pointer active:scale-95 ${
                    isLight
                      ? 'bg-white text-slate-800 border-slate-200/90 shadow-slate-300/60 hover:bg-slate-50'
                      : 'bg-neutral-900 text-cyan-200 border-cyan-500/30 shadow-[0_0_15px_rgba(0,242,254,0.25)] hover:bg-neutral-800'
                  }`}
                  title="Jump to latest message"
                >
                  <ChevronDown className={`w-4 h-4 min-[1920px]:w-5 min-[1920px]:h-5 ${isLight ? 'text-blue-700' : 'text-cyan-400'}`} />
                  <span>Latest</span>
                </button>
              )}
            </div>

            {/* Desktop & Smart TV Dedicated Companion Sidebar */}
            <aside
              className={`w-72 xl:w-80 2xl:w-96 min-[1920px]:w-[400px] min-[2560px]:w-[460px] shrink-0 h-full hidden lg:flex flex-col items-center justify-between p-4 2xl:p-6 border-l transition-colors duration-200 ${
                isLight
                  ? 'bg-white/95 border-slate-200/80 text-slate-800 shadow-sm'
                  : 'bg-[#090d1f]/95 border-white/[0.12] text-slate-100 shadow-[0_8px_32px_rgba(0,0,0,0.3)]'
              }`}
            >
              <div className="w-full flex flex-col items-center overflow-y-auto custom-scrollbar pr-0.5">
                {/* Companion Header */}
                <div className="w-full flex items-center justify-between pb-2 mb-2 border-b border-inherit/20 text-[11px] 2xl:text-xs min-[1920px]:text-sm text-neutral-400">
                  <span className={`font-semibold tracking-wider uppercase text-[10px] 2xl:text-[11px] min-[1920px]:text-xs ${
                    isLight ? 'text-blue-700' : 'text-cyan-400'
                  }`}>
                    Crimson Companion
                  </span>
                  <span className={`capitalize text-[10px] 2xl:text-[11px] min-[1920px]:text-xs font-mono ${
                    isLight ? 'text-blue-700' : 'text-cyan-300'
                  }`}>
                    {sentiment}
                  </span>
                </div>

                {/* LuaBall Alive & Floating */}
                <div className="my-1 scale-[0.62] xl:scale-[0.72] 2xl:scale-[0.88] min-[1920px]:scale-100 origin-center cursor-pointer transition-transform">
                  <LuaBall
                    sentiment={sentiment}
                    isListening={false}
                    isSpeaking={isSpeakingAloud}
                    onBallClick={handleBallClick}
                  />
                </div>

                {/* Live Companion Status */}
                <div
                  className={`mt-2 px-3 py-1.5 2xl:px-4 2xl:py-2 rounded-xl text-xs 2xl:text-sm min-[1920px]:text-base font-medium flex items-center gap-2 border shadow-xs ${
                    isLight
                      ? 'bg-white border-slate-200 text-slate-700'
                      : 'bg-[#10162b] border-white/[0.14] text-slate-200'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      isSpeakingAloud
                        ? isLight ? 'bg-blue-600 animate-bounce' : 'bg-cyan-400 animate-bounce'
                        : isThinking
                        ? 'bg-amber-400 animate-pulse'
                        : 'bg-emerald-400'
                    }`}
                  />
                  <span>
                    {isSpeakingAloud
                      ? 'Crimson is speaking...'
                      : isThinking
                      ? 'Crimson is solving...'
                      : 'Crimson is ready'}
                  </span>
                </div>

                {/* Interactive Mood Palette */}
                <div className="mt-4 w-full flex flex-col items-center gap-1.5">
                  <span className="text-[10px] 2xl:text-[11px] min-[1920px]:text-xs font-semibold text-neutral-400 uppercase tracking-wider">
                    Companion Mood
                  </span>
                  <div className="grid grid-cols-3 gap-1.5 w-full">
                    {(
                      [
                        { id: 'happy', label: 'Happy' },
                        { id: 'curious', label: 'Curious' },
                        { id: 'surprised', label: 'Surprised' },
                        { id: 'gentle', label: 'Gentle' },
                        { id: 'sleepy', label: 'Sleepy' },
                        { id: 'idle', label: 'Idle' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        onClick={() => {
                          setSentiment(m.id as Sentiment);
                          triggerHaptic('tap');
                        }}
                        className={`px-1.5 py-1.5 2xl:py-2 min-[1920px]:py-2.5 rounded-xl text-[11px] 2xl:text-xs min-[1920px]:text-sm font-medium transition-colors capitalize border flex items-center justify-center cursor-pointer active:scale-95 ${
                          sentiment === m.id
                            ? isLight
                              ? 'bg-blue-600/15 border-blue-600/40 text-blue-800 shadow-xs'
                              : 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300 shadow-xs'
                            : isLight
                            ? 'bg-white hover:bg-slate-50 border-slate-200 text-slate-600'
                            : 'bg-[#10162b] hover:bg-[#17203d] border-white/[0.12] text-slate-300 hover:text-white'
                        }`}
                        title={`Morph Crimson to ${m.label}`}
                      >
                        <span className="truncate">{m.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Dedicated Sidebar Chat Sessions Management */}
                {currentUser && (
                  <div className="mt-4 w-full flex flex-col gap-1.5 border-t border-inherit/20 pt-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] 2xl:text-[11px] min-[1920px]:text-xs font-semibold text-neutral-400 uppercase tracking-wider flex items-center gap-1.5">
                        <MessageSquare className={`w-3 h-3 ${isLight ? 'text-blue-700' : 'text-cyan-400'}`} />
                        Sessions ({sessions.length})
                      </span>
                      <button
                        onClick={handleStartNewChat}
                        className={`px-2 py-0.5 rounded-lg text-[10px] 2xl:text-[11px] min-[1920px]:text-xs font-semibold transition-colors flex items-center gap-1 cursor-pointer active:scale-95 ${
                          isLight
                            ? 'bg-blue-600/10 hover:bg-blue-600/20 text-blue-800 border border-blue-600/25'
                            : 'bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30'
                        }`}
                        title="Start Fresh Conversation"
                      >
                        <Plus className="w-3 h-3" />
                        <span>New</span>
                      </button>
                    </div>

                    <div className="w-full flex flex-col gap-1 max-h-36 2xl:max-h-48 overflow-y-auto custom-scrollbar pr-0.5">
                      {sessions.map((sess) => {
                        const isActive = sess.id === activeSessionId;
                        return (
                          <button
                            key={sess.id}
                            onClick={() => handleSelectSession(sess.id)}
                            className={`w-full text-left px-2.5 py-1.5 rounded-xl text-[11px] 2xl:text-xs min-[1920px]:text-sm font-medium transition-colors truncate border flex items-center justify-between group cursor-pointer ${
                              isActive
                                ? isLight
                                  ? 'bg-blue-600/15 text-blue-900 border-blue-600/40 shadow-xs'
                                  : 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40 shadow-xs'
                                : isLight
                                ? 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200/80'
                                : 'bg-[#10162b] hover:bg-[#17203d] text-neutral-300 hover:text-white border-white/[0.1]'
                            }`}
                            title={sess.title}
                          >
                            <span className="truncate flex-1">{sess.title}</span>
                            <span className="text-[10px] tabular-nums opacity-60 font-mono shrink-0 ml-1">
                              {sess.messageCount}m
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <button
                      onClick={() => {
                        triggerHaptic('switch');
                        setIsHistoryOpen(true);
                      }}
                      className={`w-full mt-1 py-1 px-2 rounded-lg text-[10px] 2xl:text-[11px] min-[1920px]:text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer font-medium ${
                        isLight
                          ? 'text-blue-700 hover:text-blue-800 hover:bg-blue-600/10'
                          : 'text-cyan-400/90 hover:text-cyan-300 hover:bg-cyan-500/10'
                      }`}
                    >
                      <UniqueHistoryIcon className="w-3 h-3 shrink-0" isLight={isLight} />
                      <span>Manage All Saved History</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="w-full text-center py-2 px-2 border-t border-inherit/20 text-[10px] 2xl:text-[11px] min-[1920px]:text-xs text-neutral-500">
                Tap Crimson or pick an emotion to trigger reactions
              </div>
            </aside>
          </div>
        )}
      </main>

      {/* Floating Bottom Prompt Bar (Responsive from 320px J2 Core to 56-inch 4K Smart TV) */}
      <footer className="relative z-20 w-full max-w-4xl lg:max-w-5xl 2xl:max-w-6xl min-[1920px]:max-w-[1440px] min-[2560px]:max-w-[1720px] px-2 min-[380px]:px-3 sm:px-4 pt-1 pb-2 sm:pb-4 sm:pt-2 min-[1920px]:pb-6 shrink-0">
        {isProcessingFile && (
          <div className={`mb-2 max-w-md flex items-center gap-2.5 px-3 py-1.5 rounded-xl border ${
            isLight
              ? 'bg-blue-50 border-blue-600/30 text-blue-900'
              : 'bg-[#0e1b33] border-cyan-500/40 text-cyan-200'
          }`}>
            <Loader2 className={`w-3.5 h-3.5 animate-spin shrink-0 ${
              isLight ? 'text-blue-700' : 'text-cyan-400'
            }`} />
            <span className="text-xs font-medium">Processing & optimizing photo...</span>
          </div>
        )}

        {fileError && (
          <div className="mb-2 max-w-md flex items-center justify-between gap-2.5 px-3 py-1.5 rounded-xl border bg-rose-950/95 border-rose-500/40 text-rose-200 text-xs">
            <span>{fileError}</span>
            <button
              type="button"
              onClick={() => setFileError(null)}
              className="p-0.5 rounded hover:bg-white/10 text-rose-300 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {attachment && (
          <div className={`mb-2 max-w-md flex items-center justify-between gap-2.5 px-3 py-1.5 rounded-xl border ${
            isLight
              ? 'bg-blue-50 border-blue-600/30 text-blue-900'
              : 'bg-[#0e1b33] border-cyan-500/40 text-cyan-200'
          }`}>
            <div className="flex items-center gap-2 overflow-hidden">
              {attachment.previewUrl ? (
                <img
                  src={attachment.previewUrl}
                  alt="Preview"
                  className={`w-8 h-8 rounded-lg object-cover border shrink-0 shadow-sm ${
                    isLight ? 'border-blue-600/40' : 'border-cyan-400/40'
                  }`}
                />
              ) : (
                <div className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${
                  isLight ? 'bg-blue-100/70 border-blue-600/30' : 'bg-cyan-900/50 border-cyan-500/30'
                }`}>
                  <FileCode className={`w-4 h-4 ${isLight ? 'text-blue-700' : 'text-cyan-300'}`} />
                </div>
              )}
              <div className="flex flex-col min-w-0 text-left">
                <span className={`text-xs font-semibold truncate ${isLight ? 'text-slate-900' : 'text-white'}`}>{attachment.name}</span>
                <span className={`text-[10px] font-mono tabular-nums ${isLight ? 'text-blue-700' : 'text-cyan-300/80'}`}>
                  {attachment.size ? `${(attachment.size / 1024).toFixed(1)} KB` : 'Ready to analyze'}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={handleRemoveAttachment}
              className={`p-1 rounded-lg transition-colors cursor-pointer ${
                isLight ? 'hover:bg-slate-200 text-slate-500 hover:text-slate-800' : 'hover:bg-white/10 text-neutral-400 hover:text-white'
              }`}
              title="Remove attachment"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Quick Reasoning Presets (Horizontal scroll on J2 Core, auto-hides when soft keyboard opens) */}
        <div className="quick-presets-bar flex items-center gap-1.5 min-[1920px]:gap-2.5 overflow-x-auto no-scrollbar py-0.5 sm:py-1 mb-1 sm:mb-1.5 text-[11px] font-medium">
          {[
            { label: 'Math Step-by-Step', prompt: 'Solve step-by-step with LaTeX equations: ' },
            { label: 'Code Solver & Review', prompt: 'Write and explain complete code for: ' },
            { label: 'Explain Simply', prompt: 'Explain simply with an intuitive analogy: ' },
            { label: 'Key Takeaways', prompt: 'Give the 3 most crucial takeaways on: ' },
            { label: 'Polish & Elevate', prompt: 'Refine and elevate this draft: ' },
          ].map((preset, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => {
                setInput((prev) => (prev ? `${preset.prompt}${prev}` : preset.prompt));
                inputRef.current?.focus();
                triggerHaptic('tap');
              }}
              className={`px-2.5 py-1 sm:px-3 sm:py-1.5 min-[1920px]:px-4 min-[1920px]:py-2 rounded-xl shrink-0 transition-colors cursor-pointer border text-[11px] sm:text-xs min-[1920px]:text-sm font-semibold active:scale-95 whitespace-nowrap ${
                isLight
                  ? 'bg-white hover:bg-slate-50 text-blue-950 border-slate-200 hover:border-blue-900 shadow-2xs'
                  : 'bg-[#10162b] hover:bg-[#17203d] text-cyan-200 hover:text-white border-white/[0.12] hover:border-cyan-400/40'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSendMessage();
          }}
          className={`w-full flex items-center rounded-2xl p-1 sm:p-1.5 pl-1.5 sm:pl-3 min-[1920px]:p-2.5 min-[1920px]:pl-4 border transition-colors duration-200 shadow-lg ${
            isThinking
              ? isLight
                ? 'bg-white border-blue-600/60 ring-2 ring-blue-600/20'
                : 'bg-[#0e1428] border-cyan-500/50 ring-2 ring-cyan-500/20'
              : isLight
              ? 'bg-white border-slate-200 shadow-slate-200/50 focus-within:border-blue-700 focus-within:ring-2 focus-within:ring-blue-600/20'
              : 'bg-[#0d1226] border-white/[0.16] shadow-[0_10px_30px_rgba(0,0,0,0.45)] focus-within:border-cyan-400/70 focus-within:ring-2 focus-within:ring-cyan-400/20'
          }`}
        >
          {/* File Attachment Input & Button */}
          <input
            ref={fileInputRef}
            type="file"
            onChange={handleFileSelect}
            className="hidden"
            accept="image/*,.pdf,.txt,.js,.ts,.tsx,.jsx,.py,.html,.css,.json,.md,.csv,.sql,.c,.cpp,.java,.go,.rs"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isThinking || isProcessingFile}
            className={`p-2 min-w-[38px] min-h-[38px] sm:min-w-[40px] sm:min-h-[40px] min-[1920px]:min-w-[48px] min-[1920px]:min-h-[48px] rounded-xl flex items-center justify-center transition-colors cursor-pointer mr-1 active:scale-90 shrink-0 ${
              isProcessingFile
                ? 'opacity-70 cursor-wait'
                : attachment
                ? isLight
                  ? 'bg-blue-600/15 text-blue-800 border border-blue-600/35'
                  : 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                : isLight
                ? 'hover:bg-slate-100 text-slate-500 hover:text-slate-900'
                : 'hover:bg-neutral-900 text-neutral-400 hover:text-cyan-400'
            }`}
            title="Attach image, photo, code, or document for API analysis"
            aria-label="Add attachment"
          >
            {isProcessingFile ? (
              <Loader2 className={`w-4 h-4 min-[1920px]:w-5 min-[1920px]:h-5 animate-spin ${isLight ? 'text-blue-700' : 'text-cyan-400'}`} />
            ) : (
              <Paperclip className="w-4 h-4 min-[1920px]:w-5 min-[1920px]:h-5" />
            )}
          </button>

          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              attachment
                ? `Ask about ${attachment.name}...`
                : currentUser
                ? `Ask Crimson, ${currentUser.username}...`
                : 'Ask Crimson anything...'
            }
            disabled={isThinking}
            className="flex-1 min-w-0 bg-transparent text-[16px] sm:text-base min-[1920px]:text-lg min-[2560px]:text-xl outline-none placeholder-neutral-500 select-text disabled:opacity-50 py-1.5"
          />

          <button
            type="submit"
            disabled={(!input.trim() && !attachment) || isThinking}
            className={`min-w-[38px] min-h-[38px] sm:min-w-[42px] sm:min-h-[42px] min-[1920px]:min-w-[50px] min-[1920px]:min-h-[50px] p-2.5 rounded-xl transition-colors active:scale-90 shadow-md flex items-center justify-center shrink-0 ${
              isThinking
                ? isLight
                  ? 'bg-blue-700/85 text-white cursor-wait'
                  : 'bg-cyan-500/85 text-slate-950 cursor-wait'
                : (input.trim() || attachment)
                ? isLight
                  ? 'bg-blue-700 hover:bg-blue-800 text-white cursor-pointer'
                  : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950 cursor-pointer'
                : isLight
                ? 'bg-slate-200 text-slate-400 cursor-not-allowed opacity-60'
                : 'bg-neutral-900 text-neutral-500 cursor-not-allowed opacity-50'
            }`}
            title={isThinking ? 'Crimson is formulating answer...' : 'Send Message'}
            aria-label={isThinking ? 'Loading' : 'Send'}
          >
            {isThinking ? (
              <Loader2 className="w-4 h-4 min-[1920px]:w-5 min-[1920px]:h-5 animate-spin stroke-[2.5]" />
            ) : (
              <Send className="w-4 h-4 min-[1920px]:w-5 min-[1920px]:h-5 stroke-[2.5]" />
            )}
          </button>
        </form>
      </footer>

      {/* Chat History Modal (Accessible like ChatGPT) */}
      <ChatHistoryModal
        isOpen={isHistoryOpen}
        onClose={() => setIsHistoryOpen(false)}
        sessions={sessions}
        activeSessionId={activeSessionId}
        onSelectSession={handleSelectSession}
        onNewChat={handleStartNewChat}
        onDeleteSession={handleDeleteSession}
        onClearAllSessions={handleClearAllSessions}
        isLight={isLight}
      />

      {/* Light Theme Entrance Auth Modal */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onAuthenticated={handleAuthenticated}
        onClose={() => setIsAuthModalOpen(false)}
      />

      {/* Onboarding Questionnaire in Clean Light Theme (Post-Registration) */}
      <OnboardingModal
        isOpen={showOnboarding && !!currentUser}
        username={currentUser?.username || ''}
        onComplete={handleOnboardingComplete}
      />

      {/* Settings Modal */}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        theme={theme}
        onToggleTheme={(newTheme) => {
          setTheme(newTheme);
          triggerHaptic('switch');
        }}
        onOpenExport={messages.length > 0 ? () => setIsExportModalOpen(true) : undefined}
        onClearChat={messages.length > 0 ? handleClearChat : undefined}
        onOpenHistory={currentUser ? () => setIsHistoryOpen(true) : undefined}
      />

      {/* Zero-Icon Typographic Export Modal */}
      <ExportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        messages={messages}
        isLight={isLight}
        username={currentUser?.username}
      />
    </div>
  );
}

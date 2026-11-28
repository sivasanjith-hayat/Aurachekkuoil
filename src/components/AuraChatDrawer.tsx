import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { RotateCcw, Send, Sparkles, X, AlertCircle } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  CHAT_ROLES,
  parseChatApiResponse,
  resolveChatRole,
  type ChatRoleId,
  type ChatTurn,
} from '../shared/chatRoles';
import { drawerRightVariants } from '../design-system/motion';

const STORAGE_KEY = 'aura_chat_history_v1';

const SHORT_ROLE_TAB_LABELS: Record<ChatRoleId, { en: string; ta: string }> = {
  concierge: { en: 'Oil Advisor', ta: 'எண்ணெய்' },
  wholesale: { en: 'Wholesale', ta: 'மொத்த விற்பனை' },
  support: { en: 'Quick Support', ta: 'விரைவு உதவி' },
};

function renderFormattedChatText(text: string): React.ReactNode {
  const lines = text.split('\n');
  return lines.map((line, lineIdx) => {
    const cleanLine = line.replace(/^\s*[-*]\s+/, '• ');
    const parts = cleanLine.split(/(\*\*[^*]+\*\*)/g);
    return (
      <React.Fragment key={lineIdx}>
        {parts.map((part, pIdx) => {
          if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
            return (
              <strong key={pIdx} className="font-bold">
                {part.slice(2, -2)}
              </strong>
            );
          }
          return <React.Fragment key={pIdx}>{part}</React.Fragment>;
        })}
        {lineIdx < lines.length - 1 && <br />}
      </React.Fragment>
    );
  });
}

interface AuraChatDrawerProps {
  open: boolean;
  onClose: () => void;
  defaultRole?: ChatRoleId;
}

export const AuraChatDrawer: React.FC<AuraChatDrawerProps> = ({
  open,
  onClose,
  defaultRole,
}) => {
  const { lang, currentPath } = useStore();

  const [roleId, setRoleId] = useState<ChatRoleId>(() => {
    if (defaultRole) return defaultRole;
    return currentPath.startsWith('/wholesale') ? 'wholesale' : 'concierge';
  });

  useEffect(() => {
    if (currentPath.startsWith('/wholesale')) {
      setRoleId('wholesale');
    }
  }, [currentPath]);

  const [turns, setTurns] = useState<ChatTurn[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) return [];
      const parsed = JSON.parse(saved) as ChatTurn[];
      return Array.isArray(parsed) ? parsed.slice(-30) : [];
    } catch {
      return [];
    }
  });

  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [streamDraft, setStreamDraft] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [errorCode, setErrorCode] = useState('');
  const [lastPrompt, setLastPrompt] = useState('');

  const threadRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(turns.slice(-30)));
    } catch {
      // Ignore storage quota issues
    }
  }, [turns]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const t = setTimeout(() => inputRef.current?.focus(), 120);
    return () => {
      window.removeEventListener('keydown', onKey);
      clearTimeout(t);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!threadRef.current) return;
    threadRef.current.scrollTop = threadRef.current.scrollHeight;
  }, [turns, streamDraft, errorMsg, open]);

  const activeRole = resolveChatRole(roleId);
  const starters = lang === 'ta' ? activeRole.startersTa : activeRole.startersEn;

  const sendMessage = async (textOverride?: string, isRetry = false, roleOverride?: ChatRoleId) => {
    const targetRole = roleOverride || roleId;
    const text = (textOverride ?? input).trim();
    if (!text || sending) return;

    setErrorMsg('');
    setErrorCode('');
    setLastPrompt(text);
    if (!textOverride) setInput('');

    const historyForRequest = isRetry
      ? turns.slice(0, -1).map((t) => ({ role: t.role, text: t.text }))
      : turns.map((t) => ({ role: t.role, text: t.text }));

    if (!isRetry) {
      const userTurn: ChatTurn = {
        id: `u-${Date.now()}`,
        role: 'user',
        text,
        createdAt: new Date().toISOString(),
        roleId: targetRole,
      };
      setTurns((prev) => [...prev, userTurn]);
    }

    setSending(true);
    setStreamDraft('');
    const ctrl = new AbortController();
    const abortTimer = setTimeout(() => ctrl.abort(), 35000);

    try {
      const res = await fetch('/api/v1/chat', {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        signal: ctrl.signal,
        body: JSON.stringify({
          message: text,
          history: historyForRequest,
          roleId: targetRole,
          lang,
        }),
      });

      const rawBody = await res.text().catch(() => '');
      const parsed = parseChatApiResponse({
        status: res.status,
        ok: res.ok,
        contentType: res.headers.get('content-type') || '',
        redirected: res.redirected,
        responseUrl: res.url,
        rawBody,
      });

      if (!parsed.ok) {
        setErrorCode(parsed.code || '');
        setErrorMsg(parsed.message || 'Unable to reach Aura Mill Assistant right now. Please tap Retry.');
        return;
      }

      const replyText = (parsed.reply || '').trim();
      if (replyText) {
        const modelTurn: ChatTurn = {
          id: `m-${Date.now()}`,
          role: 'model',
          text: replyText,
          createdAt: new Date().toISOString(),
          roleId: targetRole,
          modelUsed: parsed.model || resolveChatRole(targetRole).model,
        };
        setTurns((prev) => [...prev, modelTurn]);
      } else {
        setErrorMsg('Empty response returned from assistant. Please try again.');
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setErrorCode('GEMINI_HIGH_DEMAND');
        setErrorMsg(
          targetRole === 'support'
            ? 'Request timed out due to high model demand. Please tap Retry or try Oil Advisor (gemini-4-hydrogen).'
            : 'Request timed out due to high model demand. Tap Retry or switch to Quick Mill Support (gemini-3.1-flash-lite).'
        );
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Network error connecting to Aura Assistant.');
      }
    } finally {
      clearTimeout(abortTimer);
      setSending(false);
    }
  };

  const clearHistory = () => {
    setTurns([]);
    setStreamDraft('');
    setErrorMsg('');
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Aura Chekku Assistant"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#1D1B16]/50 backdrop-blur-[2px]"
          />

          <motion.div
            variants={drawerRightVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className="relative z-10 ml-auto h-full w-full sm:w-[440px] bg-[#FFF6DE] border-l border-[#4B2E1A]/20 elevation-3 flex flex-col"
          >
            {/* Header */}
            <div className="px-5 py-4 bg-[#1F4D36] text-[#FFF6DE] flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-full bg-[#E3A21A] text-[#1D1B16] flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <h2 className="font-display text-base font-bold leading-tight truncate">
                    {lang === 'ta' ? 'ஆரா மில் உதவியாளர்' : 'Aura Mill Assistant'}
                  </h2>
                  <p className="text-[11px] text-[#DDEBCB] truncate">
                    {lang === 'ta' ? activeRole.titleTa : activeRole.titleEn} · {activeRole.model}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {turns.length > 0 && (
                  <button
                    type="button"
                    onClick={clearHistory}
                    aria-label="Clear chat history"
                    title="Clear conversation"
                    className="w-9 h-9 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close Aura Mill Assistant"
                  className="w-9 h-9 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Role Selector Tabs */}
            <div className="px-4 py-2.5 bg-white border-b border-[#4B2E1A]/12 shrink-0 space-y-1.5">
              <div className="grid grid-cols-3 gap-1.5" role="tablist" aria-label="Assistant role">
                {Object.values(CHAT_ROLES).map((r) => {
                  const selected = r.id === roleId;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => setRoleId(r.id)}
                      className={`px-2 py-1.5 rounded-xl text-[11px] font-bold transition cursor-pointer whitespace-nowrap ${
                        selected
                          ? 'bg-[#1F4D36] text-[#FFF6DE]'
                          : 'bg-[#FFF6DE] text-[#4B2E1A] hover:bg-[#F2E2B8]'
                      }`}
                    >
                      {lang === 'ta' ? SHORT_ROLE_TAB_LABELS[r.id].ta : SHORT_ROLE_TAB_LABELS[r.id].en}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-[#4B2E1A]/75 truncate">
                {lang === 'ta' ? activeRole.subtitleTa : activeRole.subtitleEn}
              </p>
            </div>

            {/* Scrollable Multi-Turn Thread */}
            <div
              ref={threadRef}
              data-testid="chat-thread"
              className="flex-1 overflow-y-auto px-4 py-4 space-y-3"
            >
              {turns.length === 0 && !streamDraft && (
                <div className="space-y-3">
                  <div className="rounded-2xl bg-white border border-[#4B2E1A]/15 p-4 text-xs text-[#1D1B16] space-y-1.5">
                    <div className="font-bold text-[#1F4D36]">
                      {lang === 'ta' ? 'வணக்கம்! பொள்ளாச்சி ஆரா மில் உதவியாளர்.' : 'Vanakkam from Pollachi!'}
                    </div>
                    <p className="text-[#4B2E1A]/85 leading-relaxed">
                      {lang === 'ta'
                        ? 'மரச்செக்கு எண்ணெய் தேர்வு, சமையல் குறிப்புகள் அல்லது 2026–27 மொத்த விற்பனை பெட்டி கணக்குகளைக் கேளுங்கள்.'
                        : 'Ask me about cold-pressed oil smoke points, Tamil recipes, or building mixed-case wholesale orders from our 2026–27 catalogue.'}
                    </p>
                  </div>

                  <div className="space-y-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#4B2E1A]/70">
                      {lang === 'ta' ? 'விரைவு கேள்விகள்' : 'Try asking'}
                    </div>
                    {starters.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => sendMessage(q)}
                        disabled={sending}
                        className="w-full text-left px-3.5 py-2.5 rounded-xl bg-white hover:bg-[#F2E2B8]/70 border border-[#4B2E1A]/15 text-xs font-medium text-[#1D1B16] transition cursor-pointer"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {turns.map((turn) => (
                <div
                  key={turn.id}
                  className={`flex flex-col ${turn.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[86%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed ${
                      turn.role === 'user'
                        ? 'bg-[#1F4D36] text-[#FFF6DE] rounded-br-sm'
                        : 'bg-white text-[#1D1B16] border border-[#4B2E1A]/15 rounded-bl-sm'
                    }`}
                  >
                    {renderFormattedChatText(turn.text)}
                  </div>
                  <span className="text-[10px] text-[#4B2E1A]/60 mt-1 px-1">
                    {turn.role === 'user'
                      ? lang === 'ta' ? 'நீங்கள்' : 'You'
                      : `${CHAT_ROLES[turn.roleId || 'concierge']?.titleEn || 'Assistant'} · ${turn.modelUsed || activeRole.model}`}
                  </span>
                </div>
              ))}

              {sending && (
                <div className="flex flex-col items-start">
                  <div className="max-w-[86%] rounded-2xl rounded-bl-sm px-4 py-2.5 text-xs leading-relaxed whitespace-pre-wrap bg-white text-[#1D1B16] border border-[#4B2E1A]/15">
                    {streamDraft || (lang === 'ta' ? 'பதில் தயாராகிறது...' : 'Thinking...')}
                  </div>
                </div>
              )}

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-2xl bg-[#C7402D]/10 border border-[#C7402D]/30 p-3.5 text-xs text-[#8c2718] space-y-2"
                >
                  <div className="flex items-start gap-2 font-semibold">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                  {lastPrompt && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => sendMessage(lastPrompt, true)}
                        className="px-3 py-1 rounded-full bg-[#C7402D] text-white text-[11px] font-bold cursor-pointer"
                      >
                        Retry
                      </button>
                      {errorCode === 'SESSION_REFRESH_REQUIRED' && (
                        <button
                          type="button"
                          onClick={() => window.location.reload()}
                          className="px-3 py-1 rounded-full bg-[#1F4D36] text-[#FFF6DE] text-[11px] font-bold cursor-pointer"
                        >
                          Refresh Page
                        </button>
                      )}
                      {errorCode === 'GEMINI_HIGH_DEMAND' && roleId !== 'support' && (
                        <button
                          type="button"
                          onClick={() => {
                            setRoleId('support');
                            sendMessage(lastPrompt, true, 'support');
                          }}
                          className="px-3 py-1 rounded-full bg-[#1F4D36] text-[#FFF6DE] text-[11px] font-bold cursor-pointer"
                        >
                          Use Quick Support (Flash Lite)
                        </button>
                      )}
                      {errorCode === 'GEMINI_HIGH_DEMAND' && roleId === 'support' && (
                        <button
                          type="button"
                          onClick={() => {
                            setRoleId('concierge');
                            sendMessage(lastPrompt, true, 'concierge');
                          }}
                          className="px-3 py-1 rounded-full bg-[#1F4D36] text-[#FFF6DE] text-[11px] font-bold cursor-pointer"
                        >
                          Try Oil Advisor (Gemini 4)
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage();
              }}
              className="p-3 bg-white border-t border-[#4B2E1A]/15 flex items-center gap-2 shrink-0"
            >
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={sending}
                placeholder={
                  lang === 'ta'
                    ? 'எண்ணெய் அல்லது மொத்த விலை கேளுங்கள்...'
                    : 'Ask about chekku oils, recipes, or wholesale...'
                }
                aria-label="Chat message"
                className="flex-1 min-h-[44px] px-4 rounded-full bg-[#FFF6DE] border border-[#4B2E1A]/20 text-xs focus:outline-none focus:ring-2 focus:ring-[#E3A21A]"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                aria-label="Send message"
                className="w-11 h-11 rounded-full bg-[#E3A21A] text-[#1D1B16] hover:bg-[#d19212] disabled:opacity-45 flex items-center justify-center shrink-0 cursor-pointer transition"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

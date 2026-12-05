import { useEffect, useRef, useState } from 'react';
import { Bot, RotateCcw, Send, Trash2, X } from 'lucide-react';
import type { AiAssistantRole, CountryCode, CurrencyCode, UserProfile } from '../shared/types';

interface AiConciergeDrawerProps {
  open: boolean;
  user: UserProfile | null;
  authToken: string | null;
  currency: CurrencyCode;
  country: CountryCode;
  onClose: () => void;
}

interface ChatMessage {
  sender: 'user' | 'ai';
  text: string;
  roleLabel?: string;
}

const CUSTOMER_ASSISTANTS: Array<{ id: AiAssistantRole; label: string; hint: string; quickPrompts: string[] }> = [
  {
    id: 'shopping',
    label: 'Shopping Concierge',
    hint: 'Ask in English or Roman Urdu about products, prices, categories, or availability.',
    quickPrompts: [
      'Abhi store par kaunse products ya categories available hain?',
      'What are your delivery charges and return policy in Pakistan?',
    ],
  },
  {
    id: 'checkout',
    label: 'Checkout Advisor',
    hint: 'Ask about COD limits, active promo codes, delivery fees, or international shipping.',
    quickPrompts: [
      'Pakistan me Cash on Delivery aur shipping charges kitne hain?',
      'Are any promo codes active right now?',
    ],
  },
  {
    id: 'delivery',
    label: 'Delivery Tracker',
    hint: 'Enter an Order ID (e.g. AVZ-2026-1042) to verify courier updates.',
    quickPrompts: [
      'Mera order AVZ-2026-1042 kahan tak pohancha hai?',
      'What is the latest courier status for order AVZ-2026-1042?',
    ],
  },
];

const ADMIN_ASSISTANTS: Array<{ id: AiAssistantRole; label: string; hint: string; quickPrompts: string[] }> = [
  {
    id: 'product',
    label: 'Product Copywriter',
    hint: 'Generate luxury titles, descriptions & SEO tags for draft review.',
    quickPrompts: [
      'Write a luxury product title and description for a sapphire crystal automatic diver watch.',
      'Markaz velvet 3-piece suit ke liye stylish Urdu + English description likho.',
    ],
  },
  {
    id: 'admin',
    label: 'Executive Analyst',
    hint: 'Query real sales, low stock alerts, and pending dual approvals.',
    quickPrompts: [
      'Summarize gross sales, active product count, low-stock alerts, and pending approvals.',
      'Aaj ke orders aur revenue ka short summary do.',
    ],
  },
  {
    id: 'supplier',
    label: 'Supplier Strategist',
    hint: 'Compare supplier lead times, reliability scores, and product margins.',
    quickPrompts: [
      'Compare active suppliers by reliability score and lead time.',
      'Kaunse suppliers active hain aur unka lead time kya hai?',
    ],
  },
];

export function AiConciergeDrawer({ open, user, authToken, currency, country, onClose }: AiConciergeDrawerProps) {
  const isAdmin = user?.role === 'super_admin' || user?.role === 'staff';
  const [role, setRole] = useState<AiAssistantRole>('shopping');
  const [orderCode, setOrderCode] = useState('AVZ-2026-1042');
  const [prompt, setPrompt] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [lastFailedPrompt, setLastFailedPrompt] = useState('');
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [open]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading, error]);

  if (!open) return null;

  const available = isAdmin ? [...CUSTOMER_ASSISTANTS, ...ADMIN_ASSISTANTS] : CUSTOMER_ASSISTANTS;
  const activeMeta = available.find((a) => a.id === role) || available[0];

  async function dispatchMessage(rawText: string, appendUserTurn = true, retryCount = 0) {
    const text = rawText.trim();
    if (!text || (loading && retryCount === 0)) return;

    const historySnapshot = messages
      .slice(-8)
      .map((m) => ({ sender: m.sender, text: m.text }));

    setError('');
    setLastFailedPrompt('');
    if (appendUserTurn) {
      setMessages((prev) => [...prev, { sender: 'user', text }]);
    }
    setLoading(true);

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 30000);

    let addedAssistantBubble = false;
    const upsertAssistantText = (nextText: string) => {
      if (!addedAssistantBubble) {
        addedAssistantBubble = true;
        setMessages((prev) => [...prev, { sender: 'ai', text: nextText, roleLabel: activeMeta.label }]);
      } else {
        setMessages((prev) => {
          const copy = [...prev];
          const last = copy[copy.length - 1];
          if (last && last.sender === 'ai') {
            copy[copy.length - 1] = { ...last, text: nextText };
          }
          return copy;
        });
      }
    };

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) headers.Authorization = `Bearer ${authToken}`;

      const payload = JSON.stringify({
        assistantRole: role,
        prompt: text,
        history: historySnapshot,
        orderCode: role === 'delivery' ? orderCode : undefined,
        currency,
        country,
      });

      const res = await fetch('/api/ai/assist/stream', {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: payload,
      });

      if (!res.ok || !res.body) {
        const fallbackRes = await fetch('/api/ai/assist', {
          method: 'POST',
          headers,
          signal: controller.signal,
          body: payload,
        });
        const fallbackData = await fallbackRes.json();
        if (!fallbackRes.ok) {
          if (fallbackRes.status === 503 && retryCount < 1) {
            window.clearTimeout(timer);
            await new Promise((r) => setTimeout(r, 400));
            return await dispatchMessage(text, false, retryCount + 1);
          }
          setError(fallbackData.error || 'AI service returned an error.');
          setLastFailedPrompt(text);
          return;
        }
        upsertAssistantText(fallbackData.reply);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';

        for (const evt of events) {
          const line = evt.split('\n').find((l) => l.startsWith('data: '));
          if (!line) continue;
          try {
            const parsed = JSON.parse(line.slice(6)) as { chunk?: string; done?: boolean; error?: string };
            if (parsed.error) {
              if (!accumulated) {
                if (/busy|retry|503/i.test(parsed.error) && retryCount < 1) {
                  window.clearTimeout(timer);
                  await new Promise((r) => setTimeout(r, 400));
                  return await dispatchMessage(text, false, retryCount + 1);
                }
                setError(parsed.error);
                setLastFailedPrompt(text);
              }
              return;
            }
            if (parsed.chunk) {
              accumulated += parsed.chunk;
              upsertAssistantText(accumulated);
            }
          } catch {
            // ignore partial JSON frame
          }
        }
      }

      if (!accumulated.trim()) {
        if (retryCount < 1) {
          window.clearTimeout(timer);
          await new Promise((r) => setTimeout(r, 400));
          return await dispatchMessage(text, false, retryCount + 1);
        }
        setError('AI servers are temporarily busy. Please tap Retry.');
        setLastFailedPrompt(text);
      }
    } catch (err) {
      if (!addedAssistantBubble) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          setError('Response timed out. Please tap Retry.');
        } else {
          setError('Unable to reach the Central AI Gateway. Please tap Retry.');
        }
        setLastFailedPrompt(text);
      }
    } finally {
      window.clearTimeout(timer);
      setLoading(false);
    }
  }

  function sendPrompt(e: React.FormEvent) {
    e.preventDefault();
    if (!prompt.trim() || loading) return;
    const text = prompt.trim();
    setPrompt('');
    void dispatchMessage(text, true);
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60" role="dialog" aria-modal="true" aria-label="AVENZO AI Hub">
      <div className="w-full max-w-md bg-white h-full flex flex-col shadow-2xl border-l border-black/10">
        <div className="px-6 py-5 bg-[#101010] text-white flex items-center justify-between border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <Bot className="w-4 h-4 text-[#D6AD55]" />
            <div>
              <h2 className="font-display text-base font-medium">AVENZO Central AI Concierge</h2>
              <p className="text-[11px] text-white/60">
                Urdu & English · {isAdmin ? '6 Assistants Active' : '3 Client Assistants Active'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMessages([]);
                  setError('');
                  setLastFailedPrompt('');
                }}
                aria-label="Clear chat"
                title="Clear conversation"
                className="p-2 hover:bg-white/10 text-white/75 hover:text-white"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button onClick={onClose} aria-label="Close AI assistant" className="p-2 hover:bg-white/10">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Assistant Selector */}
        <div className="p-4 bg-[#F7F4ED] border-b border-black/10">
          <div className="flex flex-wrap gap-1.5">
            {available.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setRole(item.id)}
                className={`px-3 py-1.5 text-[11px] font-medium border transition-colors whitespace-nowrap ${
                  role === item.id
                    ? 'bg-[#101010] text-white border-[#101010]'
                    : 'bg-white text-[#101010] border-black/15 hover:border-[#101010]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-[#242424]/80 mt-2.5">{activeMeta.hint}</p>

          {role === 'delivery' && (
            <div className="mt-2.5 flex items-center gap-2">
              <label className="text-[11px] font-medium text-[#101010] whitespace-nowrap">Order Ref:</label>
              <input
                value={orderCode}
                onChange={(e) => setOrderCode(e.target.value)}
                placeholder="AVZ-2026-1042"
                className="flex-1 border border-black/15 bg-white px-2.5 py-1 text-xs font-mono-tabular"
              />
            </div>
          )}
        </div>

        {/* Conversation */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.length === 0 && (
            <div className="text-xs text-[#242424]/80 space-y-2.5 border border-black/10 p-4 bg-[#F7F4ED]/60">
              <p className="font-semibold text-[#101010]">Try asking {activeMeta.label}:</p>
              <div className="flex flex-col gap-2">
                {activeMeta.quickPrompts.map((qp) => (
                  <button
                    key={qp}
                    type="button"
                    disabled={loading}
                    onClick={() => void dispatchMessage(qp, true)}
                    className="text-left px-3 py-2 bg-white border border-black/10 hover:border-[#9E7823] text-[#101010] transition-colors"
                  >
                    {qp}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m, i) => (
            <div key={i} className={`flex flex-col ${m.sender === 'user' ? 'items-end' : 'items-start'}`}>
              {m.roleLabel && <span className="text-[10px] uppercase tracking-wider text-[#9E7823] mb-1">{m.roleLabel}</span>}
              <div
                className={`max-w-[90%] px-4 py-3 text-xs leading-relaxed whitespace-pre-wrap ${
                  m.sender === 'user'
                    ? 'bg-[#101010] text-white'
                    : 'bg-[#F7F4ED] text-[#101010] border border-black/10'
                }`}
              >
                {m.text}
              </div>
            </div>
          ))}

          {loading && (
            <div className="flex items-center gap-2 text-xs text-[#242424]/70 bg-[#F7F4ED] border border-black/10 px-3.5 py-2.5 w-fit">
              <span className="inline-block w-2 h-2 bg-[#D6AD55] animate-pulse" />
              <span>Replying...</span>
            </div>
          )}

          {error && (
            <div className="text-xs text-red-700 border border-red-200 bg-red-50 p-3 flex items-center justify-between gap-3">
              <span>{error}</span>
              {lastFailedPrompt && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void dispatchMessage(lastFailedPrompt, false)}
                  className="px-2.5 py-1 bg-white border border-red-300 text-red-800 font-medium inline-flex items-center gap-1 hover:bg-red-100 shrink-0"
                >
                  <RotateCcw className="w-3 h-3" /> Retry
                </button>
              )}
            </div>
          )}
          <div ref={scrollEndRef} />
        </div>

        <form onSubmit={sendPrompt} className="p-4 border-t border-black/10 flex gap-2 bg-white">
          <input
            ref={inputRef}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={`Ask ${activeMeta.label} in English or Urdu...`}
            className="flex-1 border border-black/15 px-3 py-2.5 text-xs focus:outline-none focus:border-[#101010]"
          />
          <button
            type="submit"
            disabled={loading || !prompt.trim()}
            aria-label="Send message"
            className="px-4 py-2.5 bg-[#D6AD55] text-[#101010] hover:bg-[#C29940] disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}

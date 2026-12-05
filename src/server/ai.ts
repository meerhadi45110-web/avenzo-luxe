import { GoogleGenAI, ThinkingLevel, type Content } from '@google/genai';
import type { AiAssistantRole, UserRole } from '../shared/types.ts';
import { db, getSiteSettings } from './db.ts';

const PRIMARY_FAST_MODEL = 'gemini-3.5-flash-lite';
const FALLBACK_MODEL = 'gemini-3.6-flash';

export interface AiChatTurn {
  sender: 'user' | 'ai';
  text: string;
}

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientError(err: unknown): boolean {
  const name = err instanceof Error ? err.name : '';
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    name === 'AbortError' ||
    /\b(429|500|502|503|504|UNAVAILABLE|RESOURCE_EXHAUSTED|DEADLINE_EXCEEDED|ETIMEDOUT|ECONNRESET|fetch failed|high demand|timeout|aborted)\b/i.test(
      msg
    )
  );
}

export function formatFriendlyAiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err ?? 'AI service error');
  if (raw.startsWith('Unauthorized')) {
    return { status: 403, message: raw };
  }
  if (raw.includes('Please enter a message')) {
    return { status: 400, message: raw };
  }
  if (raw.includes('GEMINI_API_KEY is not configured')) {
    return { status: 500, message: 'AI service key is missing. Please set GEMINI_API_KEY in Settings > Secrets.' };
  }
  if (/\b(403|PERMISSION_DENIED|API_KEY_INVALID)\b/i.test(raw)) {
    return {
      status: 403,
      message: 'AI key permission error. Please check your GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (/\b(429|RESOURCE_EXHAUSTED)\b/i.test(raw)) {
    return {
      status: 429,
      message: 'AI assistant is receiving too many requests right now. Please wait a few seconds and try again.',
    };
  }
  if (/\b(503|UNAVAILABLE|high demand|timeout|DEADLINE_EXCEEDED|aborted)\b/i.test(raw)) {
    return {
      status: 503,
      message: 'AI servers are temporarily busy. Please tap Retry in a moment.',
    };
  }
  return { status: 500, message: raw.length > 220 ? `${raw.slice(0, 220)}...` : raw };
}

function extractOrderCode(text: string, fallbackCode?: string): string {
  const match = text.match(/\bAVZ-\d{4}-\d{3,6}\b/i);
  if (match) return match[0].toUpperCase();
  return (fallbackCode || '').trim().toUpperCase();
}

function searchMatchingProducts(queryText: string, limit = 18) {
  const stopWords = new Set([
    'the',
    'and',
    'for',
    'with',
    'price',
    'kya',
    'hai',
    'hain',
    'kaun',
    'konsa',
    'show',
    'please',
    'under',
    'above',
    'chahiye',
    'chahie',
    'btao',
    'batao',
    'dikhao',
    'store',
    'available',
  ]);
  const tokens = Array.from(
    new Set(
      queryText
        .toLowerCase()
        .replace(/[^a-z0-9\s-]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !stopWords.has(w))
    )
  ).slice(0, 5);

  if (tokens.length > 0) {
    const whereClauses = tokens
      .map(
        () =>
          `(LOWER(name) LIKE ? OR LOWER(brand) LIKE ? OR LOWER(category_slug) LIKE ? OR LOWER(subcategory) LIKE ? OR LOWER(description) LIKE ? OR LOWER(sku) LIKE ?)`
      )
      .join(' OR ');
    const params: string[] = [];
    for (const t of tokens) {
      const pattern = `%${t}%`;
      params.push(pattern, pattern, pattern, pattern, pattern, pattern);
    }
    const matched = db
      .prepare(
        `SELECT sku, name, brand, category_slug, subcategory, selling_price_pkr, stock, sizes_json, colors_json, return_info
         FROM products
         WHERE status = 'Active' AND (${whereClauses})
         ORDER BY id DESC
         LIMIT ?`
      )
      .all(...params, limit) as Array<Record<string, unknown>>;
    if (matched.length > 0) return matched;
  }

  return db
    .prepare(
      `SELECT sku, name, brand, category_slug, subcategory, selling_price_pkr, stock, sizes_json, colors_json, return_info
       FROM products
       WHERE status = 'Active'
       ORDER BY id DESC
       LIMIT ?`
    )
    .all(limit) as Array<Record<string, unknown>>;
}

function buildLiveDatabaseContext(
  role: AiAssistantRole,
  userPrompt: string,
  history: AiChatTurn[],
  extraContext?: { orderCode?: string; currency?: string; country?: string }
): string {
  const settings = getSiteSettings();
  const currency = extraContext?.currency || 'PKR';
  const country = extraContext?.country || 'PK';
  const rate = settings.currency_rates_from_pkr[currency as keyof typeof settings.currency_rates_from_pkr] ?? 1;
  const pkStdFee = Number(settings.pk_standard_delivery_pkr ?? 650);
  const pkFreeThreshold = Number(settings.pk_free_shipping_threshold_pkr ?? 25000);

  const categories = db
    .prepare('SELECT slug, name FROM categories WHERE is_visible = 1 ORDER BY sort_order ASC, id ASC')
    .all() as Array<{ slug: string; name: string }>;

  const activeCountRow = db
    .prepare("SELECT COUNT(*) as c FROM products WHERE status = 'Active'")
    .get() as { c: number };
  const activeProductCount = Number(activeCountRow?.c || 0);

  const coupons = db
    .prepare('SELECT code, discount_type, value, min_order_pkr FROM coupons WHERE is_active = 1')
    .all() as Array<{ code: string; discount_type: string; value: number; min_order_pkr: number }>;

  const sharedPolicySummary = `STORE FACTS:
- Store: AVENZO LUXE | Active Products: ${activeProductCount} | Categories: ${categories.map((c) => c.name).join(', ') || 'None'}
- PK Delivery: PKR ${pkStdFee.toLocaleString()} (Free above PKR ${pkFreeThreshold.toLocaleString()}) | Intl: PKR 6,500 (DHL Express)
- Payments (PK): Cash on Delivery (up to PKR 150,000), Bank IBFT, Cards, Easypaisa/JazzCash
- Returns: 14-day unworn (7-day sealed parfums) or per-product policy
- Active Coupons: ${coupons.map((c) => `${c.code} (${c.discount_type === 'percent' ? `${c.value}%` : `PKR ${c.value}`} off, min PKR ${c.min_order_pkr})`).join('; ') || 'None'}
- User Context: ${currency} (rate ${rate}), Country ${country}`;

  const combinedQuery = [
    ...history.slice(-3).filter((m) => m.sender === 'user').map((m) => m.text),
    userPrompt,
  ].join(' ');
  const detectedOrderCode = extractOrderCode(combinedQuery, role === 'delivery' ? extraContext?.orderCode : undefined);

  let detectedOrderBlock = '';
  if (detectedOrderCode) {
    const order = db
      .prepare(
        'SELECT id, order_code, country, city, order_status, courier_name, tracking_number, estimated_delivery, total_pkr FROM orders WHERE UPPER(order_code) = ?'
      )
      .get(detectedOrderCode) as Record<string, unknown> | undefined;

    if (order) {
      const events = db
        .prepare('SELECT status, note, created_at FROM order_events WHERE order_id = ? ORDER BY id ASC')
        .all(Number(order.id)) as Array<{ status: string; note: string; created_at: string }>;
      detectedOrderBlock = `\nORDER ${order.order_code}: ${order.city}, ${order.country} | Status: ${order.order_status} | Total: PKR ${Number(order.total_pkr).toLocaleString()} | Courier: ${order.courier_name} | Tracking: ${order.tracking_number || 'Pending'} | ETA: ${order.estimated_delivery || 'Pending'} | Events: ${events.map((e) => `[${e.status}] ${e.note}`).join(' -> ')}`;
    } else if (role === 'delivery' || /\bAVZ-\d{4}-\d{3,6}\b/i.test(userPrompt)) {
      detectedOrderBlock = `\nORDER LOOKUP: No order found matching "${detectedOrderCode}". Inform the customer clearly.`;
    }
  }

  if (role === 'shopping' || role === 'checkout' || role === 'delivery') {
    let catalogBlock = '';
    if (activeProductCount === 0) {
      catalogBlock =
        'CATALOG: Currently 0 products are published (owner cleared old items and is preparing fresh/Markaz inventory). Politely tell the user new products are coming soon; never invent products.';
    } else {
      const products = searchMatchingProducts(combinedQuery, 18);
      const lines = products.map((p) => {
        const sell = Number(p.selling_price_pkr);
        const converted = Math.round(sell * rate * 100) / 100;
        return `- [${p.sku}] ${p.name} (${p.brand}) | ${p.category_slug} | PKR ${sell.toLocaleString()} (~${currency} ${converted}) | Stock: ${p.stock} | Sizes: ${p.sizes_json} | Colors: ${p.colors_json}`;
      });
      catalogBlock = `MATCHING PRODUCTS (of ${activeProductCount} active):\n${lines.join('\n')}`;
    }

    return `${sharedPolicySummary}\n${catalogBlock}${detectedOrderBlock}`;
  }

  if (role === 'admin') {
    const orderStats = db
      .prepare(
        `SELECT COUNT(*) as total_orders,
                COALESCE(SUM(CASE WHEN order_status != 'Cancelled' AND order_status != 'Refunded' THEN total_pkr ELSE 0 END), 0) as total_sales_pkr,
                COALESCE(SUM(CASE WHEN order_status = 'Delivered' THEN 1 ELSE 0 END), 0) as delivered_count,
                COALESCE(SUM(CASE WHEN order_status IN ('New','Under Verification','Confirmed','Supplier Processing','Packed','Dispatched','Out for Delivery') THEN 1 ELSE 0 END), 0) as pending_count
         FROM orders`
      )
      .get() as Record<string, number>;

    const lowStock = db
      .prepare('SELECT sku, name, stock FROM products WHERE stock <= 5 ORDER BY stock ASC LIMIT 12')
      .all() as Array<{ sku: string; name: string; stock: number }>;

    const pendingApprovals = db
      .prepare("SELECT id, action_type, description FROM admin_approvals WHERE status = 'Pending Dual Approval'")
      .all() as Array<{ id: number; action_type: string; description: string }>;

    return `${sharedPolicySummary}
ADMIN SNAPSHOT: Orders=${orderStats.total_orders} (Delivered=${orderStats.delivered_count}, Active=${orderStats.pending_count}) | Sales=PKR ${Number(orderStats.total_sales_pkr).toLocaleString()} | ThemeMode=${settings.homepage_theme_mode || 'auto_daily'} | LowStock=${lowStock.map((p) => `${p.sku}(${p.stock})`).join(', ') || 'None'} | PendingApprovals=${pendingApprovals.map((a) => `#${a.id}:${a.action_type}`).join(', ') || 'None'}${detectedOrderBlock}`;
  }

  if (role === 'supplier') {
    const suppliers = db
      .prepare(
        `SELECT s.company_name, s.country, s.reliability_score, s.avg_lead_days, s.status, COUNT(p.id) as sku_count
         FROM suppliers s LEFT JOIN products p ON p.supplier_id = s.id GROUP BY s.id`
      )
      .all() as Array<Record<string, unknown>>;

    return `${sharedPolicySummary}
SUPPLIERS:\n${suppliers.map((s) => `- ${s.company_name} (${s.country}) | ${s.status} | Reliability ${s.reliability_score}% | Lead ${s.avg_lead_days}d | SKUs ${s.sku_count}`).join('\n') || 'None'}`;
  }

  return sharedPolicySummary;
}

const LANGUAGE_AND_UNDERSTANDING_RULES = `
RULES:
- Understand English, Roman Urdu ("kya", "kitne", "batao", "order kahan hai"), and Urdu script naturally, even with casual phrasing or typos.
- Reply in the SAME language/script the user wrote in (Roman Urdu -> Roman Urdu, English -> English, Urdu script -> Urdu).
- Use conversation history to understand follow-up questions accurately.
- Keep replies concise, warm, and direct (2-4 short sentences or crisp bullets).
- Quote ONLY real data from STORE FACTS/CATALOG/ORDER records; never invent products, prices, or tracking numbers.`;

const SYSTEM_PROMPTS: Record<AiAssistantRole, string> = {
  shopping: `You are AVENZO LUXE Shopping Concierge. Help shoppers with products, categories, delivery fees, payments, and returns.${LANGUAGE_AND_UNDERSTANDING_RULES}`,
  checkout: `You are AVENZO LUXE Checkout Advisor. Explain shipping fees, COD, payment methods, coupons, and returns accurately.${LANGUAGE_AND_UNDERSTANDING_RULES}`,
  delivery: `You are AVENZO LUXE Delivery Tracker. Report real order status/tracking from ORDER records, or ask politely for the AVZ order ID.${LANGUAGE_AND_UNDERSTANDING_RULES}`,
  product: `You are AVENZO LUXE AI Product Copywriter. Draft crisp luxury titles, descriptions, and SEO keywords for admin review.${LANGUAGE_AND_UNDERSTANDING_RULES}`,
  admin: `You are AVENZO LUXE AI Executive Analyst for store owners. Summarize live sales, orders, low stock, and store settings.${LANGUAGE_AND_UNDERSTANDING_RULES}`,
  supplier: `You are AVENZO LUXE AI Supplier Strategist. Compare suppliers, lead times, reliability, and CSV workflows.${LANGUAGE_AND_UNDERSTANDING_RULES}`,
};

function prepareRequest(params: {
  role: AiAssistantRole;
  userPrompt: string;
  userRole: UserRole | 'guest';
  history?: AiChatTurn[];
  extraContext?: { orderCode?: string; currency?: string; country?: string };
}): { cleanPrompt: string; contents: Content[]; systemInstruction: string } {
  const { role, userPrompt, userRole, history = [], extraContext } = params;

  const adminOnlyRoles: AiAssistantRole[] = ['product', 'admin', 'supplier'];
  if (adminOnlyRoles.includes(role) && userRole !== 'super_admin' && userRole !== 'staff') {
    throw new Error('Unauthorized: This AI assistant requires Super Admin or Staff authentication.');
  }

  const cleanPrompt = userPrompt.trim().slice(0, 1500);
  if (!cleanPrompt) {
    throw new Error('Please enter a message for the assistant.');
  }

  const cleanHistory = Array.isArray(history)
    ? history
        .filter((h) => h && (h.sender === 'user' || h.sender === 'ai') && typeof h.text === 'string' && h.text.trim())
        .slice(-8)
    : [];

  const dbContext = buildLiveDatabaseContext(role, cleanPrompt, cleanHistory, extraContext);
  const systemInstruction = SYSTEM_PROMPTS[role];

  const contents: Content[] = [
    ...cleanHistory.map((turn) => ({
      role: turn.sender === 'user' ? ('user' as const) : ('model' as const),
      parts: [{ text: turn.text.trim().slice(0, 1200) }],
    })),
    {
      role: 'user' as const,
      parts: [{ text: `${dbContext}\n\nUSER MESSAGE:\n${cleanPrompt}` }],
    },
  ];

  return { cleanPrompt, contents, systemInstruction };
}

async function callSingleModel(
  ai: GoogleGenAI,
  model: string,
  contents: Content[],
  systemInstruction: string,
  timeoutMs = 9000,
  thinkingLevel?: ThinkingLevel
): Promise<{ text: string; model: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error(`Request timeout after ${timeoutMs}ms`)), timeoutMs);
  try {
    const response = await ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction,
        abortSignal: controller.signal,
        ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),
      },
    });
    const text = (response.text ?? '').trim();
    if (!text) throw new Error('Empty AI response.');
    return { text, model };
  } finally {
    clearTimeout(timer);
  }
}

async function generateHedged(
  ai: GoogleGenAI,
  contents: Content[],
  systemInstruction: string
): Promise<{ text: string; model: string }> {
  let primarySucceeded = false;
  let primaryFailed = false;
  let wakeFallback: (() => void) | null = null;

  const round1Primary = callSingleModel(ai, PRIMARY_FAST_MODEL, contents, systemInstruction, 8500).then(
    (res) => {
      primarySucceeded = true;
      return res;
    },
    (err) => {
      primaryFailed = true;
      wakeFallback?.();
      throw err;
    }
  );

  const round1Fallback = (async () => {
    if (!primaryFailed && !primarySucceeded) {
      await new Promise<void>((resolve) => {
        wakeFallback = resolve;
        setTimeout(resolve, 1500);
      });
    }
    if (primarySucceeded) {
      throw new Error('Primary already succeeded');
    }
    return callSingleModel(ai, FALLBACK_MODEL, contents, systemInstruction, 9000, ThinkingLevel.LOW);
  })();

  try {
    return await Promise.any([round1Primary, round1Fallback]);
  } catch (aggErr) {
    const errors = aggErr instanceof AggregateError ? aggErr.errors : [aggErr];
    const realErr = errors.find((e) => !(e instanceof Error && e.message === 'Primary already succeeded')) || errors[0];
    if (!isTransientError(realErr)) {
      throw realErr;
    }

    await sleep(350);
    try {
      return await Promise.any([
        callSingleModel(ai, PRIMARY_FAST_MODEL, contents, systemInstruction, 8500),
        callSingleModel(ai, FALLBACK_MODEL, contents, systemInstruction, 9000, ThinkingLevel.LOW),
      ]);
    } catch (aggErr2) {
      const errors2 = aggErr2 instanceof AggregateError ? aggErr2.errors : [aggErr2];
      throw errors2[0];
    }
  }
}

export async function runAiAssistant(params: {
  role: AiAssistantRole;
  userPrompt: string;
  userRole: UserRole | 'guest';
  userEmail: string;
  history?: AiChatTurn[];
  extraContext?: { orderCode?: string; currency?: string; country?: string };
}): Promise<{ reply: string; model: string }> {
  const { role, userPrompt, userRole, userEmail, history, extraContext } = params;
  const { cleanPrompt, contents, systemInstruction } = prepareRequest({
    role,
    userPrompt,
    userRole,
    history,
    extraContext,
  });

  const ai = getClient();
  try {
    const { text, model } = await generateHedged(ai, contents, systemInstruction);

    db.prepare(
      'INSERT INTO ai_logs (assistant_role, user_email, prompt_summary, model_used, status) VALUES (?, ?, ?, ?, ?)'
    ).run(role, userEmail, cleanPrompt.slice(0, 120), model, 'Success');

    return { reply: text, model };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err ?? 'Unknown error');
    db.prepare(
      'INSERT INTO ai_logs (assistant_role, user_email, prompt_summary, model_used, status) VALUES (?, ?, ?, ?, ?)'
    ).run(role, userEmail, cleanPrompt.slice(0, 120), PRIMARY_FAST_MODEL, `Error: ${rawMsg.slice(0, 110)}`);
    throw err;
  }
}

export async function streamAiAssistant(params: {
  role: AiAssistantRole;
  userPrompt: string;
  userRole: UserRole | 'guest';
  userEmail: string;
  history?: AiChatTurn[];
  extraContext?: { orderCode?: string; currency?: string; country?: string };
  onChunk: (chunkText: string) => void;
}): Promise<{ reply: string; model: string }> {
  const { role, userPrompt, userRole, userEmail, history, extraContext, onChunk } = params;
  const { cleanPrompt, contents, systemInstruction } = prepareRequest({
    role,
    userPrompt,
    userRole,
    history,
    extraContext,
  });

  const ai = getClient();

  let winnerId: string | null = null;
  const runStreamAttempt = async (
    attemptId: string,
    model: string,
    timeoutMs: number,
    thinkingLevel?: ThinkingLevel
  ): Promise<{ reply: string; model: string }> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error(`Stream timeout after ${timeoutMs}ms`)), timeoutMs);
    let fullText = '';
    try {
      const stream = await ai.models.generateContentStream({
        model,
        contents,
        config: {
          systemInstruction,
          abortSignal: controller.signal,
          ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),
        },
      });
      for await (const chunk of stream) {
        const piece = chunk.text ?? '';
        if (!piece) continue;
        if (winnerId === null) {
          winnerId = attemptId;
        }
        if (winnerId !== attemptId) {
          controller.abort();
          throw new Error('Another stream won');
        }
        fullText += piece;
        onChunk(piece);
      }
      const trimmed = fullText.trim();
      if (!trimmed) throw new Error('Empty stream response.');
      return { reply: trimmed, model };
    } catch (err) {
      if (winnerId === attemptId && fullText.trim()) {
        return { reply: fullText.trim(), model };
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  };

  let primaryFailed = false;
  let wakeFallback: (() => void) | null = null;

  const p1 = runStreamAttempt('p1', PRIMARY_FAST_MODEL, 11000).catch((err) => {
    primaryFailed = true;
    wakeFallback?.();
    throw err;
  });

  const p2 = (async () => {
    if (!primaryFailed && winnerId === null) {
      await new Promise<void>((resolve) => {
        wakeFallback = resolve;
        setTimeout(resolve, 1500);
      });
    }
    if (winnerId !== null) {
      throw new Error('Another stream won');
    }
    return runStreamAttempt('p2', FALLBACK_MODEL, 11000, ThinkingLevel.LOW);
  })();

  try {
    const res = await Promise.any([p1, p2]);
    db.prepare(
      'INSERT INTO ai_logs (assistant_role, user_email, prompt_summary, model_used, status) VALUES (?, ?, ?, ?, ?)'
    ).run(role, userEmail, cleanPrompt.slice(0, 120), res.model, 'Success');
    return res;
  } catch (aggErr) {
    const errors = aggErr instanceof AggregateError ? aggErr.errors : [aggErr];
    const realErr = errors.find((e) => !(e instanceof Error && e.message === 'Another stream won')) || errors[0];
    if (isTransientError(realErr)) {
      await sleep(350);
      winnerId = null;
      try {
        const res2 = await Promise.any([
          runStreamAttempt('r1', PRIMARY_FAST_MODEL, 9000),
          runStreamAttempt('r2', FALLBACK_MODEL, 9500, ThinkingLevel.LOW),
        ]);
        db.prepare(
          'INSERT INTO ai_logs (assistant_role, user_email, prompt_summary, model_used, status) VALUES (?, ?, ?, ?, ?)'
        ).run(role, userEmail, cleanPrompt.slice(0, 120), res2.model, 'Success');
        return res2;
      } catch (aggErr2) {
        const errors2 = aggErr2 instanceof AggregateError ? aggErr2.errors : [aggErr2];
        const finalErr = errors2.find((e) => !(e instanceof Error && e.message === 'Another stream won')) || errors2[0];
        const rawMsg = finalErr instanceof Error ? finalErr.message : String(finalErr ?? 'Unknown error');
        db.prepare(
          'INSERT INTO ai_logs (assistant_role, user_email, prompt_summary, model_used, status) VALUES (?, ?, ?, ?, ?)'
        ).run(role, userEmail, cleanPrompt.slice(0, 120), PRIMARY_FAST_MODEL, `Error: ${rawMsg.slice(0, 110)}`);
        throw finalErr instanceof Error ? finalErr : new Error(rawMsg);
      }
    }

    const rawMsg = realErr instanceof Error ? realErr.message : String(realErr ?? 'Unknown error');
    db.prepare(
      'INSERT INTO ai_logs (assistant_role, user_email, prompt_summary, model_used, status) VALUES (?, ?, ?, ?, ?)'
    ).run(role, userEmail, cleanPrompt.slice(0, 120), PRIMARY_FAST_MODEL, `Error: ${rawMsg.slice(0, 110)}`);
    throw realErr instanceof Error ? realErr : new Error(rawMsg);
  }
}

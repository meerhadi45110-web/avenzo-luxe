import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import type { AiAssistantRole, OrderStatus, ProductStatus, ProductVariant, SiteSettings, UserProfile } from './src/shared/types.ts';
import { formatFriendlyAiError, runAiAssistant, streamAiAssistant, type AiChatTurn } from './src/server/ai.ts';
import {
  db,
  getSiteSettings,
  hashPassword,
  initDatabase,
  logAudit,
  saveSiteSettings,
  verifyPassword,
} from './src/server/db.ts';

initDatabase();

// Safe migration: ensure supplier_sku exists for admin-only original supplier codes
try {
  db.exec(`ALTER TABLE products ADD COLUMN supplier_sku TEXT DEFAULT ''`);
} catch {
  // Column already exists
}

function getNextAvzSku(): string {
  const rows = db.prepare('SELECT sku FROM products').all() as Array<{ sku: string }>;
  let maxNum = 0;
  for (const r of rows) {
    const m = /^AVZ(\d+)$/i.exec(String(r.sku || '').trim());
    if (m) {
      const n = Number(m[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  return `AVZ${String(maxNum + 1).padStart(4, '0')}`;
}

function normalizeStoreAndSupplierSku(
  rawSku: unknown,
  rawSupplierSku: unknown,
  fallbackExistingSku?: string
): {
  sku: string;
  supplier_sku: string;
} {
  const cleanSku = String(rawSku || '').trim().toUpperCase();
  const cleanSupplier = String(rawSupplierSku || '').trim().toUpperCase();
  const existing = String(fallbackExistingSku || '').trim().toUpperCase();

  if (!cleanSku || /^MZ\d+/i.test(cleanSku)) {
    const orig = cleanSupplier || cleanSku || (/^MZ\d+/i.test(existing) ? existing : '');
    const storeCode = /^AVZ\d+$/i.test(existing) ? existing : getNextAvzSku();
    return {
      sku: storeCode,
      supplier_sku: orig,
    };
  }

  return {
    sku: cleanSku,
    supplier_sku: cleanSupplier,
  };
}

// One-time cleanup: move existing supplier codes (like MZ...) into supplier_sku and assign AVZ0001, AVZ0002... as store SKU
try {
  const existingProducts = db
    .prepare('SELECT id, sku, supplier_sku FROM products ORDER BY id ASC')
    .all() as Array<{ id: number; sku: string; supplier_sku: string | null }>;

  let counter = 1;
  const usedSkus = new Set(existingProducts.map((p) => String(p.sku || '').trim().toUpperCase()));

  const updateSkuStmt = db.prepare('UPDATE products SET sku = ?, supplier_sku = ? WHERE id = ?');
  const migrateAllSkus = db.transaction(() => {
    for (const p of existingProducts) {
      const currentSku = String(p.sku || '').trim().toUpperCase();
      const currentSupplier = String(p.supplier_sku || '').trim().toUpperCase();

      if (/^AVZ\d+$/i.test(currentSku)) {
        continue;
      }

      if (/^MZ\d+/i.test(currentSku) || !/^AVENZOLUXE\d+$/i.test(currentSku)) {
        let nextCode = `AVZ${String(counter).padStart(4, '0')}`;
        while (usedSkus.has(nextCode)) {
          counter++;
          nextCode = `AVZ${String(counter).padStart(4, '0')}`;
        }
        usedSkus.add(nextCode);
        counter++;

        const nextOrig = currentSupplier || currentSku;
        updateSkuStmt.run(nextCode, nextOrig, p.id);
      }
    }
  });
  migrateAllSkus();
} catch (err) {
  console.error('SKU migration notice:', err);
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '10mb' }));

// Security headers (iframe-compatible)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const rateBucket = new Map<string, { count: number; resetAt: number }>();
function rateLimit(maxHits: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip}:${req.path}`;
    const now = Date.now();
    const current = rateBucket.get(key);
    if (!current || now > current.resetAt) {
      rateBucket.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (current.count >= maxHits) {
      return res.status(429).json({ error: 'Too many requests. Please wait a moment before retrying.' });
    }
    current.count += 1;
    next();
  };
}

interface AuthedRequest extends Request {
  user?: UserProfile;
  authToken?: string;
}

function isStaffOrAdmin(req?: Request): boolean {
  const user = (req as AuthedRequest | undefined)?.user;
  return Boolean(user && (user.role === 'super_admin' || user.role === 'staff'));
}

function getBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

const RUNTIME_BACKUP_KEY = process.env.BACKUP_ENCRYPTION_KEY
  ? crypto.createHash('sha256').update(process.env.BACKUP_ENCRYPTION_KEY).digest()
  : crypto.randomBytes(32);

function attachUser(req: AuthedRequest, _res: Response, next: NextFunction): void {
  const token = getBearerToken(req);
  if (!token) return next();
  const row = db
    .prepare(
      `SELECT u.id, u.full_name, u.email, u.mobile, u.country, u.role, u.owner_slot, u.mfa_enabled, u.loyalty_points, u.preferred_payment_method, u.created_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ? AND s.expires_at > datetime('now') AND u.is_active = 1`
    )
    .get(token) as (Omit<UserProfile, 'mfa_enabled'> & { mfa_enabled: number }) | undefined;

  if (row) {
    req.user = {
      ...row,
      mfa_enabled: Boolean(row.mfa_enabled),
      loyalty_points: Number(row.loyalty_points ?? 0),
      preferred_payment_method: String(row.preferred_payment_method || 'Cash on Delivery'),
    };
    req.authToken = token;
  }
  next();
}

app.use(attachUser);

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.user || (req.user.role !== 'super_admin' && req.user.role !== 'staff')) {
    return res.status(403).json({ error: 'Forbidden: Admin privileges required.' });
  }
  next();
}

function createSession(userId: number, role: string, deviceInfo: string): string {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare(
    `INSERT INTO sessions (token, user_id, role, device_info, expires_at)
     VALUES (?, ?, ?, ?, datetime('now', '+7 days'))`
  ).run(token, userId, role, deviceInfo.slice(0, 120));
  return token;
}

function serializeProduct(row: Record<string, unknown>, includePrivateSku = false) {
  const stats = db
    .prepare('SELECT COALESCE(AVG(rating), 5.0) as avg_r, COUNT(*) as cnt FROM reviews WHERE product_id = ?')
    .get(row.id) as { avg_r: number; cnt: number };

  const primaryImg = String(row.image_url);
  let gallery: string[] = [];
  try {
    gallery = JSON.parse(String(row.gallery_json || '[]'));
  } catch {
    gallery = [];
  }
  if (!gallery.includes(primaryImg)) gallery = [primaryImg, ...gallery];

  let variants = [];
  try {
    variants = JSON.parse(String(row.variants_json || '[]'));
  } catch {
    variants = [];
  }

  return {
    id: Number(row.id),
    sku: String(row.sku),
    ...(includePrivateSku ? { supplier_sku: String(row.supplier_sku || '') } : {}),
    name: String(row.name),
    brand: String(row.brand),
    category_slug: String(row.category_slug),
    subcategory: String(row.subcategory),
    description: String(row.description),
    original_price_pkr: Number(row.original_price_pkr),
    selling_price_pkr: Number(row.selling_price_pkr),
    stock: Number(row.stock),
    sizes: JSON.parse(String(row.sizes_json || '[]')),
    colors: JSON.parse(String(row.colors_json || '[]')),
    variants,
    weight_kg: Number(row.weight_kg),
    specs: JSON.parse(String(row.specs_json || '{}')),
    delivery_info: String(row.delivery_info),
    return_info: String(row.return_info),
    image_url: primaryImg,
    gallery,
    video_url: String(row.video_url || ''),
    badge: String(row.badge),
    status: String(row.status) as ProductStatus,
    supplier_id: row.supplier_id ? Number(row.supplier_id) : null,
    seller_id: row.seller_id ? Number(row.seller_id) : null,
    wholesale_cost_pkr: Number(row.wholesale_cost_pkr),
    moq: Number(row.moq),
    affiliate_url: String(row.affiliate_url || ''),
    affiliate_partner: String(row.affiliate_partner || ''),
    rating_avg: Number(Number(stats.avg_r).toFixed(1)),
    rating_count: Number(stats.cnt),
    created_at: String(row.created_at),
  };
}

function serializeOrder(row: Record<string, unknown>, includeEvents = false) {
  const events = includeEvents
    ? (db.prepare('SELECT * FROM order_events WHERE order_id = ? ORDER BY id ASC').all(row.id) as unknown[])
    : undefined;
  return {
    id: Number(row.id),
    order_code: String(row.order_code),
    user_id: row.user_id ? Number(row.user_id) : null,
    customer_name: String(row.customer_name),
    email: String(row.email),
    phone: String(row.phone),
    country: 'PK',
    city: String(row.city),
    address: String(row.address),
    postal_code: String(row.postal_code),
    currency: 'PKR',
    exchange_rate: 1,
    subtotal_pkr: Number(row.subtotal_pkr),
    discount_pkr: Number(row.discount_pkr),
    delivery_fee_pkr: Number(row.delivery_fee_pkr),
    delivery_method: (row.delivery_method === 'express' ? 'express' : 'standard') as 'standard' | 'express',
    tax_pkr: Number(row.tax_pkr || 0),
    total_pkr: Number(row.total_pkr),
    coupon_code: row.coupon_code ? String(row.coupon_code) : null,
    loyalty_points_used: Number(row.loyalty_points_used || 0),
    loyalty_discount_pkr: Number(row.loyalty_discount_pkr || 0),
    payment_method: String(row.payment_method),
    payment_status: String(row.payment_status),
    order_status: String(row.order_status) as OrderStatus,
    courier_name: String(row.courier_name),
    tracking_number: String(row.tracking_number),
    estimated_delivery: String(row.estimated_delivery),
    risk_flag: String(row.risk_flag || 'Normal'),
    items: JSON.parse(String(row.items_json || '[]')),
    events,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

// Shipping & currency locked exclusively to Pakistan ('PK') and PKR
// Fixed PKR 250 delivery charge across all products/orders:
// covers far locations, while any lower actual supplier/handling cost stays as store margin.
const FIXED_STORE_DELIVERY_PKR = 250;

function calculateShippingAndTax(
  _countryCode: string,
  _netSubtotalPkr: number,
  _totalWeightKg: number,
  _deliveryMethod: 'standard' | 'express' = 'standard'
) {
  return { deliveryFeePkr: FIXED_STORE_DELIVERY_PKR, taxPkr: 0 };
}

// ==========================================
// PWA MANIFEST, ICON & SERVICE WORKER
// ==========================================

app.get('/manifest.json', (_req, res) => {
  res.type('application/manifest+json').json({
    name: 'AVENZO LUXE',
    short_name: 'AVENZO',
    description: 'Beyond Luxury. Beyond Style.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#F7F4ED',
    theme_color: '#101010',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any maskable',
      },
    ],
  });
});

app.get('/icon.svg', (_req, res) => {
  res.type('image/svg+xml').send(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
      <rect width="128" height="128" rx="24" fill="#101010"/>
      <rect x="10" y="10" width="108" height="108" rx="18" fill="none" stroke="#D6AD55" stroke-width="2.5"/>
      <text x="64" y="82" text-anchor="middle" font-family="Georgia, serif" font-size="60" font-weight="700" fill="#D6AD55">A</text>
    </svg>`
  );
});

app.get('/sw.js', (_req, res) => {
  res.type('application/javascript').send(
    `self.addEventListener('install', (event) => {
      self.skipWaiting();
    });
    self.addEventListener('activate', (event) => {
      event.waitUntil(self.clients.claim());
    });
    self.addEventListener('fetch', (event) => {
      if (event.request.mode === 'navigate') {
        event.respondWith(
          fetch(event.request).catch(() => caches.match('/'))
        );
      }
    });`
  );
});

// ==========================================
// SEO ROUTES (robots.txt & sitemap.xml)
// ==========================================

app.get('/robots.txt', (req, res) => {
  const baseUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
  res.type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /api/admin/\nSitemap: ${baseUrl}/sitemap.xml\n`);
});

app.get('/sitemap.xml', (req, res) => {
  const baseUrl = (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
  const cats = db.prepare('SELECT slug FROM categories WHERE is_visible = 1').all() as Array<{ slug: string }>;
  const prods = db.prepare("SELECT sku, created_at FROM products WHERE status = 'Active'").all() as Array<{
    sku: string;
    created_at: string;
  }>;

  const urls = [
    `<url><loc>${baseUrl}/</loc><changefreq>daily</changefreq><priority>1.0</priority></url>`,
    ...cats.map((c) => `<url><loc>${baseUrl}/?category=${encodeURIComponent(c.slug)}</loc><changefreq>weekly</changefreq></url>`),
    ...prods.map((p) => `<url><loc>${baseUrl}/?sku=${encodeURIComponent(p.sku)}</loc><changefreq>weekly</changefreq></url>`),
  ];

  res.type('application/xml').send(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>`
  );
});

// ==========================================
// PUBLIC & STOREFRONT ROUTES
// ==========================================

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'AVENZO LUXE Shared API', version: '2.0', timestamp: new Date().toISOString() });
});

app.get('/api/storefront/bootstrap', (req, res) => {
  const rawSettings = getSiteSettings();
  const rawAnnouncement = String(rawSettings.announcement_text || '');
  const cleanedAnnouncement =
    !rawAnnouncement.trim() || /25,000|25000|DHL Express/i.test(rawAnnouncement)
      ? 'Cash on Delivery across Pakistan · Standard Delivery PKR 250'
      : rawAnnouncement;

  const settings: SiteSettings = {
    ...rawSettings,
    announcement_text: cleanedAnnouncement,
    pk_standard_delivery_pkr: FIXED_STORE_DELIVERY_PKR,
    pk_free_shipping_threshold_pkr: 0,
    active_countries: ['PK'],
    currency_rates_from_pkr: { PKR: 1, USD: 1, GBP: 1, AED: 1, EUR: 1, SAR: 1 },
  };
  const categories = (
    db.prepare('SELECT * FROM categories WHERE is_visible = 1 ORDER BY sort_order ASC').all() as Array<Record<string, unknown>>
  ).map((c) => ({
    id: Number(c.id),
    slug: String(c.slug),
    name: String(c.name),
    subcategories: JSON.parse(String(c.subcategories_json || '[]')),
    description: String(c.description),
    is_visible: Boolean(c.is_visible),
    sort_order: Number(c.sort_order),
  }));

  const includePrivateSku = isStaffOrAdmin(req);
  const products = (
    db.prepare("SELECT * FROM products WHERE status IN ('Active', 'Out of Stock') ORDER BY id ASC").all() as Array<
      Record<string, unknown>
    >
  ).map((r) => serializeProduct(r, includePrivateSku));

  const reviews = db
    .prepare(
      `SELECT r.*, p.name as product_name
       FROM reviews r
       JOIN products p ON p.id = r.product_id
       ORDER BY r.id DESC LIMIT 12`
    )
    .all();

  res.json({ settings, categories, products, reviews });
});

app.get('/api/products/:id/reviews', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid product ID' });
  const reviews = db.prepare('SELECT * FROM reviews WHERE product_id = ? ORDER BY id DESC').all(id);
  res.json({ reviews });
});

app.post('/api/products/:id/reviews', requireAuth, (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const { rating, comment } = req.body as { rating?: number; comment?: string };
  if (!Number.isInteger(id) || !rating || rating < 1 || rating > 5 || !comment?.trim()) {
    return res.status(400).json({ error: 'Please provide a valid rating (1-5) and review comment.' });
  }
  const prod = db.prepare('SELECT id FROM products WHERE id = ?').get(id);
  if (!prod) return res.status(404).json({ error: 'Product not found.' });

  const hasOrdered = db
    .prepare("SELECT id FROM orders WHERE user_id = ? AND items_json LIKE ? AND order_status != 'Cancelled'")
    .get(req.user!.id, `%"product_id":${id}%`);

  db.prepare(
    'INSERT INTO reviews (product_id, user_id, author_name, rating, comment, verified_purchase) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(id, req.user!.id, `${req.user!.full_name} · PK`, Math.round(rating), comment.trim().slice(0, 600), hasOrdered ? 1 : 0);

  const reviews = db.prepare('SELECT * FROM reviews WHERE product_id = ? ORDER BY id DESC').all(id);
  res.status(201).json({ reviews });
});

app.post('/api/products/:id/alert', rateLimit(15, 60_000), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const { email, alert_type, target_price_pkr } = req.body as {
    email?: string;
    alert_type?: 'price_drop' | 'back_in_stock';
    target_price_pkr?: number;
  };
  const cleanEmail = (req.user?.email || email || '').trim().toLowerCase();
  if (!Number.isInteger(id) || !cleanEmail || !cleanEmail.includes('@')) {
    return res.status(400).json({ error: 'Valid product ID and email address are required.' });
  }
  const prod = db.prepare('SELECT id, name FROM products WHERE id = ?').get(id) as { id: number; name: string } | undefined;
  if (!prod) return res.status(404).json({ error: 'Product not found.' });

  const normalizedType = alert_type === 'back_in_stock' ? 'back_in_stock' : 'price_drop';
  db.prepare(
    'INSERT INTO product_alerts (product_id, email, alert_type, target_price_pkr) VALUES (?, ?, ?, ?)'
  ).run(id, cleanEmail, normalizedType, target_price_pkr ? Math.max(100, Math.round(Number(target_price_pkr))) : null);

  res.status(201).json({
    ok: true,
    message:
      normalizedType === 'back_in_stock'
        ? `Restock notification registered for ${prod.name}.`
        : `Price-drop alert registered for ${prod.name}.`,
  });
});

app.post('/api/coupons/validate', (req, res) => {
  const { code, subtotalPkr } = req.body as { code?: string; subtotalPkr?: number };
  const cleanCode = (code || '').trim().toUpperCase();
  const row = db
    .prepare('SELECT * FROM coupons WHERE code = ? AND is_active = 1')
    .get(cleanCode) as { code: string; discount_type: string; value: number; min_order_pkr: number } | undefined;

  if (!row) return res.status(404).json({ error: 'Coupon code is invalid or expired.' });
  const sub = Number(subtotalPkr || 0);
  if (sub < row.min_order_pkr) {
    return res.status(400).json({ error: `Minimum order of PKR ${row.min_order_pkr.toLocaleString()} required for ${row.code}.` });
  }
  const discountPkr =
    row.discount_type === 'percent' ? Math.round((sub * row.value) / 100) : Math.min(sub, Math.round(row.value));
  res.json({ code: row.code, discountPkr });
});

app.post('/api/checkout/quote', (req, res) => {
  const { netSubtotalPkr, totalWeightKg, deliveryMethod } = req.body as {
    country?: string;
    netSubtotalPkr?: number;
    totalWeightKg?: number;
    deliveryMethod?: 'standard' | 'express';
  };
  const method = deliveryMethod === 'express' ? 'express' : 'standard';
  res.json(
    calculateShippingAndTax(
      'PK',
      Math.max(0, Number(netSubtotalPkr || 0)),
      Math.max(0, Number(totalWeightKg || 0)),
      method
    )
  );
});

app.post('/api/orders', (req: AuthedRequest, res) => {
  const {
    customer_name,
    email,
    phone,
    city,
    address,
    postal_code,
    coupon_code,
    use_loyalty_points,
    delivery_method,
    cart_reminder_consent,
    payment_method,
    items,
  } = req.body as {
    customer_name?: string;
    email?: string;
    phone?: string;
    country?: string;
    city?: string;
    address?: string;
    postal_code?: string;
    currency?: string;
    coupon_code?: string;
    use_loyalty_points?: boolean;
    delivery_method?: 'standard' | 'express';
    cart_reminder_consent?: boolean;
    payment_method?: string;
    items?: Array<{ product_id: number; quantity: number; selectedSize: string; selectedColor: string; giftWrap?: boolean }>;
  };

  if (!customer_name?.trim() || !email?.trim() || !phone?.trim() || !city?.trim() || !address?.trim()) {
    return res.status(400).json({ error: 'Please complete all required delivery contact and address fields.' });
  }
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Your shopping bag is empty.' });
  }
  const allowedMethods = ['Cash on Delivery', 'Bank Transfer', 'Debit / Credit Card', 'Easypaisa', 'JazzCash'];
  if (!payment_method || !allowedMethods.includes(payment_method)) {
    return res.status(400).json({ error: 'Please choose a supported payment method.' });
  }

  // Country & currency locked exclusively to Pakistan ('PK') and 'PKR'
  const destCountry = 'PK';
  const targetCurrency = 'PKR';
  const exchangeRate = 1;

  try {
    const orderResult = db.transaction(() => {
      let subtotalPkr = 0;
      let totalQty = 0;
      let totalWeightKg = 0;
      const verifiedItems: Array<Record<string, unknown>> = [];

      for (const line of items) {
        const qty = Math.max(1, Math.min(20, Math.floor(Number(line.quantity))));
        const prod = db.prepare('SELECT * FROM products WHERE id = ?').get(line.product_id) as
          | Record<string, unknown>
          | undefined;
        if (!prod || prod.status !== 'Active') {
          throw new Error(`Product ID ${line.product_id} is currently unavailable.`);
        }
        const selSize = String(line.selectedSize || 'Standard');
        const selColor = String(line.selectedColor || 'Signature');
        let variants: ProductVariant[] = [];
        try {
          variants = JSON.parse(String(prod.variants_json || '[]')) as ProductVariant[];
        } catch {
          variants = [];
        }
        const matchedVariantIndex = variants.findIndex(
          (v) => v.size === selSize && v.color === selColor
        );
        const matchedVariant = matchedVariantIndex >= 0 ? variants[matchedVariantIndex] : null;

        const stock = Number(prod.stock);
        const availableStock = matchedVariant ? Math.min(stock, Number(matchedVariant.stock)) : stock;
        if (availableStock < qty) {
          throw new Error(`Insufficient stock for "${prod.name}" (${selSize} · ${selColor}). Remaining: ${availableStock}.`);
        }

        const basePrice = Number(prod.selling_price_pkr);
        const unitPrice = matchedVariant
          ? Math.max(100, basePrice + Number(matchedVariant.price_delta_pkr || 0))
          : basePrice;
        subtotalPkr += unitPrice * qty;
        totalQty += qty;
        totalWeightKg += Number(prod.weight_kg || 0.5) * qty;

        const newStock = stock - qty;
        if (matchedVariant) {
          variants[matchedVariantIndex] = {
            ...matchedVariant,
            stock: Math.max(0, Number(matchedVariant.stock) - qty),
          };
        }
        db.prepare('UPDATE products SET stock = ?, status = ?, variants_json = ? WHERE id = ?').run(
          newStock,
          newStock === 0 ? 'Out of Stock' : 'Active',
          JSON.stringify(variants),
          prod.id
        );

        verifiedItems.push({
          product_id: Number(prod.id),
          sku: String(prod.sku),
          name: String(prod.name),
          brand: String(prod.brand),
          quantity: qty,
          unit_price_pkr: unitPrice,
          selectedSize: selSize,
          selectedColor: selColor,
          giftWrap: Boolean(line.giftWrap),
          image_url: String(prod.image_url),
        });
      }

      let discountPkr = 0;
      let appliedCoupon: string | null = null;
      if (coupon_code?.trim()) {
        const cRow = db
          .prepare('SELECT * FROM coupons WHERE code = ? AND is_active = 1')
          .get(coupon_code.trim().toUpperCase()) as
          | { code: string; discount_type: string; value: number; min_order_pkr: number }
          | undefined;
        if (cRow && subtotalPkr >= cRow.min_order_pkr) {
          appliedCoupon = cRow.code;
          discountPkr =
            cRow.discount_type === 'percent'
              ? Math.round((subtotalPkr * cRow.value) / 100)
              : Math.min(subtotalPkr, Math.round(rowDiscount(cRow.value)));
        }
      }

      let loyaltyPointsUsed = 0;
      let loyaltyDiscountPkr = 0;
      if (req.user && use_loyalty_points) {
        const uRow = db.prepare('SELECT loyalty_points FROM users WHERE id = ?').get(req.user.id) as
          | { loyalty_points: number }
          | undefined;
        const availablePts = Number(uRow?.loyalty_points || 0);
        const maxRedeemDiscount = Math.floor(Math.max(0, subtotalPkr - discountPkr) * 0.2);
        const maxUsablePts = Math.floor(maxRedeemDiscount / 20);
        loyaltyPointsUsed = Math.min(availablePts, maxUsablePts);
        loyaltyDiscountPkr = loyaltyPointsUsed * 20;
      }

      const shippingMethod: 'standard' | 'express' = delivery_method === 'express' ? 'express' : 'standard';
      const netAfterDiscount = Math.max(0, subtotalPkr - discountPkr - loyaltyDiscountPkr);
      const { deliveryFeePkr, taxPkr } = calculateShippingAndTax(destCountry, netAfterDiscount, totalWeightKg, shippingMethod);
      const totalPkr = Math.max(0, netAfterDiscount + deliveryFeePkr + taxPkr);

      const isHighRisk = totalPkr > 500000 || totalQty >= 8 || (payment_method === 'Cash on Delivery' && totalPkr > 150000);
      const riskFlag = isHighRisk ? 'High-Value Verification' : 'Normal';

      const orderCode = `AVZ-2026-${Math.floor(1100 + Math.random() * 8800)}`;
      const courier = 'TCS Priority';
      const initialStatus: OrderStatus = isHighRisk
        ? 'Under Verification'
        : payment_method === 'Cash on Delivery'
        ? 'Confirmed'
        : 'Under Verification';
      const paymentStatus = payment_method === 'Cash on Delivery' ? 'Pending' : 'Authorized';
      const leadDays = shippingMethod === 'express' ? 1 : 2;
      const estDate = new Date(Date.now() + leadDays * 86400000).toISOString().slice(0, 10);

      const ins = db
        .prepare(
          `INSERT INTO orders (
            order_code, user_id, customer_name, email, phone, country, city, address, postal_code,
            currency, exchange_rate, subtotal_pkr, discount_pkr, loyalty_points_used, loyalty_discount_pkr,
            delivery_fee_pkr, delivery_method, cart_reminder_consent, tax_pkr, total_pkr,
            coupon_code, payment_method, payment_status, order_status, courier_name,
            tracking_number, estimated_delivery, risk_flag, items_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          orderCode,
          req.user?.id ?? null,
          customer_name.trim().slice(0, 120),
          email.trim().toLowerCase().slice(0, 160),
          phone.trim().slice(0, 40),
          destCountry,
          city.trim().slice(0, 80),
          address.trim().slice(0, 300),
          (postal_code || '00000').trim().slice(0, 20),
          targetCurrency,
          exchangeRate,
          subtotalPkr,
          discountPkr,
          loyaltyPointsUsed,
          loyaltyDiscountPkr,
          deliveryFeePkr,
          shippingMethod,
          cart_reminder_consent ? 1 : 0,
          taxPkr,
          totalPkr,
          appliedCoupon,
          payment_method,
          paymentStatus,
          initialStatus,
          courier,
          '',
          estDate,
          riskFlag,
          JSON.stringify(verifiedItems)
        );

      if (req.user) {
        const earnedPts = Math.max(10, Math.floor(totalPkr / 1000));
        db.prepare('UPDATE users SET loyalty_points = MAX(0, loyalty_points - ? + ?) WHERE id = ?').run(
          loyaltyPointsUsed,
          earnedPts,
          req.user.id
        );
      }

      db.prepare('INSERT INTO order_events (order_id, status, note, actor) VALUES (?, ?, ?, ?)').run(
        ins.lastInsertRowid,
        initialStatus,
        `Order submitted (${payment_method} · PKR)${isHighRisk ? ' — Flagged for manual verification' : ''}.`,
        req.user?.email || 'Guest Checkout'
      );

      const created = db.prepare('SELECT * FROM orders WHERE id = ?').get(ins.lastInsertRowid) as Record<string, unknown>;
      return serializeOrder(created, true);
    })();

    res.status(201).json({ order: orderResult });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to place order.' });
  }
});

function rowDiscount(val: number): number {
  return Math.max(0, Math.round(Number(val || 0)));
}

app.get('/api/orders/track/:code', (req, res) => {
  const code = (req.params.code || '').trim().toUpperCase();
  if (!code) return res.status(400).json({ error: 'Order code is required.' });
  const row = db.prepare('SELECT * FROM orders WHERE UPPER(order_code) = ?').get(code) as
    | Record<string, unknown>
    | undefined;
  if (!row) return res.status(404).json({ error: `No order found with reference ${code}.` });
  res.json({ order: serializeOrder(row, true) });
});

app.get('/api/policies', (_req, res) => {
  res.json({
    return_policy: {
      title: 'Return & Refund Policy',
      window_days: 14,
      parfum_window_days: 7,
      summary:
        'Unworn items with original security tags, dust bags, and unbroken fragrance cellophane seals may be returned or exchanged within 14 days of delivery (7 days for sealed parfums).',
      refund_sla: '3-5 business days after warehouse quality inspection.',
    },
    shipping_policy: {
      title: 'Domestic Shipping Policy (Pakistan · PKR Only)',
      pakistan_couriers: ['TCS Priority', 'Leopards Courier', 'M&P Logistics', 'Pakistan Post'],
      international_couriers: [],
      currency: 'PKR',
      pakistan_free_threshold_pkr: 0,
      pakistan_standard_fee_pkr: FIXED_STORE_DELIVERY_PKR,
      pakistan_express_surcharge_pkr: 0,
    },
    privacy_policy:
      'AVENZO LUXE hashes account passwords using salted scrypt cryptography, authenticates via HTTPS Bearer tokens, never stores raw card credentials, and supports immediate account deletion.',
    terms_and_conditions:
      'Orders undergo real-time stock verification in PKR. High-value refunds (> PKR 50,000) and Maintenance Mode changes require dual-owner Super Admin approval.',
  });
});

app.post('/api/orders/:code/return-request', (req: AuthedRequest, res) => {
  const code = (req.params.code || '').trim().toUpperCase();
  const { email, reason, request_type } = req.body as {
    email?: string;
    reason?: string;
    request_type?: 'return' | 'exchange';
  };
  const row = db.prepare('SELECT * FROM orders WHERE UPPER(order_code) = ?').get(code) as
    | Record<string, unknown>
    | undefined;
  if (!row) return res.status(404).json({ error: 'Order not found.' });

  const ownerMatch =
    (req.user &&
      (req.user.role === 'super_admin' ||
        req.user.role === 'staff' ||
        Number(row.user_id) === req.user.id ||
        String(row.email).toLowerCase() === req.user.email.toLowerCase())) ||
    (email && email.trim().toLowerCase() === String(row.email).toLowerCase());
  if (!ownerMatch) {
    return res.status(403).json({ error: 'Verify the order email address or sign in to submit a return or exchange request.' });
  }
  if (!reason?.trim()) return res.status(400).json({ error: 'Please specify a reason for your return or exchange request.' });

  const kind = request_type === 'exchange' ? 'Exchange' : 'Return';
  db.prepare("UPDATE orders SET order_status = 'Return Requested', updated_at = datetime('now') WHERE id = ?").run(row.id);
  db.prepare('INSERT INTO order_events (order_id, status, note, actor) VALUES (?, ?, ?, ?)').run(
    row.id,
    'Return Requested',
    `Customer ${kind.toLowerCase()} request logged: ${reason.trim().slice(0, 240)}`,
    req.user?.email || String(row.email)
  );
  logAudit(req.user?.email || String(row.email), req.user?.role || 'customer', 'ORDER_RETURN_REQUESTED', code, `${kind}: ${reason.trim().slice(0, 120)}`);
  const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(row.id) as Record<string, unknown>;
  res.json({ order: serializeOrder(updated, true) });
});

app.post('/api/orders/:code/cancel', (req: AuthedRequest, res) => {
  const code = (req.params.code || '').trim().toUpperCase();
  const { email, reason } = req.body as { email?: string; reason?: string };
  const row = db.prepare('SELECT * FROM orders WHERE UPPER(order_code) = ?').get(code) as
    | Record<string, unknown>
    | undefined;
  if (!row) return res.status(404).json({ error: 'Order not found.' });

  const ownerMatch =
    (req.user && (Number(row.user_id) === req.user.id || String(row.email).toLowerCase() === req.user.email.toLowerCase())) ||
    (email && email.trim().toLowerCase() === String(row.email).toLowerCase());
  if (!ownerMatch) {
    return res.status(403).json({ error: 'Verify the order email address or sign in to cancel this order.' });
  }

  const cancellable = ['New', 'Under Verification', 'Confirmed', 'On Hold'];
  if (!cancellable.includes(String(row.order_status))) {
    return res.status(400).json({
      error: `Orders in "${row.order_status}" stage cannot be self-cancelled; please request a return after delivery.`,
    });
  }

  db.transaction(() => {
    const items = JSON.parse(String(row.items_json || '[]')) as Array<{
      product_id: number;
      quantity: number;
      selectedSize: string;
      selectedColor: string;
    }>;
    for (const item of items) {
      const prod = db.prepare('SELECT id, stock, variants_json FROM products WHERE id = ?').get(item.product_id) as
        | { id: number; stock: number; variants_json: string }
        | undefined;
      if (prod) {
        let variants: ProductVariant[] = [];
        try {
          variants = JSON.parse(prod.variants_json || '[]') as ProductVariant[];
        } catch {
          variants = [];
        }
        const vIdx = variants.findIndex((v) => v.size === item.selectedSize && v.color === item.selectedColor);
        if (vIdx >= 0) {
          variants[vIdx] = { ...variants[vIdx], stock: Number(variants[vIdx].stock) + Number(item.quantity) };
        }
        const restoredStock = Number(prod.stock) + Number(item.quantity);
        db.prepare("UPDATE products SET stock = ?, status = 'Active', variants_json = ? WHERE id = ?").run(
          restoredStock,
          JSON.stringify(variants),
          prod.id
        );
      }
    }
    db.prepare("UPDATE orders SET order_status = 'Cancelled', updated_at = datetime('now') WHERE id = ?").run(row.id);
    db.prepare('INSERT INTO order_events (order_id, status, note, actor) VALUES (?, ?, ?, ?)').run(
      row.id,
      'Cancelled',
      `Cancelled by customer${reason?.trim() ? `: ${reason.trim().slice(0, 180)}` : '.'}`,
      req.user?.email || String(row.email)
    );
    logAudit(req.user?.email || String(row.email), req.user?.role || 'customer', 'ORDER_CANCELLED', code, 'Self-service cancellation & stock restored.');
  })();

  const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(row.id) as Record<string, unknown>;
  res.json({ order: serializeOrder(updated, true) });
});

app.post('/api/newsletter', (req, res) => {
  const { email } = req.body as { email?: string };
  if (!email || !email.includes('@')) return res.status(400).json({ error: 'Please enter a valid email address.' });
  db.prepare('INSERT OR IGNORE INTO newsletter_subscribers (email) VALUES (?)').run(email.trim().toLowerCase());
  res.json({ ok: true, message: 'Welcome to the AVENZO LUXE private dispatch list.' });
});

app.post('/api/support/tickets', (req: AuthedRequest, res) => {
  const { email, subject, message } = req.body as { email?: string; subject?: string; message?: string };
  const sender = (req.user?.email || email || '').trim().toLowerCase();
  if (!sender || !subject?.trim() || !message?.trim()) {
    return res.status(400).json({ error: 'Email, subject, and message are required.' });
  }
  db.prepare('INSERT INTO support_tickets (user_email, subject, message) VALUES (?, ?, ?)').run(
    sender,
    subject.trim().slice(0, 140),
    message.trim().slice(0, 1500)
  );
  res.status(201).json({ ok: true, message: 'Concierge ticket logged. Our client advisory desk will respond shortly.' });
});

// ==========================================
// AUTHENTICATION, SAVED ADDRESSES & SELLER PORTAL
// ==========================================

app.get('/api/auth/admin-status', (_req, res) => {
  const owners = db
    .prepare("SELECT owner_slot, email, full_name FROM users WHERE role = 'super_admin' AND owner_slot IN ('owner_1','owner_2')")
    .all() as Array<{ owner_slot: 'owner_1' | 'owner_2'; email: string; full_name: string }>;

  const owner1Claimed = Boolean(owners.find((o) => o.owner_slot === 'owner_1')) || Boolean(process.env.ADMIN_1_PASSCODE);
  const owner2Claimed = Boolean(owners.find((o) => o.owner_slot === 'owner_2')) || Boolean(process.env.ADMIN_2_PASSCODE);

  res.json({
    owner1Claimed,
    owner2Claimed,
    claimedOwners: owners.map((o) => ({ slot: o.owner_slot, email: o.email, full_name: o.full_name })),
  });
});

app.post('/api/auth/claim-admin', rateLimit(10, 60_000), (req, res) => {
  const { owner_slot, full_name, email, password } = req.body as {
    owner_slot?: 'owner_1' | 'owner_2';
    full_name?: string;
    email?: string;
    password?: string;
  };
  if (owner_slot !== 'owner_1' && owner_slot !== 'owner_2') {
    return res.status(400).json({ error: 'Invalid Super Admin slot.' });
  }
  if (!full_name?.trim() || !email?.includes('@') || !password || password.length < 10) {
    return res.status(400).json({ error: 'Full name, valid email, and a strong password (min 10 characters) are required.' });
  }

  const existingSlot = db.prepare('SELECT id FROM users WHERE owner_slot = ?').get(owner_slot);
  if (existingSlot) {
    return res.status(409).json({ error: `Super Admin slot ${owner_slot} is already claimed.` });
  }

  const cleanEmail = email.trim().toLowerCase();
  const existingEmail = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
  if (existingEmail) {
    return res.status(409).json({ error: 'This email is already registered.' });
  }

  const passwordHash = hashPassword(password);
  const info = db
    .prepare(
      `INSERT INTO users (full_name, email, mobile, country, password_hash, role, owner_slot, mfa_enabled)
       VALUES (?, ?, '', 'PK', ?, 'super_admin', ?, 1)`
    )
    .run(full_name.trim(), cleanEmail, passwordHash, owner_slot);

  const user = db.prepare('SELECT id, full_name, email, mobile, country, role, owner_slot, mfa_enabled, created_at FROM users WHERE id = ?').get(info.lastInsertRowid) as Omit<UserProfile, 'mfa_enabled'> & { mfa_enabled: number };
  const token = createSession(user.id, 'super_admin', req.headers['user-agent'] || 'Admin Console');
  logAudit(cleanEmail, 'super_admin', 'CLAIM_SUPER_ADMIN', owner_slot, 'First-run Super Admin account claimed and protected.');

  res.status(201).json({
    token,
    user: { ...user, mfa_enabled: Boolean(user.mfa_enabled) },
  });
});

app.post('/api/auth/register', rateLimit(15, 60_000), (req, res) => {
  const { full_name, email, mobile, password } = req.body as {
    full_name?: string;
    email?: string;
    mobile?: string;
    country?: string;
    password?: string;
  };
  if (!full_name?.trim() || !email?.includes('@') || !password || password.length < 8) {
    return res.status(400).json({ error: 'Name, valid email, and password (at least 8 characters) are required.' });
  }
  const cleanEmail = email.trim().toLowerCase();
  const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
  if (exists) return res.status(409).json({ error: 'An account with this email already exists.' });

  const info = db
    .prepare(
      `INSERT INTO users (full_name, email, mobile, country, password_hash, role)
       VALUES (?, ?, ?, 'PK', ?, 'customer')`
    )
    .run(full_name.trim(), cleanEmail, (mobile || '').trim(), hashPassword(password));

  const user = db.prepare('SELECT id, full_name, email, mobile, country, role, owner_slot, mfa_enabled, created_at FROM users WHERE id = ?').get(info.lastInsertRowid) as Omit<UserProfile, 'mfa_enabled'> & { mfa_enabled: number };
  const token = createSession(user.id, 'customer', req.headers['user-agent'] || 'Web');
  res.status(201).json({ token, user: { ...user, mfa_enabled: Boolean(user.mfa_enabled) } });
});

app.post('/api/auth/login', rateLimit(20, 60_000), (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string };
  if (!email?.trim() || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }
  const cleanEmail = email.trim().toLowerCase();
  const userRow = db
    .prepare('SELECT * FROM users WHERE email = ? AND is_active = 1')
    .get(cleanEmail) as (Record<string, unknown> & { id: number; password_hash: string; role: string; owner_slot: string | null }) | undefined;

  const envPass1 = process.env.ADMIN_1_PASSCODE;
  const envPass2 = process.env.ADMIN_2_PASSCODE;
  if (!userRow) {
    if (envPass1 && cleanEmail === 'founder@avenzoluxe.com' && password === envPass1) {
      const info = db
        .prepare("INSERT INTO users (full_name, email, country, password_hash, role, owner_slot, mfa_enabled) VALUES ('Super Admin Owner 1', ?, 'PK', ?, 'super_admin', 'owner_1', 1)")
        .run(cleanEmail, hashPassword(password));
      const newUser = db.prepare('SELECT id, full_name, email, mobile, country, role, owner_slot, mfa_enabled, created_at FROM users WHERE id = ?').get(info.lastInsertRowid) as Omit<UserProfile, 'mfa_enabled'> & { mfa_enabled: number };
      const token = createSession(newUser.id, 'super_admin', req.headers['user-agent'] || 'Web');
      return res.json({ token, user: { ...newUser, mfa_enabled: Boolean(newUser.mfa_enabled) } });
    }
    if (envPass2 && cleanEmail === 'cofounder@avenzoluxe.com' && password === envPass2) {
      const info = db
        .prepare("INSERT INTO users (full_name, email, country, password_hash, role, owner_slot, mfa_enabled) VALUES ('Super Admin Owner 2', ?, 'PK', ?, 'super_admin', 'owner_2', 1)")
        .run(cleanEmail, hashPassword(password));
      const newUser = db.prepare('SELECT id, full_name, email, mobile, country, role, owner_slot, mfa_enabled, created_at FROM users WHERE id = ?').get(info.lastInsertRowid) as Omit<UserProfile, 'mfa_enabled'> & { mfa_enabled: number };
      const token = createSession(newUser.id, 'super_admin', req.headers['user-agent'] || 'Web');
      return res.json({ token, user: { ...newUser, mfa_enabled: Boolean(newUser.mfa_enabled) } });
    }
    return res.status(401).json({ error: 'Invalid credentials.' });
  }

  const envOverrideValid =
    (userRow.owner_slot === 'owner_1' && envPass1 && password === envPass1) ||
    (userRow.owner_slot === 'owner_2' && envPass2 && password === envPass2);

  if (!envOverrideValid && !verifyPassword(password, userRow.password_hash)) {
    logAudit(cleanEmail, String(userRow.role), 'LOGIN_FAILED', 'auth', 'Invalid password attempt.');
    return res.status(401).json({ error: 'Invalid credentials.' });
  }

  if (userRow.mfa_enabled) {
    const otp = String(crypto.randomInt(100000, 999999));
    const challengeToken = crypto.randomBytes(24).toString('hex');
    db.prepare(
      "INSERT INTO login_challenges (user_id, challenge_token, otp_hash, expires_at) VALUES (?, ?, ?, datetime('now', '+10 minutes'))"
    ).run(userRow.id, challengeToken, hashPassword(otp));
    logAudit(cleanEmail, String(userRow.role), 'LOGIN_2FA_CHALLENGE', 'auth', 'Issued 2FA verification challenge.');
    return res.json({
      requires2fa: true,
      challengeToken,
      previewOtp: otp,
      email: String(userRow.email),
      message: '2FA verification code issued (valid 10 minutes). Connect an SMS/SMTP provider in production for external delivery.',
    });
  }

  const token = createSession(userRow.id, userRow.role, req.headers['user-agent'] || 'Web');
  logAudit(cleanEmail, String(userRow.role), 'LOGIN_SUCCESS', 'auth', 'Authenticated via Bearer session.');
  res.json({
    token,
    user: {
      id: Number(userRow.id),
      full_name: String(userRow.full_name),
      email: String(userRow.email),
      mobile: String(userRow.mobile),
      country: 'PK',
      role: String(userRow.role),
      owner_slot: userRow.owner_slot as UserProfile['owner_slot'],
      mfa_enabled: Boolean(userRow.mfa_enabled),
      loyalty_points: Number((userRow as Record<string, unknown>).loyalty_points ?? 0),
      created_at: String(userRow.created_at),
    },
  });
});

app.post('/api/auth/verify-2fa', rateLimit(15, 60_000), (req, res) => {
  const { challengeToken, otp } = req.body as { challengeToken?: string; otp?: string };
  if (!challengeToken?.trim() || !otp?.trim()) {
    return res.status(400).json({ error: 'Verification code is required.' });
  }
  const ch = db
    .prepare(
      "SELECT * FROM login_challenges WHERE challenge_token = ? AND used = 0 AND expires_at > datetime('now') LIMIT 1"
    )
    .get(challengeToken.trim()) as { id: number; user_id: number; otp_hash: string } | undefined;

  if (!ch || !verifyPassword(otp.trim(), ch.otp_hash)) {
    return res.status(401).json({ error: 'Invalid or expired 2FA verification code.' });
  }

  const userRow = db
    .prepare('SELECT id, full_name, email, mobile, country, role, owner_slot, mfa_enabled, loyalty_points, created_at FROM users WHERE id = ? AND is_active = 1')
    .get(ch.user_id) as (Omit<UserProfile, 'mfa_enabled'> & { mfa_enabled: number }) | undefined;
  if (!userRow) {
    return res.status(401).json({ error: 'User account unavailable.' });
  }

  db.prepare('UPDATE login_challenges SET used = 1 WHERE id = ?').run(ch.id);
  const token = createSession(userRow.id, userRow.role, req.headers['user-agent'] || 'Web');
  logAudit(String(userRow.email), String(userRow.role), 'LOGIN_2FA_VERIFIED', 'auth', 'Completed 2FA session sign-in.');
  res.json({
    token,
    user: { ...userRow, country: 'PK', mfa_enabled: Boolean(userRow.mfa_enabled), loyalty_points: Number(userRow.loyalty_points ?? 0) },
  });
});

app.post('/api/auth/forgot-password', rateLimit(8, 60_000), (req, res) => {
  const { email } = req.body as { email?: string };
  if (!email?.includes('@')) return res.status(400).json({ error: 'Valid email is required.' });
  const cleanEmail = email.trim().toLowerCase();
  const user = db.prepare('SELECT id, role FROM users WHERE email = ? AND is_active = 1').get(cleanEmail) as
    | { id: number; role: string }
    | undefined;
  if (!user) {
    return res.status(404).json({ error: 'No active account found for that email address.' });
  }
  if (user.role === 'super_admin') {
    return res.status(403).json({ error: 'Super Admin password recovery requires environment passcode override or dual-owner reset.' });
  }
  const otp = String(crypto.randomInt(100000, 999999));
  db.prepare(
    "INSERT INTO password_resets (email, otp_hash, expires_at) VALUES (?, ?, datetime('now', '+15 minutes'))"
  ).run(cleanEmail, hashPassword(otp));
  logAudit(cleanEmail, 'customer', 'OTP_GENERATED', 'password_reset', 'Generated 15-minute password recovery OTP.');
  res.json({
    ok: true,
    previewOtp: otp,
    message: '6-digit recovery OTP generated (valid 15 minutes). In production, connect an SMTP/SMS provider to deliver externally.',
  });
});

app.post('/api/auth/reset-password', rateLimit(10, 60_000), (req, res) => {
  const { email, otp, newPassword } = req.body as { email?: string; otp?: string; newPassword?: string };
  if (!email?.includes('@') || !otp?.trim() || !newPassword || newPassword.length < 8) {
    return res.status(400).json({ error: 'Email, 6-digit OTP, and new password (min 8 chars) are required.' });
  }
  const cleanEmail = email.trim().toLowerCase();
  const resetRow = db
    .prepare(
      "SELECT * FROM password_resets WHERE email = ? AND used = 0 AND expires_at > datetime('now') ORDER BY id DESC LIMIT 1"
    )
    .get(cleanEmail) as { id: number; otp_hash: string } | undefined;

  if (!resetRow || !verifyPassword(otp.trim(), resetRow.otp_hash)) {
    return res.status(400).json({ error: 'Invalid or expired recovery OTP.' });
  }

  db.prepare('UPDATE users SET password_hash = ? WHERE email = ?').run(hashPassword(newPassword), cleanEmail);
  db.prepare('UPDATE password_resets SET used = 1 WHERE id = ?').run(resetRow.id);
  logAudit(cleanEmail, 'customer', 'PASSWORD_RESET', 'users', 'Password updated via verified OTP.');
  res.json({ ok: true, message: 'Password updated. Please sign in with your new password.' });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  const myOrders = (
    db.prepare('SELECT * FROM orders WHERE user_id = ? OR LOWER(email) = ? ORDER BY id DESC').all(
      req.user!.id,
      req.user!.email.toLowerCase()
    ) as Array<Record<string, unknown>>
  ).map((o) => serializeOrder(o, true));

  const addresses = (
    db.prepare('SELECT * FROM user_addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC').all(req.user!.id) as Array<
      Record<string, unknown>
    >
  ).map((a) => ({
    id: Number(a.id),
    user_id: Number(a.user_id),
    label: String(a.label),
    recipient_name: String(a.recipient_name),
    phone: String(a.phone),
    country: 'PK',
    city: String(a.city),
    address: String(a.address),
    postal_code: String(a.postal_code),
    is_default: Boolean(a.is_default),
  }));

  const sellerRow = db.prepare('SELECT * FROM sellers WHERE user_id = ?').get(req.user!.id) as
    | Record<string, unknown>
    | undefined;
  const includePrivateSku = isStaffOrAdmin(req);
  const sellerProducts = sellerRow
    ? (db.prepare('SELECT * FROM products WHERE seller_id = ? ORDER BY id DESC').all(sellerRow.id) as Array<
        Record<string, unknown>
      >).map((r) => serializeProduct(r, includePrivateSku))
    : [];

  const tickets = (
    db.prepare('SELECT * FROM support_tickets WHERE LOWER(user_email) = ? ORDER BY id DESC').all(
      req.user!.email.toLowerCase()
    ) as Array<Record<string, unknown>>
  ).map((t) => ({
    id: Number(t.id),
    user_email: String(t.user_email),
    subject: String(t.subject),
    message: String(t.message),
    status: String(t.status),
    admin_reply: String(t.admin_reply || ''),
    created_at: String(t.created_at),
  }));

  const notifications: Array<{ id: string; title: string; detail: string; created_at: string; kind: 'order' | 'support' }> = [];
  for (const ord of myOrders.slice(0, 6)) {
    const latestEvt = (ord.events && ord.events.length > 0 ? ord.events[ord.events.length - 1] : null) as
      | { note?: string; created_at?: string }
      | null;
    notifications.push({
      id: `ord-${ord.id}`,
      title: `Order ${ord.order_code} · ${ord.order_status}`,
      detail: latestEvt?.note || `Scheduled via ${ord.courier_name}`,
      created_at: latestEvt?.created_at || String(ord.updated_at),
      kind: 'order',
    });
  }
  for (const tk of tickets) {
    if (tk.admin_reply) {
      notifications.push({
        id: `tk-${tk.id}`,
        title: `Concierge Reply · ${tk.subject}`,
        detail: tk.admin_reply,
        created_at: tk.created_at,
        kind: 'support',
      });
    }
  }
  notifications.sort((a, b) => b.created_at.localeCompare(a.created_at));

  res.json({ user: { ...req.user, country: 'PK' }, orders: myOrders, addresses, seller: sellerRow || null, sellerProducts, tickets, notifications });
});

app.post('/api/account/mfa', requireAuth, (req: AuthedRequest, res) => {
  const { enabled } = req.body as { enabled?: boolean };
  const nextVal = enabled ? 1 : 0;
  db.prepare('UPDATE users SET mfa_enabled = ? WHERE id = ?').run(nextVal, req.user!.id);
  logAudit(req.user!.email, req.user!.role, 'TOGGLE_2FA', 'account', `2FA set to ${Boolean(nextVal)}`);
  res.json({ mfa_enabled: Boolean(nextVal) });
});

app.post('/api/account/preferences', requireAuth, (req: AuthedRequest, res) => {
  const { preferred_payment_method } = req.body as { preferred_payment_method?: string };
  const allowed = ['Cash on Delivery', 'Bank Transfer', 'Debit / Credit Card', 'Easypaisa', 'JazzCash'];
  if (!preferred_payment_method || !allowed.includes(preferred_payment_method)) {
    return res.status(400).json({ error: 'Select a supported payment preference label (raw card details are never stored).' });
  }
  db.prepare('UPDATE users SET preferred_payment_method = ? WHERE id = ?').run(preferred_payment_method, req.user!.id);
  logAudit(req.user!.email, req.user!.role, 'UPDATE_PAYMENT_PREF', 'account', `Preferred method=${preferred_payment_method}`);
  res.json({ preferred_payment_method });
});

app.get('/api/account/bag-wishlist', requireAuth, (req: AuthedRequest, res) => {
  const row = db.prepare('SELECT cart_json, wishlist_json FROM user_bag_wishlist WHERE user_id = ?').get(req.user!.id) as
    | { cart_json: string; wishlist_json: string }
    | undefined;
  if (!row) {
    return res.json({ cart: [], wishlistIds: [] });
  }
  try {
    res.json({
      cart: JSON.parse(row.cart_json || '[]'),
      wishlistIds: JSON.parse(row.wishlist_json || '[]'),
    });
  } catch {
    res.json({ cart: [], wishlistIds: [] });
  }
});

app.put('/api/account/bag-wishlist', requireAuth, (req: AuthedRequest, res) => {
  const { cart, wishlistIds } = req.body as {
    cart?: Array<{ product_id: number; quantity: number; selectedSize: string; selectedColor: string; giftWrap: boolean }>;
    wishlistIds?: number[];
  };
  const safeCart = Array.isArray(cart)
    ? cart.slice(0, 40).map((it) => ({
        product_id: Number(it.product_id),
        quantity: Math.max(1, Math.min(20, Number(it.quantity || 1))),
        selectedSize: String(it.selectedSize || 'Standard').slice(0, 40),
        selectedColor: String(it.selectedColor || 'Signature').slice(0, 40),
        giftWrap: Boolean(it.giftWrap),
      }))
    : [];
  const safeWish = Array.isArray(wishlistIds)
    ? wishlistIds.slice(0, 80).map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0)
    : [];

  db.prepare(
    `INSERT INTO user_bag_wishlist (user_id, cart_json, wishlist_json, updated_at)
     VALUES (?, ?, ?, datetime('now'))
     ON CONFLICT(user_id) DO UPDATE SET
       cart_json = excluded.cart_json,
       wishlist_json = excluded.wishlist_json,
       updated_at = datetime('now')`
  ).run(req.user!.id, JSON.stringify(safeCart), JSON.stringify(safeWish));

  res.json({ ok: true });
});

app.post('/api/account/addresses', requireAuth, (req: AuthedRequest, res) => {
  const { label, recipient_name, phone, city, address, postal_code, is_default } = req.body as Record<string, unknown>;
  if (!recipient_name || !phone || !city || !address) {
    return res.status(400).json({ error: 'Recipient name, phone, city, and street address are required.' });
  }
  if (is_default) {
    db.prepare('UPDATE user_addresses SET is_default = 0 WHERE user_id = ?').run(req.user!.id);
  }
  const ins = db
    .prepare(
      'INSERT INTO user_addresses (user_id, label, recipient_name, phone, country, city, address, postal_code, is_default) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(
      req.user!.id,
      String(label || 'Home').slice(0, 40),
      String(recipient_name).slice(0, 120),
      String(phone).slice(0, 40),
      'PK',
      String(city).slice(0, 80),
      String(address).slice(0, 300),
      String(postal_code || '00000').slice(0, 20),
      is_default ? 1 : 0
    );
  res.status(201).json({ id: ins.lastInsertRowid });
});

app.delete('/api/account/addresses/:id', requireAuth, (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM user_addresses WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.user!.id);
  res.json({ ok: true });
});

app.post('/api/seller/apply', requireAuth, (req: AuthedRequest, res) => {
  const { store_name, payout_iban } = req.body as {
    store_name?: string;
    country?: string;
    payout_iban?: string;
  };
  if (!store_name?.trim() || !payout_iban?.trim()) {
    return res.status(400).json({ error: 'Store name and payout IBAN/account are required.' });
  }
  const existing = db.prepare('SELECT id FROM sellers WHERE user_id = ?').get(req.user!.id);
  if (existing) return res.status(409).json({ error: 'Seller application already submitted.' });

  db.prepare('INSERT INTO sellers (user_id, store_name, country, payout_iban, status) VALUES (?, ?, ?, ?, ?)').run(
    req.user!.id,
    store_name.trim().slice(0, 100),
    'PK',
    payout_iban.trim().slice(0, 60),
    'Pending Approval'
  );
  logAudit(req.user!.email, req.user!.role, 'SELLER_APPLICATION', store_name.trim(), 'Applied to AVENZO Marketplace.');
  res.status(201).json({ ok: true });
});

app.post('/api/seller/products', requireAuth, (req: AuthedRequest, res) => {
  const seller = db.prepare('SELECT * FROM sellers WHERE user_id = ?').get(req.user!.id) as
    | { id: number; store_name: string; status: string }
    | undefined;
  if (!seller || seller.status !== 'Approved') {
    return res.status(403).json({ error: 'Your Seller account must be approved by an Admin before submitting products.' });
  }
  const { sku, supplier_sku, name, category_slug, selling_price_pkr, stock, description, image_url, gallery_urls, return_info } = req.body as Record<string, unknown>;
  if (!name || !category_slug || !selling_price_pkr) {
    return res.status(400).json({ error: 'Name, category, and selling price are required.' });
  }
  const normalized = normalizeStoreAndSupplierSku(sku, supplier_sku);
  const primaryImg = sanitizeImageUrl(image_url) || '/src/assets/images/product_atelier_bag_1795877457019.jpg';
  const galleryList = buildGalleryList(gallery_urls, primaryImg);
  try {
    db.prepare(
      `INSERT INTO products (
        sku, supplier_sku, name, brand, category_slug, subcategory, description,
        original_price_pkr, selling_price_pkr, stock, sizes_json, colors_json,
        weight_kg, specs_json, delivery_info, return_info, image_url, gallery_json,
        badge, status, seller_id, wholesale_cost_pkr, moq
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      normalized.sku,
      normalized.supplier_sku,
      String(name).trim(),
      seller.store_name.toUpperCase(),
      String(category_slug).trim(),
      'Marketplace Edit',
      String(description || 'Curated marketplace listing pending admin verification.').trim(),
      Number(selling_price_pkr),
      Number(selling_price_pkr),
      Number(stock ?? 5),
      JSON.stringify(['Standard']),
      JSON.stringify(['Signature']),
      0.8,
      JSON.stringify({ Seller: seller.store_name }),
      'Dispatched after AVENZO quality check',
      String(return_info || '14-day marketplace return policy').trim(),
      primaryImg,
      JSON.stringify(galleryList),
      'New Arrival',
      'Pending Approval',
      seller.id,
      Math.round(Number(selling_price_pkr) * 0.85),
      1
    );
    res.status(201).json({ ok: true, message: 'Product submitted for Admin approval before publishing.' });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to submit listing.' });
  }
});

app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
  if (req.authToken) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(req.authToken);
  }
  res.json({ ok: true });
});

app.post('/api/auth/logout-all', requireAuth, (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(req.user!.id);
  logAudit(req.user!.email, req.user!.role, 'LOGOUT_ALL_DEVICES', 'sessions', 'All active sessions revoked.');
  res.json({ ok: true });
});

app.delete('/api/auth/account', requireAuth, (req: AuthedRequest, res) => {
  if (req.user!.role === 'super_admin') {
    return res.status(400).json({ error: 'Super Admin accounts require dual-owner offboarding rather than self-deletion.' });
  }
  db.prepare('UPDATE users SET is_active = 0 WHERE id = ?').run(req.user!.id);
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(req.user!.id);
  logAudit(req.user!.email, req.user!.role, 'ACCOUNT_DELETION_REQUEST', 'users', 'Customer account deactivated.');
  res.json({ ok: true });
});

// ==========================================
// CENTRAL AI SYSTEM (6 SPECIALIZED ASSISTANTS)
// ==========================================

app.post('/api/ai/assist', rateLimit(35, 60_000), async (req: AuthedRequest, res) => {
  const { assistantRole, prompt, history, orderCode } = req.body as {
    assistantRole?: AiAssistantRole;
    prompt?: string;
    history?: AiChatTurn[];
    orderCode?: string;
    currency?: string;
    country?: string;
  };
  const validRoles: AiAssistantRole[] = ['shopping', 'checkout', 'delivery', 'product', 'admin', 'supplier'];
  if (!assistantRole || !validRoles.includes(assistantRole)) {
    return res.status(400).json({ error: 'Invalid AI assistant role specified.' });
  }
  try {
    const result = await runAiAssistant({
      role: assistantRole,
      userPrompt: prompt || '',
      userRole: req.user?.role ?? 'guest',
      userEmail: req.user?.email ?? 'guest@storefront',
      history,
      extraContext: { orderCode, currency: 'PKR', country: 'PK' },
    });
    res.json(result);
  } catch (err) {
    const { status, message } = formatFriendlyAiError(err);
    res.status(status).json({ error: message });
  }
});

app.post('/api/ai/assist/stream', rateLimit(35, 60_000), async (req: AuthedRequest, res) => {
  const { assistantRole, prompt, history, orderCode } = req.body as {
    assistantRole?: AiAssistantRole;
    prompt?: string;
    history?: AiChatTurn[];
    orderCode?: string;
    currency?: string;
    country?: string;
  };
  const validRoles: AiAssistantRole[] = ['shopping', 'checkout', 'delivery', 'product', 'admin', 'supplier'];
  if (!assistantRole || !validRoles.includes(assistantRole)) {
    return res.status(400).json({ error: 'Invalid AI assistant role specified.' });
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  let closed = false;
  res.on('close', () => {
    if (!res.writableEnded) {
      closed = true;
    }
  });

  try {
    const result = await streamAiAssistant({
      role: assistantRole,
      userPrompt: prompt || '',
      userRole: req.user?.role ?? 'guest',
      userEmail: req.user?.email ?? 'guest@storefront',
      history,
      extraContext: { orderCode, currency: 'PKR', country: 'PK' },
      onChunk: (chunk) => {
        if (!closed && !res.writableEnded) {
          res.write(`data: ${JSON.stringify({ chunk })}\n\n`);
        }
      },
    });
    if (!closed && !res.writableEnded) {
      res.write(`data: ${JSON.stringify({ done: true, model: result.model })}\n\n`);
    }
  } catch (err) {
    if (!closed && !res.writableEnded) {
      const { message } = formatFriendlyAiError(err);
      res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
    }
  } finally {
    if (!res.writableEnded) {
      res.end();
    }
  }
});

// ==========================================
// ADMIN DASHBOARD, MARKETPLACE, CSV & BACKUPS
// ==========================================

app.get('/api/admin/overview', requireAdmin, (_req, res) => {
  const settings = getSiteSettings();
  const orderAgg = db
    .prepare(
      `SELECT COUNT(*) as totalOrders,
              COALESCE(SUM(CASE WHEN date(created_at) = date('now') THEN 1 ELSE 0 END), 0) as todaysOrders,
              COALESCE(SUM(CASE WHEN order_status NOT IN ('Cancelled','Refunded') THEN total_pkr ELSE 0 END), 0) as totalSalesPkr,
              COALESCE(SUM(CASE WHEN date(created_at) = date('now') AND order_status NOT IN ('Cancelled','Refunded') THEN total_pkr ELSE 0 END), 0) as todaysSalesPkr,
              COALESCE(SUM(CASE WHEN order_status = 'Delivered' THEN 1 ELSE 0 END), 0) as deliveredOrders,
              COALESCE(SUM(CASE WHEN order_status IN ('New','Under Verification','Confirmed','Supplier Processing','Packed','Dispatched','Out for Delivery') THEN 1 ELSE 0 END), 0) as pendingOrders,
              COALESCE(SUM(CASE WHEN order_status = 'Cancelled' THEN 1 ELSE 0 END), 0) as cancelledOrders,
              COALESCE(SUM(CASE WHEN order_status = 'Refunded' THEN total_pkr ELSE 0 END), 0) as refundedAmountPkr
       FROM orders`
    )
    .get() as Record<string, number>;

  const totalCustomers = (db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'customer'").get() as { c: number }).c;
  const totalProducts = (db.prepare('SELECT COUNT(*) as c FROM products').get() as { c: number }).c;
  const lowStockProducts = (db.prepare('SELECT COUNT(*) as c FROM products WHERE stock <= 5').get() as { c: number }).c;

  const activeOrders = db
    .prepare("SELECT items_json, discount_pkr FROM orders WHERE order_status NOT IN ('Cancelled', 'Refunded')")
    .all() as Array<{ items_json: string; discount_pkr: number }>;

  let grossProfitPkr = 0;
  const prodCostRows = db.prepare('SELECT id, wholesale_cost_pkr FROM products').all() as Array<{
    id: number;
    wholesale_cost_pkr: number;
  }>;
  const costMap = new Map(prodCostRows.map((p) => [p.id, p.wholesale_cost_pkr]));

  for (const ord of activeOrders) {
    const items = JSON.parse(ord.items_json || '[]') as Array<{ product_id: number; quantity: number; unit_price_pkr: number }>;
    let lineProfit = 0;
    for (const item of items) {
      const cost = costMap.get(item.product_id) ?? Math.round(item.unit_price_pkr * 0.6);
      lineProfit += (item.unit_price_pkr - cost) * item.quantity;
    }
    grossProfitPkr += lineProfit - ord.discount_pkr;
  }

  const estimatedProfitPkr = grossProfitPkr - settings.monthly_operating_expense_pkr;

  const kpis = {
    totalOrders: Number(orderAgg.totalOrders),
    todaysOrders: Number(orderAgg.todaysOrders),
    totalSalesPkr: Number(orderAgg.totalSalesPkr),
    todaysSalesPkr: Number(orderAgg.todaysSalesPkr),
    deliveredOrders: Number(orderAgg.deliveredOrders),
    pendingOrders: Number(orderAgg.pendingOrders),
    cancelledOrders: Number(orderAgg.cancelledOrders),
    totalCustomers,
    totalProducts,
    lowStockProducts,
    refundedAmountPkr: Number(orderAgg.refundedAmountPkr),
    estimatedProfitPkr,
    monthlyExpensePkr: settings.monthly_operating_expense_pkr,
  };

  const orders = (db.prepare('SELECT * FROM orders ORDER BY id DESC').all() as Array<Record<string, unknown>>).map((o) =>
    serializeOrder(o, true)
  );
  // Admin view receives private supplier_sku so only authenticated admin/staff sees original codes
  const products = (db.prepare('SELECT * FROM products ORDER BY id DESC').all() as Array<Record<string, unknown>>).map(
    (r) => serializeProduct(r, true)
  );
  const categories = (db.prepare('SELECT * FROM categories ORDER BY sort_order ASC').all() as Array<Record<string, unknown>>).map(
    (c) => ({
      id: Number(c.id),
      slug: String(c.slug),
      name: String(c.name),
      subcategories: JSON.parse(String(c.subcategories_json || '[]')),
      description: String(c.description),
      is_visible: Boolean(c.is_visible),
      sort_order: Number(c.sort_order),
    })
  );
  const suppliers = (db.prepare('SELECT * FROM suppliers ORDER BY id ASC').all() as Array<Record<string, unknown>>).map((s) => ({
    id: Number(s.id),
    company_name: String(s.company_name),
    country: String(s.country),
    contact_name: String(s.contact_name),
    email: String(s.email),
    phone: String(s.phone),
    website: String(s.website),
    categories: JSON.parse(String(s.categories_json || '[]')),
    payment_terms: String(s.payment_terms),
    delivery_conditions: String(s.delivery_conditions),
    integration_type: String(s.integration_type),
    reliability_score: Number(s.reliability_score),
    avg_lead_days: Number(s.avg_lead_days),
    status: String(s.status),
    created_at: String(s.created_at),
  }));
  const sellers = db
    .prepare(
      `SELECT s.*, u.email as owner_email
       FROM sellers s
       JOIN users u ON u.id = s.user_id
       ORDER BY s.id DESC`
    )
    .all();
  const approvals = (
    db.prepare('SELECT * FROM admin_approvals ORDER BY id DESC').all() as Array<Record<string, unknown>>
  ).map((a) => ({
    id: Number(a.id),
    action_type: String(a.action_type),
    description: String(a.description),
    payload: JSON.parse(String(a.payload_json || '{}')),
    requested_by_email: String(a.requested_by_email),
    approved_by_email: a.approved_by_email ? String(a.approved_by_email) : null,
    status: String(a.status),
    created_at: String(a.created_at),
  }));
  const auditLogs = db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 40').all();
  const aiLogs = db.prepare('SELECT * FROM ai_logs ORDER BY id DESC LIMIT 40').all();
  const backupLogs = db.prepare('SELECT * FROM backup_logs ORDER BY id DESC LIMIT 15').all();
  const tickets = (db.prepare('SELECT * FROM support_tickets ORDER BY id DESC LIMIT 40').all() as Array<Record<string, unknown>>).map((t) => ({
    id: Number(t.id),
    user_email: String(t.user_email),
    subject: String(t.subject),
    message: String(t.message),
    status: String(t.status),
    admin_reply: String(t.admin_reply || ''),
    created_at: String(t.created_at),
  }));
  const coupons = (db.prepare('SELECT * FROM coupons ORDER BY code ASC').all() as Array<Record<string, unknown>>).map((c) => ({
    code: String(c.code),
    discount_type: String(c.discount_type),
    value: Number(c.value),
    min_order_pkr: Number(c.min_order_pkr),
    is_active: Boolean(c.is_active),
    expires_at: String(c.expires_at),
  }));
  const staff = (
    db
      .prepare("SELECT id, full_name, email, role, owner_slot, is_active, created_at FROM users WHERE role IN ('super_admin', 'staff') ORDER BY id ASC")
      .all() as Array<Record<string, unknown>>
  ).map((u) => ({
    id: Number(u.id),
    full_name: String(u.full_name),
    email: String(u.email),
    role: String(u.role),
    owner_slot: (u.owner_slot as string | null) ?? null,
    is_active: Boolean(u.is_active),
    created_at: String(u.created_at),
  }));

  const prodCatMap = new Map(products.map((p) => [p.id, p.category_slug]));
  const catRevenueMap = new Map<string, { category: string; revenuePkr: number; units: number }>();
  for (const ord of orders) {
    if (ord.order_status === 'Cancelled' || ord.order_status === 'Refunded') continue;
    for (const item of ord.items as Array<{ product_id: number; quantity: number; unit_price_pkr: number }>) {
      const cat = prodCatMap.get(item.product_id) || 'other';
      const cur = catRevenueMap.get(cat) || { category: cat, revenuePkr: 0, units: 0 };
      cur.revenuePkr += item.unit_price_pkr * item.quantity;
      cur.units += item.quantity;
      catRevenueMap.set(cat, cur);
    }
  }
  const categorySales = Array.from(catRevenueMap.values()).sort((a, b) => b.revenuePkr - a.revenuePkr);

  const productHistory = db
    .prepare(
      "SELECT * FROM audit_logs WHERE action IN ('CREATE_PRODUCT', 'UPDATE_PRODUCT', 'EDIT_PRODUCT', 'BULK_CSV_IMPORT', 'SELLER_PRODUCT_SUBMIT') ORDER BY id DESC LIMIT 30"
    )
    .all();

  const customers = db
    .prepare(
      `SELECT u.id, u.full_name, u.email, u.mobile, 'PK' as country, u.loyalty_points, u.preferred_payment_method, u.created_at,
              COUNT(o.id) as order_count,
              COALESCE(SUM(CASE WHEN o.order_status NOT IN ('Cancelled','Refunded') THEN o.total_pkr ELSE 0 END), 0) as total_spent_pkr
       FROM users u
       LEFT JOIN orders o ON o.user_id = u.id OR LOWER(o.email) = LOWER(u.email)
       WHERE u.role = 'customer' AND u.is_active = 1
       GROUP BY u.id
       ORDER BY u.id DESC`
    )
    .all();

  const supplierOrders = db
    .prepare(
      `SELECT so.*, s.company_name
       FROM supplier_orders so
       JOIN suppliers s ON s.id = so.supplier_id
       ORDER BY so.id DESC`
    )
    .all();

  const cartRecoveryConsented = (
    db.prepare('SELECT COUNT(*) as c FROM orders WHERE cart_reminder_consent = 1').get() as { c: number }
  ).c;
  const activeAlerts = (db.prepare('SELECT COUNT(*) as c FROM product_alerts').get() as { c: number }).c;
  const subscriberCount = (db.prepare('SELECT COUNT(*) as c FROM newsletter_subscribers').get() as { c: number }).c;
  const avgOrderValuePkr =
    kpis.totalOrders > 0 ? Math.round(kpis.totalSalesPkr / Math.max(1, kpis.totalOrders - kpis.cancelledOrders)) : 0;

  const conversionStats = {
    totalOrders: kpis.totalOrders,
    deliveredOrders: kpis.deliveredOrders,
    cartRecoveryConsented,
    activeAlerts,
    avgOrderValuePkr,
    subscriberCount,
  };

  res.json({
    kpis,
    categorySales,
    productHistory,
    customers,
    supplierOrders,
    conversionStats,
    orders,
    products,
    categories,
    suppliers,
    sellers,
    approvals,
    auditLogs,
    aiLogs,
    backupLogs,
    tickets,
    coupons,
    staff,
    settings: {
      ...settings,
      active_countries: ['PK'],
      currency_rates_from_pkr: { PKR: 1, USD: 1, GBP: 1, AED: 1, EUR: 1, SAR: 1 },
    },
  });
});

function sanitizeAffiliateUrl(raw: unknown): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const parsed = new URL(s);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : '';
  } catch {
    return '';
  }
}

function sanitizeImageUrl(raw: unknown): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (s.startsWith('/')) return s;
  try {
    const parsed = new URL(s);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : '';
  } catch {
    return '';
  }
}

function buildGalleryList(rawGallery: unknown, primaryImg: string): string[] {
  const items: string[] = [];
  if (Array.isArray(rawGallery)) {
    for (const u of rawGallery) {
      const clean = sanitizeImageUrl(u);
      if (clean) items.push(clean);
    }
  } else if (typeof rawGallery === 'string' && rawGallery.trim()) {
    for (const part of rawGallery.split(/[\n,|]+/)) {
      const clean = sanitizeImageUrl(part);
      if (clean) items.push(clean);
    }
  }
  const merged = primaryImg ? [primaryImg, ...items.filter((u) => u !== primaryImg)] : items;
  return Array.from(new Set(merged));
}

app.post('/api/admin/products', requireAdmin, (req: AuthedRequest, res) => {
  const {
    sku,
    supplier_sku,
    name,
    brand,
    category_slug,
    subcategory,
    description,
    original_price_pkr,
    selling_price_pkr,
    stock,
    wholesale_cost_pkr,
    image_url,
    gallery,
    gallery_urls,
    video_url,
    delivery_info,
    return_info,
    weight_kg,
    sizes,
    colors,
    badge,
    status,
    supplier_id,
    affiliate_url,
    affiliate_partner,
  } = req.body as Record<string, unknown>;

  if (!name || !brand || !category_slug || !selling_price_pkr) {
    return res.status(400).json({ error: 'Name, brand, category, and selling price are required.' });
  }

  const normalizedCodes = normalizeStoreAndSupplierSku(sku, supplier_sku);
  const primaryImg =
    sanitizeImageUrl(image_url) || '/src/assets/images/product_atelier_bag_1795877457019.jpg';
  const galleryList = buildGalleryList(gallery ?? gallery_urls, primaryImg);

  try {
    const ins = db
      .prepare(
        `INSERT INTO products (
          sku, supplier_sku, name, brand, category_slug, subcategory, description,
          original_price_pkr, selling_price_pkr, stock, sizes_json, colors_json,
          weight_kg, specs_json, delivery_info, return_info, image_url, gallery_json, video_url,
          badge, status, supplier_id, wholesale_cost_pkr, moq, affiliate_url, affiliate_partner
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        normalizedCodes.sku,
        normalizedCodes.supplier_sku,
        String(name).trim(),
        String(brand).trim().toUpperCase(),
        String(category_slug).trim(),
        String(subcategory || 'Signature').trim(),
        String(description || '').trim(),
        Number(original_price_pkr || selling_price_pkr),
        Number(selling_price_pkr),
        Number(stock ?? 10),
        Array.isArray(sizes) && sizes.length > 0 ? JSON.stringify(sizes) : JSON.stringify(['Standard']),
        Array.isArray(colors) && colors.length > 0 ? JSON.stringify(colors) : JSON.stringify(['Obsidian']),
        Number(weight_kg || 0.8),
        JSON.stringify({ Authenticity: 'Certified AVENZO LUXE' }),
        String(delivery_info || 'Insured Express Courier · PKR 250').trim(),
        String(return_info || '14-day unused return & exchange policy').trim(),
        primaryImg,
        JSON.stringify(galleryList),
        String(video_url || '').trim(),
        String(badge || 'New Arrival'),
        String(status || 'Active'),
        supplier_id ? Number(supplier_id) : null,
        Number(wholesale_cost_pkr || Math.round(Number(selling_price_pkr) * 0.6)),
        1,
        sanitizeAffiliateUrl(affiliate_url),
        String(affiliate_partner || '').trim()
      );
    logAudit(req.user!.email, req.user!.role, 'CREATE_PRODUCT', normalizedCodes.sku, `Created product ${name} (${galleryList.length} images)`);
    const row = db.prepare('SELECT * FROM products WHERE id = ?').get(ins.lastInsertRowid) as Record<string, unknown>;
    res.status(201).json({ product: serializeProduct(row, true) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create product.' });
  }
});

function parseDelimitedLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

app.post('/api/admin/products/import-csv', requireAdmin, (req: AuthedRequest, res) => {
  const { csvText, profitMarkupPkr, deliveryChargePkr, supplierName } = req.body as {
    csvText?: string;
    profitMarkupPkr?: number;
    deliveryChargePkr?: number;
    supplierName?: string;
  };
  if (!csvText?.trim()) return res.status(400).json({ error: 'CSV content is empty.' });

  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) {
    return res.status(400).json({ error: 'Include a header row and at least one product row.' });
  }

  const profitMarkup = Math.max(0, Math.round(Number(profitMarkupPkr || 0)));
  const deliveryCharge = Math.max(0, Math.round(Number(deliveryChargePkr || 0)));
  const cleanSupplierName = String(supplierName || '').trim();
  const matchedSupplier = cleanSupplierName
    ? (db
        .prepare('SELECT id FROM suppliers WHERE LOWER(company_name) LIKE ? LIMIT 1')
        .get(`%${cleanSupplierName.toLowerCase()}%`) as { id: number } | undefined)
    : undefined;
  const linkedSupplierId = matchedSupplier?.id ?? null;

  let imported = 0;
  let skipped = 0;

  const upsert = db.prepare(`
    INSERT INTO products (
      sku, supplier_sku, name, brand, category_slug, subcategory, description,
      original_price_pkr, selling_price_pkr, wholesale_cost_pkr, stock,
      sizes_json, colors_json, delivery_info, image_url, gallery_json, return_info,
      badge, status, supplier_id, affiliate_url, affiliate_partner
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'New Arrival', ?, ?, ?, ?)
    ON CONFLICT(sku) DO UPDATE SET
      supplier_sku = CASE WHEN excluded.supplier_sku != '' THEN excluded.supplier_sku ELSE products.supplier_sku END,
      name = excluded.name,
      brand = excluded.brand,
      category_slug = excluded.category_slug,
      subcategory = excluded.subcategory,
      description = excluded.description,
      original_price_pkr = excluded.original_price_pkr,
      selling_price_pkr = excluded.selling_price_pkr,
      wholesale_cost_pkr = excluded.wholesale_cost_pkr,
      stock = excluded.stock,
      sizes_json = excluded.sizes_json,
      colors_json = excluded.colors_json,
      delivery_info = excluded.delivery_info,
      image_url = excluded.image_url,
      gallery_json = CASE WHEN excluded.gallery_json != '[]' THEN excluded.gallery_json ELSE products.gallery_json END,
      return_info = CASE WHEN excluded.return_info != '' THEN excluded.return_info ELSE products.return_info END,
      status = excluded.status,
      supplier_id = COALESCE(excluded.supplier_id, products.supplier_id),
      affiliate_url = CASE WHEN excluded.affiliate_url != '' THEN excluded.affiliate_url ELSE products.affiliate_url END,
      affiliate_partner = CASE WHEN excluded.affiliate_partner != '' THEN excluded.affiliate_partner ELSE products.affiliate_partner END
  `);

  const runBatch = db.transaction(() => {
    for (let i = 1; i < lines.length; i++) {
      const delimiter = lines[i].includes('\t') ? '\t' : ',';
      const cols = parseDelimitedLine(lines[i], delimiter);
      const [
        sku,
        name,
        brand,
        category,
        sellPrice,
        costPrice,
        stockStr,
        statusStr,
        imageUrl,
        subcategory,
        description,
        origPrice,
        affiliateUrl,
        affiliatePartner,
        galleryUrls,
        returnPolicy,
        sizesPipe,
        colorsPipe,
        supplierSkuCol,
      ] = cols;
      const parsedSell = Number(sellPrice);
      const parsedCost = Number(costPrice);
      const hasMarkupFormula = profitMarkup > 0 || deliveryCharge > 0;
      const baseCost =
        !Number.isNaN(parsedCost) && parsedCost > 0
          ? Math.round(parsedCost)
          : !Number.isNaN(parsedSell) && parsedSell > 0
          ? Math.round(parsedSell)
          : 0;
      const priceNum = hasMarkupFormula && baseCost > 0 ? baseCost + profitMarkup + deliveryCharge : Math.round(parsedSell);
      const finalCostNum =
        !Number.isNaN(parsedCost) && parsedCost > 0 ? Math.round(parsedCost) : Math.round(priceNum * 0.6);
      const origNum = Number(origPrice || priceNum);
      const stockNum = Number(stockStr ?? 10);

      if (!name || !brand || !category || Number.isNaN(priceNum) || priceNum <= 0) {
        skipped++;
        continue;
      }

      const normalizedRowSku = normalizeStoreAndSupplierSku(sku, supplierSkuCol);
      const safeImage =
        sanitizeImageUrl(imageUrl) || '/src/assets/images/product_atelier_bag_1795877457019.jpg';
      const galleryArr = buildGalleryList(galleryUrls ? galleryUrls.split('|') : [], safeImage);
      const parsedSizes = sizesPipe
        ? sizesPipe
            .split('|')
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
      const parsedColors = colorsPipe
        ? colorsPipe
            .split('|')
            .map((c) => c.trim())
            .filter(Boolean)
        : [];
      const deliveryLabel =
        deliveryCharge > 0
          ? `Includes supplier dispatch surcharge (PKR ${deliveryCharge.toLocaleString()}) · 2-4 days domestic`
          : 'Standard 2-4 day insured courier · PKR 250';

      upsert.run(
        normalizedRowSku.sku,
        normalizedRowSku.supplier_sku,
        name,
        brand.toUpperCase(),
        category.toLowerCase(),
        subcategory || 'Imported Edition',
        description || 'Imported via authorized CSV/Excel batch.',
        Number.isNaN(origNum) || origNum < priceNum ? priceNum : Math.round(origNum),
        priceNum,
        finalCostNum,
        Number.isNaN(stockNum) ? 10 : Math.max(0, Math.round(stockNum)),
        JSON.stringify(parsedSizes.length > 0 ? parsedSizes : ['Standard']),
        JSON.stringify(parsedColors.length > 0 ? parsedColors : ['Signature']),
        deliveryLabel,
        safeImage,
        JSON.stringify(galleryArr),
        (returnPolicy || '14-day unused return & exchange policy').trim(),
        statusStr || 'Active',
        linkedSupplierId,
        sanitizeAffiliateUrl(affiliateUrl),
        String(affiliatePartner || cleanSupplierName || '').trim()
      );
      imported++;
    }
  });

  runBatch();

  logAudit(
    req.user!.email,
    req.user!.role,
    'BULK_CSV_IMPORT',
    'products',
    `Imported=${imported}, Skipped=${skipped}, ProfitMarkupPKR=${profitMarkup}, DeliveryPKR=${deliveryCharge}${
      cleanSupplierName ? `, Supplier=${cleanSupplierName}` : ''
    }`
  );
  res.json({
    imported,
    skipped,
    appliedProfitMarkupPkr: profitMarkup,
    appliedDeliveryChargePkr: deliveryCharge,
  });
});

app.patch('/api/admin/products/:id', requireAdmin, (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const { stock, selling_price_pkr, status } = req.body as {
    stock?: number;
    selling_price_pkr?: number;
    status?: ProductStatus;
  };
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) return res.status(404).json({ error: 'Product not found.' });

  const nextStock = stock !== undefined ? Math.max(0, Number(stock)) : Number(existing.stock);
  const nextPrice = selling_price_pkr !== undefined ? Math.max(100, Number(selling_price_pkr)) : Number(existing.selling_price_pkr);
  const nextStatus = status || (nextStock === 0 ? 'Out of Stock' : String(existing.status));

  db.prepare('UPDATE products SET stock = ?, selling_price_pkr = ?, status = ? WHERE id = ?').run(
    nextStock,
    nextPrice,
    nextStatus,
    id
  );
  logAudit(req.user!.email, req.user!.role, 'UPDATE_PRODUCT', String(existing.sku), `Stock=${nextStock}, Price=${nextPrice}, Status=${nextStatus}`);
  const row = db.prepare('SELECT * FROM products WHERE id = ?').get(id) as Record<string, unknown>;
  res.json({ product: serializeProduct(row, true) });
});

app.delete('/api/admin/products/:id', requireAdmin, (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid product ID.' });
  const existing = db.prepare('SELECT id, sku, name FROM products WHERE id = ?').get(id) as
    | { id: number; sku: string; name: string }
    | undefined;
  if (!existing) return res.status(404).json({ error: 'Product not found.' });

  db.prepare('DELETE FROM products WHERE id = ?').run(id);
  db.prepare('INSERT OR REPLACE INTO site_settings (key, value_json) VALUES (?, ?)').run('catalog_initialized', 'true');
  logAudit(req.user!.email, req.user!.role, 'DELETE_PRODUCT', existing.sku, `Removed "${existing.name}" from catalog.`);
  res.json({ ok: true });
});

app.delete('/api/admin/products', requireAdmin, (req: AuthedRequest, res) => {
  const countRow = db.prepare('SELECT COUNT(*) as c FROM products').get() as { c: number };
  const removedCount = countRow.c;
  const clearTx = db.transaction(() => {
    db.prepare('DELETE FROM product_alerts').run();
    db.prepare('DELETE FROM reviews').run();
    db.prepare('DELETE FROM products').run();
    db.prepare("UPDATE user_bag_wishlist SET cart_json = '[]', wishlist_json = '[]', updated_at = datetime('now')").run();
    db.prepare('INSERT OR REPLACE INTO site_settings (key, value_json) VALUES (?, ?)').run('catalog_initialized', 'true');
  });
  clearTx();
  logAudit(req.user!.email, req.user!.role, 'CLEAR_ALL_PRODUCTS', 'products', `Removed all ${removedCount} products from storefront.`);
  res.json({ ok: true, removedCount });
});

app.put('/api/admin/products/:id', requireAdmin, (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) return res.status(404).json({ error: 'Product not found.' });

  const {
    sku,
    supplier_sku,
    name,
    brand,
    category_slug,
    subcategory,
    description,
    original_price_pkr,
    selling_price_pkr,
    wholesale_cost_pkr,
    stock,
    sizes,
    colors,
    variants,
    badge,
    video_url,
    image_url,
    gallery,
    delivery_info,
    return_info,
    weight_kg,
    specs,
    status,
    affiliate_url,
    affiliate_partner,
  } = req.body as Record<string, unknown>;

  const normalized = normalizeStoreAndSupplierSku(
    sku !== undefined ? sku : existing.sku,
    supplier_sku !== undefined ? supplier_sku : existing.supplier_sku,
    String(existing.sku)
  );
  const nextSku = normalized.sku;
  const nextSupplierSku = normalized.supplier_sku;

  const nextPrimaryImg = sanitizeImageUrl(image_url) || String(existing.image_url);
  const nextGalleryJson =
    gallery !== undefined
      ? JSON.stringify(buildGalleryList(gallery, nextPrimaryImg))
      : String(existing.gallery_json || '[]');

  try {
    db.prepare(
      `UPDATE products SET
        sku = ?, supplier_sku = ?, name = ?, brand = ?, category_slug = ?, subcategory = ?, description = ?,
        original_price_pkr = ?, selling_price_pkr = ?, wholesale_cost_pkr = ?, stock = ?,
        sizes_json = ?, colors_json = ?, variants_json = ?, badge = ?, video_url = ?, image_url = ?, gallery_json = ?,
        delivery_info = ?, return_info = ?, weight_kg = ?, specs_json = ?, status = ?,
        affiliate_url = ?, affiliate_partner = ?
       WHERE id = ?`
    ).run(
      nextSku,
      nextSupplierSku,
      String(name || existing.name).trim(),
      String(brand || existing.brand).trim().toUpperCase(),
      String(category_slug || existing.category_slug).trim(),
      String(subcategory || existing.subcategory).trim(),
      String(description || existing.description).trim(),
      Number(original_price_pkr ?? existing.original_price_pkr),
      Number(selling_price_pkr ?? existing.selling_price_pkr),
      Number(wholesale_cost_pkr ?? existing.wholesale_cost_pkr),
      Math.max(0, Number(stock ?? existing.stock)),
      Array.isArray(sizes) ? JSON.stringify(sizes) : String(existing.sizes_json),
      Array.isArray(colors) ? JSON.stringify(colors) : String(existing.colors_json),
      Array.isArray(variants) ? JSON.stringify(variants) : String(existing.variants_json || '[]'),
      String(badge ?? existing.badge),
      String(video_url ?? existing.video_url),
      nextPrimaryImg,
      nextGalleryJson,
      delivery_info !== undefined ? String(delivery_info).trim() : String(existing.delivery_info),
      return_info !== undefined ? String(return_info).trim() : String(existing.return_info),
      weight_kg !== undefined ? Number(weight_kg) : Number(existing.weight_kg),
      specs && typeof specs === 'object' ? JSON.stringify(specs) : String(existing.specs_json || '{}'),
      String(status || existing.status),
      affiliate_url !== undefined ? sanitizeAffiliateUrl(affiliate_url) : String(existing.affiliate_url || ''),
      affiliate_partner !== undefined ? String(affiliate_partner || '').trim() : String(existing.affiliate_partner || ''),
      id
    );
    logAudit(req.user!.email, req.user!.role, 'EDIT_PRODUCT', nextSku, `Updated SKU=${nextSku}, SupplierSKU=${nextSupplierSku || 'none'}`);
    const row = db.prepare('SELECT * FROM products WHERE id = ?').get(id) as Record<string, unknown>;
    res.json({ product: serializeProduct(row, true) });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Could not update product.';
    if (msg.includes('UNIQUE constraint failed: products.sku')) {
      return res.status(409).json({ error: `SKU "${nextSku}" already exists on another product.` });
    }
    res.status(400).json({ error: msg });
  }
});

app.post('/api/admin/coupons', requireAdmin, (req: AuthedRequest, res) => {
  const { code, discount_type, value, min_order_pkr, expires_at } = req.body as {
    code?: string;
    discount_type?: 'percent' | 'fixed_pkr';
    value?: number;
    min_order_pkr?: number;
    expires_at?: string;
  };
  const cleanCode = (code || '').trim().toUpperCase();
  if (!cleanCode || !value || Number(value) <= 0) {
    return res.status(400).json({ error: 'Valid coupon code and discount value are required.' });
  }
  db.prepare(
    'INSERT OR REPLACE INTO coupons (code, discount_type, value, min_order_pkr, is_active, expires_at) VALUES (?, ?, ?, ?, 1, ?)'
  ).run(
    cleanCode,
    discount_type === 'fixed_pkr' ? 'fixed_pkr' : 'percent',
    Number(value),
    Math.max(0, Number(min_order_pkr || 0)),
    expires_at || '2027-12-31'
  );
  logAudit(req.user!.email, req.user!.role, 'UPSERT_COUPON', cleanCode, `Type=${discount_type}, Val=${value}`);
  res.status(201).json({ ok: true });
});

app.patch('/api/admin/coupons/:code', requireAdmin, (req: AuthedRequest, res) => {
  const code = (req.params.code || '').trim().toUpperCase();
  const { is_active } = req.body as { is_active?: boolean };
  db.prepare('UPDATE coupons SET is_active = ? WHERE code = ?').run(is_active ? 1 : 0, code);
  logAudit(req.user!.email, req.user!.role, 'TOGGLE_COUPON', code, `Active=${Boolean(is_active)}`);
  res.json({ ok: true });
});

app.patch('/api/admin/tickets/:id', requireAdmin, (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const { status, admin_reply } = req.body as { status?: string; admin_reply?: string };
  const row = db.prepare('SELECT id, subject FROM support_tickets WHERE id = ?').get(id) as
    | { id: number; subject: string }
    | undefined;
  if (!row) return res.status(404).json({ error: 'Support ticket not found.' });

  db.prepare('UPDATE support_tickets SET status = ?, admin_reply = ? WHERE id = ?').run(
    status || 'Replied',
    (admin_reply || '').trim(),
    id
  );
  logAudit(req.user!.email, req.user!.role, 'REPLY_TICKET', `#${id}`, `Status=${status || 'Replied'}`);
  res.json({ ok: true });
});

app.post('/api/admin/staff', requireAdmin, (req: AuthedRequest, res) => {
  if (req.user!.role !== 'super_admin') {
    return res.status(403).json({ error: 'Only Super Admins can create staff accounts.' });
  }
  const { full_name, email, password } = req.body as { full_name?: string; email?: string; password?: string };
  if (!full_name?.trim() || !email?.includes('@') || !password || password.length < 8) {
    return res.status(400).json({ error: 'Full name, valid email, and password (min 8 chars) are required.' });
  }
  const cleanEmail = email.trim().toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
  if (existing) return res.status(409).json({ error: 'Email already registered.' });

  db.prepare(
    "INSERT INTO users (full_name, email, country, password_hash, role, mfa_enabled) VALUES (?, ?, 'PK', ?, 'staff', 1)"
  ).run(full_name.trim(), cleanEmail, hashPassword(password));
  logAudit(req.user!.email, req.user!.role, 'CREATE_STAFF', cleanEmail, `Created staff account for ${full_name.trim()}`);
  res.status(201).json({ ok: true });
});

app.patch('/api/admin/staff/:id', requireAdmin, (req: AuthedRequest, res) => {
  if (req.user!.role !== 'super_admin') {
    return res.status(403).json({ error: 'Only Super Admins can modify staff access.' });
  }
  const id = Number(req.params.id);
  const { is_active } = req.body as { is_active?: boolean };
  const target = db.prepare('SELECT id, role, email FROM users WHERE id = ?').get(id) as
    | { id: number; role: string; email: string }
    | undefined;
  if (!target || target.role === 'super_admin') {
    return res.status(400).json({ error: 'Cannot deactivate Super Admin accounts from staff controls.' });
  }
  db.prepare('UPDATE users SET is_active = ? WHERE id = ?').run(is_active ? 1 : 0, id);
  if (!is_active) {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
  }
  logAudit(req.user!.email, req.user!.role, 'TOGGLE_STAFF', target.email, `Active=${Boolean(is_active)}`);
  res.json({ ok: true });
});

app.patch('/api/admin/sellers/:id', requireAdmin, (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const { status, commission_rate_pct } = req.body as { status?: string; commission_rate_pct?: number };
  const row = db.prepare('SELECT * FROM sellers WHERE id = ?').get(id) as { store_name: string } | undefined;
  if (!row) return res.status(404).json({ error: 'Seller not found.' });

  db.prepare('UPDATE sellers SET status = COALESCE(?, status), commission_rate_pct = COALESCE(?, commission_rate_pct) WHERE id = ?').run(
    status || null,
    commission_rate_pct ?? null,
    id
  );
  logAudit(req.user!.email, req.user!.role, 'MODERATE_SELLER', row.store_name, `Status=${status}`);
  res.json({ ok: true });
});

app.post('/api/admin/categories', requireAdmin, (req: AuthedRequest, res) => {
  const { slug, name, subcategories, description } = req.body as {
    slug?: string;
    name?: string;
    subcategories?: string[];
    description?: string;
  };
  const cleanSlug = (slug || name || '').trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-');
  if (!cleanSlug || !name?.trim()) {
    return res.status(400).json({ error: 'Category name and slug are required.' });
  }
  try {
    db.prepare(
      'INSERT INTO categories (slug, name, subcategories_json, description, is_visible, sort_order) VALUES (?, ?, ?, ?, 1, 99)'
    ).run(cleanSlug, name.trim(), JSON.stringify(subcategories || ['Signature']), (description || '').trim());
    logAudit(req.user!.email, req.user!.role, 'CREATE_CATEGORY', cleanSlug, `Added category ${name.trim()}`);
    res.status(201).json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create category.' });
  }
});

app.patch('/api/admin/categories/:id', requireAdmin, (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const { is_visible, name, subcategories, description } = req.body as {
    is_visible?: boolean;
    name?: string;
    subcategories?: string[];
    description?: string;
  };
  const row = db.prepare('SELECT * FROM categories WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!row) return res.status(404).json({ error: 'Category not found.' });
  const nextSubsJson = Array.isArray(subcategories)
    ? JSON.stringify(subcategories.map((s) => String(s).trim()).filter(Boolean))
    : String(row.subcategories_json || '[]');
  db.prepare('UPDATE categories SET is_visible = ?, name = ?, subcategories_json = ?, description = ? WHERE id = ?').run(
    is_visible !== undefined ? (is_visible ? 1 : 0) : row.is_visible,
    name?.trim() || row.name,
    nextSubsJson,
    description !== undefined ? description.trim() : row.description,
    id
  );
  logAudit(req.user!.email, req.user!.role, 'UPDATE_CATEGORY', String(row.slug), `Updated category ${name?.trim() || row.name}`);
  res.json({ ok: true });
});

app.patch('/api/admin/orders/:id', requireAdmin, (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const { order_status, payment_status, courier_name, tracking_number, estimated_delivery, note } = req.body as {
    order_status?: OrderStatus;
    payment_status?: string;
    courier_name?: string;
    tracking_number?: string;
    estimated_delivery?: string;
    note?: string;
  };
  const existing = db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) return res.status(404).json({ error: 'Order not found.' });

  if (order_status === 'Refunded' && Number(existing.total_pkr) > 50000) {
    db.prepare(
      'INSERT INTO admin_approvals (action_type, description, payload_json, requested_by_email) VALUES (?, ?, ?, ?)'
    ).run(
      'HIGH_VALUE_REFUND',
      `Refund Order ${existing.order_code} (PKR ${Number(existing.total_pkr).toLocaleString()})`,
      JSON.stringify({ order_id: id }),
      req.user!.email
    );
    logAudit(req.user!.email, req.user!.role, 'REQUEST_DUAL_APPROVAL', String(existing.order_code), 'High-value refund queued for second Super Admin approval.');
    return res.status(202).json({
      requiresDualApproval: true,
      message: 'Refunds above PKR 50,000 require second Super Admin approval. Queued in Governance.',
    });
  }

  const nextStatus = (order_status || String(existing.order_status)) as OrderStatus;
  const nextPay = payment_status || (nextStatus === 'Refunded' ? 'Refunded' : String(existing.payment_status));
  const nextCourier = courier_name !== undefined ? courier_name.trim() : String(existing.courier_name);
  const nextTracking = tracking_number !== undefined ? tracking_number.trim() : String(existing.tracking_number);
  const nextEst = estimated_delivery !== undefined ? estimated_delivery.trim() : String(existing.estimated_delivery);

  db.prepare(
    `UPDATE orders SET order_status = ?, payment_status = ?, courier_name = ?, tracking_number = ?, estimated_delivery = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(nextStatus, nextPay, nextCourier, nextTracking, nextEst, id);

  db.prepare('INSERT INTO order_events (order_id, status, note, actor) VALUES (?, ?, ?, ?)').run(
    id,
    nextStatus,
    note?.trim() || `${nextStatus} · Courier: ${nextCourier}${nextTracking ? ` (AWB: ${nextTracking})` : ''} · Payment: ${nextPay}`,
    req.user!.email
  );
  logAudit(req.user!.email, req.user!.role, 'UPDATE_ORDER', String(existing.order_code), `Status=${nextStatus}, Courier=${nextCourier}`);

  const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as Record<string, unknown>;
  res.json({ order: serializeOrder(updated, true) });
});

app.post('/api/admin/suppliers', requireAdmin, (req: AuthedRequest, res) => {
  const { company_name, country, contact_name, email, phone, payment_terms, delivery_conditions, integration_type } =
    req.body as Record<string, string>;
  if (!company_name?.trim() || !country?.trim() || !email?.trim()) {
    return res.status(400).json({ error: 'Company name, country, and email are required.' });
  }
  const ins = db
    .prepare(
      `INSERT INTO suppliers (company_name, country, contact_name, email, phone, payment_terms, delivery_conditions, integration_type)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      company_name.trim(),
      country.trim(),
      (contact_name || 'Account Desk').trim(),
      email.trim(),
      (phone || '').trim(),
      (payment_terms || 'Net 15').trim(),
      (delivery_conditions || 'Manual CSV Authorized Dispatch').trim(),
      integration_type === 'pending_verification' ? 'pending_verification' : 'authorized_manual_csv'
    );
  logAudit(req.user!.email, req.user!.role, 'CREATE_SUPPLIER', company_name.trim(), 'Added supplier record.');
  res.status(201).json({ id: ins.lastInsertRowid });
});

app.post('/api/admin/suppliers/orders', requireAdmin, (req: AuthedRequest, res) => {
  const { supplier_id, items_summary, total_cost_pkr, payment_status } = req.body as {
    supplier_id?: number;
    items_summary?: string;
    total_cost_pkr?: number;
    payment_status?: string;
  };
  if (!supplier_id || !items_summary?.trim()) {
    return res.status(400).json({ error: 'Supplier and items summary are required.' });
  }
  const poCode = `PO-AVZ-${Math.floor(1000 + Math.random() * 8900)}`;
  const ins = db
    .prepare(
      'INSERT INTO supplier_orders (supplier_id, po_code, items_summary, total_cost_pkr, payment_status, fulfillment_status) VALUES (?, ?, ?, ?, ?, ?)'
    )
    .run(
      Number(supplier_id),
      poCode,
      items_summary.trim().slice(0, 300),
      Math.max(0, Math.round(Number(total_cost_pkr || 0))),
      (payment_status || 'Pending Settlement').trim(),
      'Ordered'
    );
  logAudit(req.user!.email, req.user!.role, 'CREATE_SUPPLIER_PO', poCode, items_summary.trim());
  res.status(201).json({ id: ins.lastInsertRowid, po_code: poCode });
});

app.patch('/api/admin/suppliers/orders/:id', requireAdmin, (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const { payment_status, fulfillment_status } = req.body as { payment_status?: string; fulfillment_status?: string };
  const row = db.prepare('SELECT id, po_code FROM supplier_orders WHERE id = ?').get(id) as
    | { id: number; po_code: string }
    | undefined;
  if (!row) return res.status(404).json({ error: 'Purchase order not found.' });
  db.prepare(
    'UPDATE supplier_orders SET payment_status = COALESCE(?, payment_status), fulfillment_status = COALESCE(?, fulfillment_status) WHERE id = ?'
  ).run(payment_status || null, fulfillment_status || null, id);
  logAudit(req.user!.email, req.user!.role, 'UPDATE_SUPPLIER_PO', row.po_code, `Status=${fulfillment_status || 'unchanged'}`);
  res.json({ ok: true });
});

app.post('/api/admin/approvals/:id/decide', requireAdmin, (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const { decision } = req.body as { decision?: 'Approved' | 'Rejected' };
  const reqRow = db.prepare('SELECT * FROM admin_approvals WHERE id = ?').get(id) as
    | { id: number; action_type: string; payload_json: string; requested_by_email: string; status: string }
    | undefined;

  if (!reqRow) return res.status(404).json({ error: 'Approval request not found.' });
  if (reqRow.status !== 'Pending Dual Approval') return res.status(400).json({ error: 'Request already finalized.' });

  if (reqRow.requested_by_email === req.user!.email) {
    return res.status(403).json({
      error: 'Dual-Owner Policy: The second Super Admin account must approve or reject this request.',
    });
  }

  db.prepare('UPDATE admin_approvals SET status = ?, approved_by_email = ? WHERE id = ?').run(
    decision === 'Approved' ? 'Approved' : 'Rejected',
    req.user!.email,
    id
  );

  if (decision === 'Approved') {
    const payload = JSON.parse(reqRow.payload_json || '{}') as Record<string, unknown>;
    if (reqRow.action_type === 'HIGH_VALUE_REFUND' && payload.order_id) {
      db.prepare("UPDATE orders SET order_status = 'Refunded', payment_status = 'Refunded', updated_at = datetime('now') WHERE id = ?").run(
        Number(payload.order_id)
      );
      db.prepare('INSERT INTO order_events (order_id, status, note, actor) VALUES (?, ?, ?, ?)').run(
        Number(payload.order_id),
        'Refunded',
        `Dual-owner approved refund executed by ${req.user!.email}`,
        'Dual Owner Governance'
      );
    } else if (reqRow.action_type === 'MAINTENANCE_MODE') {
      const s = getSiteSettings();
      s.maintenance_mode = Boolean(payload.enabled);
      saveSiteSettings(s);
    }
  }

  logAudit(req.user!.email, req.user!.role, `DUAL_APPROVAL_${decision?.toUpperCase()}`, `Approval #${id}`, reqRow.action_type);
  res.json({ ok: true });
});

app.put('/api/admin/settings', requireAdmin, (req: AuthedRequest, res) => {
  const current = getSiteSettings();
  const incoming = req.body as Partial<SiteSettings>;

  if (typeof incoming.maintenance_mode === 'boolean' && incoming.maintenance_mode !== current.maintenance_mode) {
    db.prepare(
      'INSERT INTO admin_approvals (action_type, description, payload_json, requested_by_email) VALUES (?, ?, ?, ?)'
    ).run(
      'MAINTENANCE_MODE',
      `${incoming.maintenance_mode ? 'Enable' : 'Disable'} Storefront Maintenance Mode`,
      JSON.stringify({ enabled: incoming.maintenance_mode }),
      req.user!.email
    );
  }

  const safeHeroImage =
    typeof incoming.hero_image_url === 'string' &&
    (incoming.hero_image_url.startsWith('/') || incoming.hero_image_url.startsWith('https://'))
      ? incoming.hero_image_url.trim()
      : current.hero_image_url;

  const nextSettings: SiteSettings = {
    ...current,
    announcement_text: incoming.announcement_text ?? current.announcement_text,
    announcement_visible: incoming.announcement_visible ?? current.announcement_visible,
    hero_kicker: incoming.hero_kicker ?? current.hero_kicker,
    hero_headline: incoming.hero_headline ?? current.hero_headline,
    hero_subheadline: incoming.hero_subheadline ?? current.hero_subheadline,
    hero_cta_label: incoming.hero_cta_label ?? current.hero_cta_label,
    hero_image_url: safeHeroImage,
    homepage_theme_mode:
      incoming.homepage_theme_mode === 'manual'
        ? 'manual'
        : incoming.homepage_theme_mode === 'auto_daily'
        ? 'auto_daily'
        : current.homepage_theme_mode ?? 'auto_daily',
    homepage_theme_index:
      typeof incoming.homepage_theme_index === 'number' && !Number.isNaN(incoming.homepage_theme_index)
        ? ((Math.round(incoming.homepage_theme_index) % 20) + 20) % 20
        : current.homepage_theme_index ?? 0,
    pk_standard_delivery_pkr: FIXED_STORE_DELIVERY_PKR,
    pk_free_shipping_threshold_pkr: 0,
    homepage_sections: incoming.homepage_sections
      ? {
          featured_categories: Boolean(incoming.homepage_sections.featured_categories),
          new_arrivals: Boolean(incoming.homepage_sections.new_arrivals),
          best_sellers: Boolean(incoming.homepage_sections.best_sellers),
          trending: Boolean(incoming.homepage_sections.trending),
          deals: Boolean(incoming.homepage_sections.deals),
          brands: Boolean(incoming.homepage_sections.brands),
          recently_viewed: Boolean(incoming.homepage_sections.recently_viewed),
          recommendations: Boolean(incoming.homepage_sections.recommendations),
          benefits: Boolean(incoming.homepage_sections.benefits),
          reviews: Boolean(incoming.homepage_sections.reviews),
          gallery: Boolean(incoming.homepage_sections.gallery),
        }
      : current.homepage_sections,
    monthly_operating_expense_pkr:
      typeof incoming.monthly_operating_expense_pkr === 'number'
        ? incoming.monthly_operating_expense_pkr
        : current.monthly_operating_expense_pkr,
    active_countries: ['PK'],
    enabled_languages:
      Array.isArray(incoming.enabled_languages) && incoming.enabled_languages.length > 0
        ? incoming.enabled_languages
        : current.enabled_languages,
    currency_rates_from_pkr: { PKR: 1, USD: 1, GBP: 1, AED: 1, EUR: 1, SAR: 1 },
    payment_gateways: Array.isArray(incoming.payment_gateways) ? incoming.payment_gateways : current.payment_gateways,
    courier_partners: Array.isArray(incoming.courier_partners) ? incoming.courier_partners : current.courier_partners,
    maintenance_mode: current.maintenance_mode,
  };

  saveSiteSettings(nextSettings);
  logAudit(req.user!.email, req.user!.role, 'UPDATE_SITE_DESIGN', 'site_settings', 'Updated storefront settings (Fixed PKR 250 delivery).');
  res.json({ settings: nextSettings });
});

app.get('/api/admin/export/products.csv', requireAdmin, (_req, res) => {
  const rows = db.prepare('SELECT sku, supplier_sku, name, brand, category_slug, selling_price_pkr, wholesale_cost_pkr, stock, status, image_url, gallery_json, return_info FROM products ORDER BY id ASC').all() as Array<Record<string, unknown>>;
  const header = 'SKU,SupplierSKU,Name,Brand,Category,SellingPricePKR,WholesaleCostPKR,Stock,Status,ImageURL,GalleryURLs,ReturnPolicy';
  const lines = rows.map((r) => {
    let galleryPipe = '';
    try {
      const arr = JSON.parse(String(r.gallery_json || '[]'));
      if (Array.isArray(arr)) galleryPipe = arr.join('|');
    } catch {
      galleryPipe = '';
    }
    return `"${String(r.sku)}","${String(r.supplier_sku || '').replace(/"/g, '""')}","${String(r.name).replace(/"/g, '""')}","${String(r.brand)}","${String(r.category_slug)}",${r.selling_price_pkr},${r.wholesale_cost_pkr},${r.stock},"${r.status}","${String(r.image_url || '').replace(/"/g, '""')}","${galleryPipe.replace(/"/g, '""')}","${String(r.return_info || '').replace(/"/g, '""')}"`;
  });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="avenzo_luxe_products.csv"');
  res.send([header, ...lines].join('\n'));
});

function escapeXml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

app.get('/api/admin/export/products.xls', requireAdmin, (_req, res) => {
  const rows = db
    .prepare('SELECT sku, supplier_sku, name, brand, category_slug, selling_price_pkr, wholesale_cost_pkr, stock, status FROM products ORDER BY id ASC')
    .all() as Array<Record<string, unknown>>;
  const headers = ['SKU', 'SupplierSKU', 'Name', 'Brand', 'Category', 'SellingPricePKR', 'WholesaleCostPKR', 'Stock', 'Status'];
  const xmlRows = [
    `<Row>${headers.map((h) => `<Cell><Data ss:Type="String">${escapeXml(h)}</Data></Cell>`).join('')}</Row>`,
    ...rows.map(
      (r) =>
        `<Row>` +
        `<Cell><Data ss:Type="String">${escapeXml(r.sku)}</Data></Cell>` +
        `<Cell><Data ss:Type="String">${escapeXml(r.supplier_sku || '')}</Data></Cell>` +
        `<Cell><Data ss:Type="String">${escapeXml(r.name)}</Data></Cell>` +
        `<Cell><Data ss:Type="String">${escapeXml(r.brand)}</Data></Cell>` +
        `<Cell><Data ss:Type="String">${escapeXml(r.category_slug)}</Data></Cell>` +
        `<Cell><Data ss:Type="Number">${Number(r.selling_price_pkr)}</Data></Cell>` +
        `<Cell><Data ss:Type="Number">${Number(r.wholesale_cost_pkr)}</Data></Cell>` +
        `<Cell><Data ss:Type="Number">${Number(r.stock)}</Data></Cell>` +
        `<Cell><Data ss:Type="String">${escapeXml(r.status)}</Data></Cell>` +
        `</Row>`
    ),
  ].join('\n');

  const workbook = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Worksheet ss:Name="AVENZO_LUXE_Catalog">
  <Table>
   ${xmlRows}
  </Table>
 </Worksheet>
</Workbook>`;

  res.setHeader('Content-Type', 'application/vnd.ms-excel; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="avenzo_luxe_products.xls"');
  res.send(workbook);
});

app.get('/api/admin/backup/snapshot.json', requireAdmin, (req: AuthedRequest, res) => {
  const categories = db.prepare('SELECT * FROM categories').all();
  const products = db.prepare('SELECT * FROM products').all();
  const suppliers = db.prepare('SELECT * FROM suppliers').all();
  const orders = db.prepare('SELECT * FROM orders').all();
  const sellers = db.prepare('SELECT * FROM sellers').all();

  const totalCount = categories.length + products.length + suppliers.length + orders.length + sellers.length;
  db.prepare('INSERT INTO backup_logs (triggered_by, record_count, notes) VALUES (?, ?, ?)').run(
    req.user!.email,
    totalCount,
    'Full JSON snapshot exported'
  );
  logAudit(req.user!.email, req.user!.role, 'EXPORT_BACKUP', 'database', `Exported ${totalCount} core records.`);

  const snapshot = {
    exportedAt: new Date().toISOString(),
    exportedBy: req.user!.email,
    categories,
    products,
    suppliers,
    sellers,
    orders,
    siteSettings: getSiteSettings(),
  };
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', 'attachment; filename="avenzo_luxe_backup.json"');
  res.send(JSON.stringify(snapshot, null, 2));
});

app.get('/api/admin/backup/encrypted', requireAdmin, (req: AuthedRequest, res) => {
  const categories = db.prepare('SELECT * FROM categories').all();
  const products = db.prepare('SELECT * FROM products').all();
  const suppliers = db.prepare('SELECT * FROM suppliers').all();
  const supplierOrders = db.prepare('SELECT * FROM supplier_orders').all();
  const orders = db.prepare('SELECT * FROM orders').all();
  const sellers = db.prepare('SELECT * FROM sellers').all();

  const totalCount = categories.length + products.length + suppliers.length + supplierOrders.length + orders.length + sellers.length;
  const payload = JSON.stringify({
    exportedAt: new Date().toISOString(),
    exportedBy: req.user!.email,
    categories,
    products,
    suppliers,
    supplierOrders,
    sellers,
    orders,
    siteSettings: getSiteSettings(),
  });

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', RUNTIME_BACKUP_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(payload, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  db.prepare('INSERT INTO backup_logs (triggered_by, record_count, notes) VALUES (?, ?, ?)').run(
    req.user!.email,
    totalCount,
    'AES-256-GCM Encrypted Backup generated'
  );
  logAudit(req.user!.email, req.user!.role, 'EXPORT_ENCRYPTED_BACKUP', 'database', `AES-256 encrypted ${totalCount} core records.`);

  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', 'attachment; filename="avenzo_luxe_backup.enc.json"');
  res.send(
    JSON.stringify(
      {
        algorithm: 'aes-256-gcm',
        createdAt: new Date().toISOString(),
        recordCount: totalCount,
        ivBase64: iv.toString('base64'),
        authTagBase64: authTag.toString('base64'),
        ciphertextBase64: encrypted.toString('base64'),
      },
      null,
      2
    )
  );
});

app.post('/api/admin/backup/verify', requireAdmin, (req: AuthedRequest, res) => {
  const integrityRow = db.prepare('PRAGMA integrity_check').get() as { integrity_check?: string } | undefined;
  const integrityOk = integrityRow?.integrity_check === 'ok';

  const counts = {
    categories: (db.prepare('SELECT COUNT(*) as c FROM categories').get() as { c: number }).c,
    products: (db.prepare('SELECT COUNT(*) as c FROM products').get() as { c: number }).c,
    suppliers: (db.prepare('SELECT COUNT(*) as c FROM suppliers').get() as { c: number }).c,
    orders: (db.prepare('SELECT COUNT(*) as c FROM orders').get() as { c: number }).c,
    users: (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c,
  };
  const totalRecords = Object.values(counts).reduce((a, b) => a + b, 0);

  db.prepare('INSERT INTO backup_logs (triggered_by, record_count, notes) VALUES (?, ?, ?)').run(
    req.user!.email,
    totalRecords,
    `Restore & Integrity Test: ${integrityOk ? 'PASSED' : 'WARNING'}`
  );
  logAudit(req.user!.email, req.user!.role, 'VERIFY_BACKUP_RESTORE', 'database', `PRAGMA integrity_check=${integrityRow?.integrity_check || 'unknown'}`);

  res.json({
    ok: integrityOk,
    integrity: integrityRow?.integrity_check || 'unknown',
    counts,
    verifiedAt: new Date().toISOString(),
  });
});

// ==========================================
// VITE / STATIC SERVING
// ==========================================

async function startServer() {
  const PORT = Number(process.env.PORT || 3000);
  const httpServer = http.createServer(app);
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (result?.code) {
          const patched = result.code.replace(
            /transport\.connect\s*\(\s*createHMRHandler\s*\(\s*handleMessage\s*\)\s*\)\s*;?/,
            '/* HMR disabled */'
          );
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache');
          return res.send(patched);
        }
      } catch {
        // Fall back to default Vite middleware
      }
      next();
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const shutdown = () => {
    httpServer.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`AVENZO LUXE server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start AVENZO LUXE server:', err);
  process.exit(1);
});
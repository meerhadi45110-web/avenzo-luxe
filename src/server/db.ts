import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { SiteSettings } from '../shared/types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'avenzo_luxe.db');
export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function ensureColumn(table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      mobile TEXT NOT NULL DEFAULT '',
      country TEXT NOT NULL DEFAULT 'PK',
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'customer',
      owner_slot TEXT DEFAULT NULL,
      mfa_enabled INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      role TEXT NOT NULL,
      device_info TEXT NOT NULL DEFAULT 'Web Browser',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS user_addresses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      label TEXT NOT NULL DEFAULT 'Home',
      recipient_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      country TEXT NOT NULL DEFAULT 'PK',
      city TEXT NOT NULL,
      address TEXT NOT NULL,
      postal_code TEXT NOT NULL DEFAULT '00000',
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL,
      otp_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      subcategories_json TEXT NOT NULL DEFAULT '[]',
      description TEXT NOT NULL DEFAULT '',
      is_visible INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_name TEXT NOT NULL,
      country TEXT NOT NULL,
      contact_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      website TEXT NOT NULL DEFAULT '',
      categories_json TEXT NOT NULL DEFAULT '[]',
      payment_terms TEXT NOT NULL,
      delivery_conditions TEXT NOT NULL,
      integration_type TEXT NOT NULL DEFAULT 'authorized_manual_csv',
      reliability_score REAL NOT NULL DEFAULT 95.0,
      avg_lead_days INTEGER NOT NULL DEFAULT 4,
      status TEXT NOT NULL DEFAULT 'Active',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sellers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE,
      store_name TEXT NOT NULL,
      country TEXT NOT NULL DEFAULT 'PK',
      commission_rate_pct REAL NOT NULL DEFAULT 12.0,
      payout_iban TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Pending Approval',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sku TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      brand TEXT NOT NULL,
      category_slug TEXT NOT NULL,
      subcategory TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL,
      original_price_pkr INTEGER NOT NULL,
      selling_price_pkr INTEGER NOT NULL,
      stock INTEGER NOT NULL DEFAULT 0,
      sizes_json TEXT NOT NULL DEFAULT '[]',
      colors_json TEXT NOT NULL DEFAULT '[]',
      weight_kg REAL NOT NULL DEFAULT 0.5,
      specs_json TEXT NOT NULL DEFAULT '{}',
      delivery_info TEXT NOT NULL DEFAULT '',
      return_info TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL,
      gallery_json TEXT NOT NULL DEFAULT '[]',
      video_url TEXT NOT NULL DEFAULT '',
      badge TEXT NOT NULL DEFAULT 'None',
      status TEXT NOT NULL DEFAULT 'Active',
      supplier_id INTEGER DEFAULT NULL,
      seller_id INTEGER DEFAULT NULL,
      wholesale_cost_pkr INTEGER NOT NULL DEFAULT 0,
      moq INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL,
      user_id INTEGER DEFAULT NULL,
      author_name TEXT NOT NULL,
      rating INTEGER NOT NULL,
      comment TEXT NOT NULL,
      verified_purchase INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_code TEXT NOT NULL UNIQUE,
      user_id INTEGER DEFAULT NULL,
      customer_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      country TEXT NOT NULL,
      city TEXT NOT NULL,
      address TEXT NOT NULL,
      postal_code TEXT NOT NULL,
      currency TEXT NOT NULL DEFAULT 'PKR',
      exchange_rate REAL NOT NULL DEFAULT 1.0,
      subtotal_pkr INTEGER NOT NULL,
      discount_pkr INTEGER NOT NULL DEFAULT 0,
      delivery_fee_pkr INTEGER NOT NULL DEFAULT 0,
      total_pkr INTEGER NOT NULL,
      coupon_code TEXT DEFAULT NULL,
      payment_method TEXT NOT NULL,
      payment_status TEXT NOT NULL DEFAULT 'Pending',
      order_status TEXT NOT NULL DEFAULT 'New',
      courier_name TEXT NOT NULL DEFAULT 'TCS Priority',
      tracking_number TEXT NOT NULL DEFAULT '',
      estimated_delivery TEXT NOT NULL DEFAULT '',
      risk_flag TEXT NOT NULL DEFAULT 'Normal',
      items_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS order_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      status TEXT NOT NULL,
      note TEXT NOT NULL,
      actor TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS coupons (
      code TEXT PRIMARY KEY,
      discount_type TEXT NOT NULL,
      value REAL NOT NULL,
      min_order_pkr INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      expires_at TEXT NOT NULL DEFAULT '2027-12-31'
    );

    CREATE TABLE IF NOT EXISTS site_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_approvals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      action_type TEXT NOT NULL,
      description TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      requested_by_email TEXT NOT NULL,
      approved_by_email TEXT DEFAULT NULL,
      status TEXT NOT NULL DEFAULT 'Pending Dual Approval',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_email TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      target TEXT NOT NULL,
      details TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      assistant_role TEXT NOT NULL,
      user_email TEXT NOT NULL,
      prompt_summary TEXT NOT NULL,
      model_used TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS backup_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      triggered_by TEXT NOT NULL,
      record_count INTEGER NOT NULL,
      notes TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS support_tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_email TEXT NOT NULL,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Open',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS newsletter_subscribers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS login_challenges (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      challenge_token TEXT NOT NULL UNIQUE,
      otp_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS user_bag_wishlist (
      user_id INTEGER PRIMARY KEY,
      cart_json TEXT NOT NULL DEFAULT '[]',
      wishlist_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS product_alerts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL,
      email TEXT NOT NULL,
      alert_type TEXT NOT NULL,
      target_price_pkr INTEGER DEFAULT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS supplier_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      supplier_id INTEGER NOT NULL,
      po_code TEXT NOT NULL UNIQUE,
      items_summary TEXT NOT NULL,
      total_cost_pkr INTEGER NOT NULL DEFAULT 0,
      payment_status TEXT NOT NULL DEFAULT 'Pending Settlement',
      fulfillment_status TEXT NOT NULL DEFAULT 'Ordered',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE CASCADE
    );
  `);

  // Safe migrations for existing databases
  ensureColumn('products', 'gallery_json', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn('products', 'video_url', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('products', 'seller_id', 'INTEGER DEFAULT NULL');
  ensureColumn('products', 'variants_json', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn('products', 'affiliate_url', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('products', 'affiliate_partner', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('orders', 'risk_flag', "TEXT NOT NULL DEFAULT 'Normal'");
  ensureColumn('orders', 'tax_pkr', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('orders', 'loyalty_points_used', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('orders', 'loyalty_discount_pkr', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('orders', 'delivery_method', "TEXT NOT NULL DEFAULT 'standard'");
  ensureColumn('orders', 'cart_reminder_consent', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('users', 'loyalty_points', 'INTEGER NOT NULL DEFAULT 250');
  ensureColumn('users', 'preferred_payment_method', "TEXT NOT NULL DEFAULT 'Cash on Delivery'");
  ensureColumn('support_tickets', 'admin_reply', "TEXT NOT NULL DEFAULT ''");

  seedInitialData();

  // Upgrade previously seeded Beauty/Electronics/Home/Men/Gifts/Kids/Sports SKUs to dedicated studio photos
  db.prepare("UPDATE products SET image_url = ?, gallery_json = ? WHERE sku = 'AVZ-BTY-008' AND image_url LIKE '%product_royal_oud%'").run(
    '/src/assets/images/product_gold_elixir_1795879474892.jpg',
    JSON.stringify(['/src/assets/images/product_gold_elixir_1795879474892.jpg'])
  );
  db.prepare("UPDATE products SET image_url = ?, gallery_json = ? WHERE sku = 'AVZ-ELC-009' AND image_url LIKE '%product_chronograph%'").run(
    '/src/assets/images/product_obsidian_audio_1795879473962.jpg',
    JSON.stringify(['/src/assets/images/product_obsidian_audio_1795879473962.jpg'])
  );
  db.prepare("UPDATE products SET image_url = ?, gallery_json = ? WHERE sku = 'AVZ-HOM-010' AND image_url LIKE '%product_royal_oud%'").run(
    '/src/assets/images/product_travertine_candle_1795879474811.jpg',
    JSON.stringify(['/src/assets/images/product_travertine_candle_1795879474811.jpg'])
  );
  db.prepare("UPDATE products SET image_url = ?, gallery_json = ? WHERE sku = 'AVZ-MEN-006' AND image_url LIKE '%product_silk_couture%'").run(
    '/src/assets/images/product_mens_overcoat_1795880259922.jpg',
    JSON.stringify(['/src/assets/images/product_mens_overcoat_1795880259922.jpg'])
  );
  db.prepare("UPDATE products SET image_url = ?, gallery_json = ? WHERE sku = 'AVZ-GFT-007' AND image_url LIKE '%hero_avenzo_editorial%'").run(
    '/src/assets/images/product_luxury_coffret_1795880260619.jpg',
    JSON.stringify(['/src/assets/images/product_luxury_coffret_1795880260619.jpg', '/src/assets/images/hero_avenzo_editorial_1795877455509.jpg'])
  );
  db.prepare("UPDATE products SET image_url = ?, gallery_json = ? WHERE sku = 'AVZ-KID-011' AND image_url LIKE '%product_silk_couture%'").run(
    '/src/assets/images/product_kids_blazer_1795880261208.jpg',
    JSON.stringify(['/src/assets/images/product_kids_blazer_1795880261208.jpg'])
  );
  db.prepare("UPDATE products SET image_url = ?, gallery_json = ? WHERE sku = 'AVZ-SPT-012' AND image_url LIKE '%product_atelier_bag%'").run(
    '/src/assets/images/product_sport_weekender_1795880260492.jpg',
    JSON.stringify(['/src/assets/images/product_sport_weekender_1795880260492.jpg'])
  );

  // Seed variant-specific price & stock mappings if not yet set
  const variantSeeds: Record<string, Array<{ size: string; color: string; price_delta_pkr: number; stock: number }>> = {
    'AVZ-BAG-002': [
      { size: 'Medium 34cm', color: 'Noir / Brushed Gold', price_delta_pkr: 0, stock: 6 },
      { size: 'Large 40cm', color: 'Noir / Brushed Gold', price_delta_pkr: 18000, stock: 4 },
      { size: 'Medium 34cm', color: 'Espresso', price_delta_pkr: 0, stock: 4 },
    ],
    'AVZ-PRF-003': [
      { size: '50ml', color: 'Amber Crystal', price_delta_pkr: -9500, stock: 16 },
      { size: '100ml', color: 'Amber Crystal', price_delta_pkr: 0, stock: 12 },
    ],
    'AVZ-BTY-008': [
      { size: '30ml', color: 'Golden Amber', price_delta_pkr: -5500, stock: 20 },
      { size: '50ml', color: 'Golden Amber', price_delta_pkr: 0, stock: 14 },
    ],
  };
  for (const [sku, list] of Object.entries(variantSeeds)) {
    db.prepare("UPDATE products SET variants_json = ? WHERE sku = ? AND variants_json = '[]'").run(JSON.stringify(list), sku);
  }
}

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  announcement_text:
    'Complimentary insured courier delivery across Pakistan on orders above PKR 25,000 · International DHL Express enabled',
  announcement_visible: true,
  hero_kicker: 'Autumn / Winter Maison Collection',
  hero_headline: 'Beyond Luxury. Beyond Style.',
  hero_subheadline:
    'Precision Swiss horology, full-grain Italian leather, and rare oud formulations curated for Pakistan and international collectors.',
  hero_cta_label: 'Explore the Collection',
  hero_image_url: '/src/assets/images/hero_avenzo_editorial_1795877455509.jpg',
  homepage_theme_mode: 'auto_daily',
  homepage_theme_index: 0,
  pk_standard_delivery_pkr: 650,
  pk_free_shipping_threshold_pkr: 25000,
  homepage_sections: {
    featured_categories: true,
    new_arrivals: true,
    best_sellers: true,
    trending: true,
    deals: true,
    brands: true,
    recently_viewed: true,
    recommendations: true,
    benefits: true,
    reviews: true,
    gallery: true,
  },
  maintenance_mode: false,
  monthly_operating_expense_pkr: 480000,
  active_countries: ['PK', 'AE', 'SA', 'GB', 'US', 'CA', 'DE', 'FR'],
  enabled_languages: ['en', 'ur', 'sd', 'ar', 'fr', 'de', 'es', 'zh'],
  currency_rates_from_pkr: {
    PKR: 1,
    USD: 0.0036,
    GBP: 0.0028,
    AED: 0.0132,
    EUR: 0.0033,
    SAR: 0.0135,
  },
  payment_gateways: [
    { id: 'cod', name: 'Cash on Delivery (Pakistan)', region: 'Pakistan', mode: 'Active Manual' },
    { id: 'bank_ibft', name: 'Bank Transfer / IBFT', region: 'Pakistan', mode: 'Active Manual' },
    { id: 'easypaisa', name: 'Easypaisa Merchant', region: 'Pakistan', mode: 'Merchant API Pending' },
    { id: 'jazzcash', name: 'JazzCash Merchant', region: 'Pakistan', mode: 'Merchant API Pending' },
    { id: 'cards', name: 'Visa / Mastercard Gateway', region: 'International', mode: 'Merchant API Pending' },
    { id: 'paypal', name: 'PayPal / Apple Pay / Google Pay', region: 'International', mode: 'Merchant API Pending' },
  ],
  courier_partners: [
    { id: 'tcs', name: 'TCS Priority Express', region: 'Pakistan', mode: 'Manual AWB' },
    { id: 'leopards', name: 'Leopards Courier', region: 'Pakistan', mode: 'Manual AWB' },
    { id: 'mp', name: 'M&P Logistics', region: 'Pakistan', mode: 'Official API Pending' },
    { id: 'pakistan_post', name: 'Pakistan Post Registered', region: 'Pakistan', mode: 'Manual AWB' },
    { id: 'dhl', name: 'DHL Express Worldwide', region: 'International', mode: 'Manual AWB' },
    { id: 'fedex', name: 'FedEx International Priority', region: 'International', mode: 'Official API Pending' },
    { id: 'ups', name: 'UPS Worldwide Saver', region: 'International', mode: 'Official API Pending' },
  ],
};

function seedInitialData(): void {
  const settingsRow = db.prepare('SELECT key FROM site_settings WHERE key = ?').get('main');
  if (!settingsRow) {
    db.prepare('INSERT INTO site_settings (key, value_json) VALUES (?, ?)').run(
      'main',
      JSON.stringify(DEFAULT_SITE_SETTINGS)
    );
  }

  const catCount = (db.prepare('SELECT COUNT(*) as c FROM categories').get() as { c: number }).c;
  if (catCount === 0) {
    const categories = [
      ['watches', 'Watches', ['Mechanical Chronographs', 'Dress Timepieces', 'Collector Editions'], 'Swiss and Japanese automatic timepieces with sapphire crystals.', 1],
      ['bags', 'Bags', ['Structured Totes', 'Weekenders', 'Crossbody'], 'Full-grain Italian calfskin and hand-burnished brass hardware.', 2],
      ['perfumes', 'Perfumes', ['Extrait de Parfum', 'Royal Oud', 'Floral Amber'], 'High-concentration fragrances crafted with aged agarwood and saffron.', 3],
      ['women', 'Women', ['Cashmere Outerwear', 'Silk Eveningwear', 'Tailoring'], 'Architectural silhouettes in double-faced wool and mulberry silk.', 4],
      ['men', 'Men', ['Bespoke Overcoats', 'Knitwear', 'Formal Shirting'], 'Refined tailoring engineered for breathable drape and poise.', 5],
      ['shoes', 'Shoes', ['Suede Loafers', 'Evening Heels', 'Leather Boots'], 'Blake-stitched Italian footwear crafted on anatomical lasts.', 6],
      ['beauty', 'Beauty', ['Botanical Serums', 'Night Elixirs', 'Gold Infusions'], 'Clinical-grade luxury skincare formulated without parabens.', 7],
      ['electronics', 'Electronics', ['Acoustic Audio', 'Smart Timekeeping', 'Desk Objects'], 'Anodized aluminum audio instruments and minimalist hardware.', 8],
      ['home-living', 'Home & Living', ['Travertine Objects', 'Scented Candles', 'Cashmere Throws'], 'Sculptural home accents carved from natural stone and smoked glass.', 9],
      ['kids', 'Kids', ['Junior Heritage Coats', 'Occasionwear', 'Accessories'], 'Heirloom-grade organic cotton and merino wool essentials.', 10],
      ['sports', 'Sports', ['Performance Outerwear', 'Leather Golf Bags', 'Travel Gear'], 'Technical fabrics designed for court, green, and alpine transit.', 11],
      ['gifts', 'Gifts', ['Signature Coffrets', 'Monogrammed Sets', 'Corporate Editions'], 'Black-and-gold lacquer presentation boxes with wax-sealed notes.', 12],
    ] as const;

    const insertCat = db.prepare(
      'INSERT INTO categories (slug, name, subcategories_json, description, sort_order) VALUES (?, ?, ?, ?, ?)'
    );
    for (const [slug, name, subs, desc, order] of categories) {
      insertCat.run(slug, name, JSON.stringify(subs), desc, order);
    }
  }

  const supCount = (db.prepare('SELECT COUNT(*) as c FROM suppliers').get() as { c: number }).c;
  if (supCount === 0) {
    const insertSup = db.prepare(`
      INSERT INTO suppliers (
        company_name, country, contact_name, email, phone, website,
        categories_json, payment_terms, delivery_conditions,
        integration_type, reliability_score, avg_lead_days, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertSup.run(
      'Aurélien Horology Atelier',
      'Switzerland',
      'Marc-Antoine Viret',
      'atelier@aurelien-geneve.example',
      '+41 22 555 0192',
      'https://aurelien-horology.example',
      JSON.stringify(['watches', 'electronics']),
      'Net 30 · LC / Wire',
      'Insured DHL Express Air Freight (3-5 business days)',
      'authorized_manual_csv',
      98.4,
      4,
      'Active'
    );
    insertSup.run(
      'Casa Pelle Milano',
      'Italy',
      'Elena Rossi',
      'concierge@casapelle.example',
      '+39 02 555 0144',
      'https://casapelle.example',
      JSON.stringify(['bags', 'shoes', 'gifts']),
      '50% Deposit / 50% On Dispatch',
      'Climate-controlled air parcel · Dust bags included',
      'authorized_manual_csv',
      96.8,
      5,
      'Active'
    );
    insertSup.run(
      'Markaz Verified Luxury Partner',
      'Pakistan',
      'Tariq Mahmood',
      'b2b@markaz-partner.example',
      '+92 300 555 0181',
      'https://markaz.app',
      JSON.stringify(['women', 'men', 'kids', 'home-living']),
      '14-Day Settlement · Bank Transfer',
      'TCS / Leopards Overnight Domestic Dispatch (Manual CSV Sync)',
      'authorized_manual_csv',
      93.5,
      2,
      'Active'
    );
    insertSup.run(
      'Zarya Atelier & Parfums',
      'Pakistan / UAE',
      'Sanaullah Qureshi',
      'supply@zarya-atelier.example',
      '+971 4 555 0119',
      'https://zarya.pk',
      JSON.stringify(['perfumes', 'beauty', 'sports']),
      'Net 15 · Escrow Settlement',
      'Hazmat-compliant air & domestic ground courier (Manual CSV Sync)',
      'pending_verification',
      91.2,
      3,
      'Under Review'
    );
  }

  // Ensure all investigated Pakistan supplier & dropshipping platforms from specification exist honestly in directory
  const pkSupplierDirectory: Array<[string, string, string, string, string, string, string[], string, string, 'authorized_manual_csv' | 'pending_verification', number, number, string]> = [
    ['Oshi Dropshipping', 'Pakistan', 'Vendor Onboarding Desk', 'partners@oshi.example', '+92 300 555 0211', 'https://oshi.pk', ['women', 'men', 'shoes'], 'Settlement on Official Verification', 'Pending formal supplier agreement & API check', 'pending_verification', 86.0, 4, 'Under Review'],
    ['Sada Dropshipping', 'Pakistan', 'Wholesale Integration Team', 'wholesale@sada.example', '+92 300 555 0212', 'https://sada.pk', ['home-living', 'gifts'], 'Settlement on Official Verification', 'Pending formal supplier agreement & API check', 'pending_verification', 84.5, 4, 'Under Review'],
    ['HHC Dropshipping', 'Pakistan', 'Supplier Compliance Desk', 'supply@hhc.example', '+92 300 555 0213', 'https://hhcdropshipping.example', ['electronics', 'beauty'], 'Settlement on Official Verification', 'Pending formal supplier agreement & API check', 'pending_verification', 85.0, 3, 'Under Review'],
    ['Kaarobar', 'Pakistan', 'B2B Operations', 'b2b@kaarobar.example', '+92 300 555 0214', 'https://kaarobar.pk', ['men', 'sports', 'bags'], 'Settlement on Official Verification', 'Pending formal B2B verification & CSV export audit', 'pending_verification', 87.2, 3, 'Under Review'],
    ['Tijarat.pk', 'Pakistan', 'Merchant Trade Desk', 'merchants@tijarat.example', '+92 300 555 0215', 'https://tijarat.pk', ['electronics', 'home-living', 'kids'], 'Settlement on Official Verification', 'Pending formal trade verification', 'pending_verification', 88.0, 3, 'Under Review'],
    ['Dastgyr', 'Pakistan', 'Key Accounts', 'enterprise@dastgyr.example', '+92 300 555 0216', 'https://dastgyr.com', ['home-living', 'beauty', 'gifts'], 'Settlement on Official Verification', 'Pending formal wholesale API & SLA review', 'pending_verification', 89.4, 2, 'Under Review'],
    ['Daraz Seller / Affiliate Feed', 'Pakistan', 'Daraz Open Platform Desk', 'seller-api@daraz.example', '+92 21 111 132 729', 'https://daraz.pk', ['electronics', 'women', 'men', 'home-living', 'beauty'], 'Daraz Seller Payout Policy', 'Pending official Daraz Open Platform API credentials & Seller CSV feed authorization', 'pending_verification', 90.5, 3, 'Under Review'],
  ];
  for (const sup of pkSupplierDirectory) {
    const exists = db.prepare('SELECT id FROM suppliers WHERE company_name = ?').get(sup[0]);
    if (!exists) {
      db.prepare(`
        INSERT INTO suppliers (
          company_name, country, contact_name, email, phone, website,
          categories_json, payment_terms, delivery_conditions,
          integration_type, reliability_score, avg_lead_days, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        sup[0],
        sup[1],
        sup[2],
        sup[3],
        sup[4],
        sup[5],
        JSON.stringify(sup[6]),
        sup[7],
        sup[8],
        sup[9],
        sup[10],
        sup[11],
        sup[12]
      );
    }
  }

  const poCount = (db.prepare('SELECT COUNT(*) as c FROM supplier_orders').get() as { c: number }).c;
  if (poCount === 0) {
    const firstSup = db.prepare('SELECT id FROM suppliers ORDER BY id ASC LIMIT 1').get() as { id: number } | undefined;
    const thirdSup = db.prepare("SELECT id FROM suppliers WHERE company_name LIKE 'Markaz%' LIMIT 1").get() as { id: number } | undefined;
    if (firstSup) {
      db.prepare('INSERT INTO supplier_orders (supplier_id, po_code, items_summary, total_cost_pkr, payment_status, fulfillment_status) VALUES (?, ?, ?, ?, ?, ?)').run(
        firstSup.id,
        'PO-AVZ-2026-01',
        'Aurélien Chronograph 41mm × 4 units',
        792000,
        'Paid',
        'Received'
      );
    }
    if (thirdSup) {
      db.prepare('INSERT INTO supplier_orders (supplier_id, po_code, items_summary, total_cost_pkr, payment_status, fulfillment_status) VALUES (?, ?, ?, ?, ?, ?)').run(
        thirdSup.id,
        'PO-AVZ-2026-02',
        'Noir Cashmere Trench × 3 + Wool Overcoat × 4',
        476000,
        'Pending',
        'In Transit'
      );
    }
  }

  const catalogInitializedRow = db.prepare('SELECT key FROM site_settings WHERE key = ?').get('catalog_initialized');
  const prodCount = (db.prepare('SELECT COUNT(*) as c FROM products').get() as { c: number }).c;
  if (!catalogInitializedRow && prodCount === 0) {
    db.prepare('INSERT OR REPLACE INTO site_settings (key, value_json) VALUES (?, ?)').run('catalog_initialized', 'true');
    const insertProd = db.prepare(`
      INSERT INTO products (
        sku, name, brand, category_slug, subcategory, description,
        original_price_pkr, selling_price_pkr, stock, sizes_json, colors_json,
        weight_kg, specs_json, delivery_info, return_info, image_url, gallery_json,
        badge, status, supplier_id, wholesale_cost_pkr, moq
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const products = [
      [
        'AVZ-WCH-001',
        'Aurélien Chronograph 41mm Brushed Gold',
        'AVENZO HOROLOGY',
        'watches',
        'Mechanical Chronographs',
        'Swiss automatic column-wheel chronograph housed in brushed 18k gold PVD stainless steel with sapphire exhibition caseback and hand-stitched alligator strap.',
        345000,
        295000,
        9,
        JSON.stringify(['41mm']),
        JSON.stringify(['Obsidian / 18k Gold']),
        0.35,
        JSON.stringify({ Movement: 'Automatic Calibre AV-90', Crystal: 'Domed Sapphire AR', WaterResistance: '100m / 10 ATM', PowerReserve: '68 Hours' }),
        'Insured TCS Priority in Pakistan (1-2 days) · DHL Express Worldwide (3-5 days)',
        '14-day unworn seal-intact exchange or full refund',
        '/src/assets/images/product_chronograph_watch_1795877456897.jpg',
        JSON.stringify(['/src/assets/images/product_chronograph_watch_1795877456897.jpg', '/src/assets/images/hero_avenzo_editorial_1795877455509.jpg']),
        'Limited Edition',
        'Active',
        1,
        198000,
        1,
      ],
      [
        'AVZ-BAG-002',
        'Astra Structured Calfskin Atelier Tote',
        'AVENZO MILANO',
        'bags',
        'Structured Totes',
        'Architectural top-handle silhouette sculpted from full-grain vegetable-tanned Italian calfskin with brushed brass turn-lock closure and suede-lined compartments.',
        195000,
        168000,
        14,
        JSON.stringify(['Medium 34cm', 'Large 40cm']),
        JSON.stringify(['Noir / Brushed Gold', 'Espresso']),
        1.1,
        JSON.stringify({ Leather: 'Full-Grain Tuscan Calfskin', Hardware: 'Solid Brushed Brass', Lining: 'Micro-Suede', Origin: 'Milan, Italy' }),
        'Complimentary signature dust bag & white-glove courier delivery',
        '14-day unused return with authenticity seal',
        '/src/assets/images/product_atelier_bag_1795877457019.jpg',
        JSON.stringify(['/src/assets/images/product_atelier_bag_1795877457019.jpg', '/src/assets/images/hero_avenzo_editorial_1795877455509.jpg']),
        'Best Seller',
        'Active',
        2,
        104000,
        2,
      ],
      [
        'AVZ-PRF-003',
        'Oud Majestic Extrait de Parfum 100ml',
        'AVENZO PARFUMS',
        'perfumes',
        'Extrait de Parfum',
        '32% pure oil concentration blending aged Cambodian oud, Kashmiri saffron, smoked black amber, and Madagascar vanilla in heavy architectural cut crystal.',
        48000,
        39500,
        28,
        JSON.stringify(['50ml', '100ml']),
        JSON.stringify(['Amber Crystal']),
        0.65,
        JSON.stringify({ Concentration: 'Extrait de Parfum (32%)', TopNotes: 'Saffron, Bergamot', HeartNotes: 'Cambodian Oud, Damask Rose', BaseNotes: 'Black Amber, Sandalwood' }),
        'Same-day dispatch in Lahore, Karachi & Islamabad · Sealed glass protection',
        '7-day unopened cellophane return policy',
        '/src/assets/images/product_royal_oud_parfum_1795877456772.jpg',
        JSON.stringify(['/src/assets/images/product_royal_oud_parfum_1795877456772.jpg', '/src/assets/images/hero_avenzo_editorial_1795877455509.jpg']),
        'New Arrival',
        'Active',
        4,
        21500,
        5,
      ],
      [
        'AVZ-WMN-004',
        'Noir Double-Faced Cashmere Trench & Silk Drape',
        'AVENZO ATELIER',
        'women',
        'Cashmere Outerwear',
        'Hand-finished double-faced Mongolian cashmere overcoat paired with a detachable champagne mulberry silk evening stole.',
        145000,
        118000,
        7,
        JSON.stringify(['XS', 'S', 'M', 'L']),
        JSON.stringify(['Midnight Noir / Champagne']),
        1.35,
        JSON.stringify({ Composition: '90% Cashmere, 10% Mulberry Silk', Construction: 'Unlined Hand-Felled Seams', Care: 'Specialist Dry Clean' }),
        'Delivered in breathable cotton garment carrier within 48 hours',
        '14-day complimentary size exchange',
        '/src/assets/images/product_silk_couture_1795877458507.jpg',
        JSON.stringify(['/src/assets/images/product_silk_couture_1795877458507.jpg']),
        'Exclusive',
        'Active',
        3,
        72000,
        2,
      ],
      [
        'AVZ-SHO-005',
        'Sorrento Suede Horsebit Loafers',
        'AVENZO CALZATURE',
        'shoes',
        'Suede Loafers',
        'Velvety water-repellent Italian kid suede loafers detailed with signature solid brass horsebit hardware and Goodyear-welted leather soles.',
        78000,
        64500,
        16,
        JSON.stringify(['EU 40', 'EU 41', 'EU 42', 'EU 43', 'EU 44']),
        JSON.stringify(['Obsidian Suede', 'Dark Tobacco']),
        0.9,
        JSON.stringify({ Upper: 'Italian Kid Suede', Sole: 'Oak-Bark Tanned Leather', Construction: 'Blake-Stitched' }),
        'Includes cedarwood shoe trees and flannel travel pouches',
        '14-day unworn sole return or size swap',
        '/src/assets/images/product_obsidian_footwear_1795877457871.jpg',
        JSON.stringify(['/src/assets/images/product_obsidian_footwear_1795877457871.jpg']),
        'Best Seller',
        'Active',
        2,
        39000,
        2,
      ],
      [
        'AVZ-MEN-006',
        'Sovereign Tailored Wool Overcoat',
        'AVENZO SARTORIA',
        'men',
        'Bespoke Overcoats',
        'Structured peak-lapel winter overcoat tailored from 520gsm Loro Piana virgin wool with horn buttons and cupro jacquard lining.',
        132000,
        108000,
        11,
        JSON.stringify(['48', '50', '52', '54']),
        JSON.stringify(['Charcoal Obsidian']),
        1.45,
        JSON.stringify({ Fabric: '100% Virgin Wool 520gsm', Lining: 'Bemberg Cupro', Lapel: 'Peak Sartorial' }),
        'Complimentary express delivery & garment bag included',
        '14-day unworn return with tags intact',
        '/src/assets/images/product_mens_overcoat_1795880259922.jpg',
        JSON.stringify(['/src/assets/images/product_mens_overcoat_1795880259922.jpg']),
        'New Arrival',
        'Active',
        3,
        65000,
        2,
      ],
      [
        'AVZ-GFT-007',
        'Maison Collector Coffret Trio',
        'AVENZO MAISON',
        'gifts',
        'Signature Coffrets',
        'Curated presentation box uniting our Obsidian Chronograph, Italian Leather Saddle Crossbody, and Oud Majestic Extrait in a lacquered walnut case.',
        410000,
        348000,
        4,
        JSON.stringify(['Collector Edition']),
        JSON.stringify(['Obsidian & Gold']),
        2.8,
        JSON.stringify({ Contents: 'Chronograph + Leather Bag + 60ml Oud', Packaging: 'Lacquered Presentation Trunk', Personalization: 'Gold Foil Monogram' }),
        'Armored insured courier across Pakistan, UAE, UK & USA',
        '14-day sealed collector return',
        '/src/assets/images/product_luxury_coffret_1795880260619.jpg',
        JSON.stringify(['/src/assets/images/product_luxury_coffret_1795880260619.jpg', '/src/assets/images/hero_avenzo_editorial_1795877455509.jpg']),
        'Limited Edition',
        'Active',
        1,
        240000,
        1,
      ],
      [
        'AVZ-BTY-008',
        '24K Gold & Saffron Cellular Elixir 50ml',
        'AVENZO BOTANICALS',
        'beauty',
        'Gold Infusions',
        'Concentrated nocturnal facial oil suspended with 24k colloidal gold leaf, cold-pressed rosehip, and saffron stamen extract for luminous barrier repair.',
        26500,
        21500,
        34,
        JSON.stringify(['30ml', '50ml']),
        JSON.stringify(['Golden Amber']),
        0.28,
        JSON.stringify({ Actives: 'Saffron Extract, Squalane, 24K Gold', DermatologistTested: 'Yes · Paraben Free' }),
        'Temperature-controlled courier packaging',
        '14-day unopened hygiene seal return',
        '/src/assets/images/product_gold_elixir_1795879474892.jpg',
        JSON.stringify(['/src/assets/images/product_gold_elixir_1795879474892.jpg']),
        'Deal',
        'Active',
        4,
        11200,
        5,
      ],
      [
        'AVZ-ELC-009',
        'Obsidian Acoustic Reference Headphones',
        'AVENZO ACOUSTICS',
        'electronics',
        'Acoustic Audio',
        'Planar magnetic wireless studio headphones machined from anodized obsidian aluminum and lambskin ear cushions with 45-hour lossless playback.',
        115000,
        94000,
        6,
        JSON.stringify(['Standard']),
        JSON.stringify(['Anodized Black / Brass']),
        0.48,
        JSON.stringify({ Drivers: '50mm Planar Magnetic', Battery: '45 Hours ANC On', Codec: 'LDAC / aptX Lossless' }),
        '2-Year international warranty · Insured courier',
        '14-day sealed electronics return',
        '/src/assets/images/product_obsidian_audio_1795879473962.jpg',
        JSON.stringify(['/src/assets/images/product_obsidian_audio_1795879473962.jpg']),
        'Exclusive',
        'Active',
        1,
        62000,
        2,
      ],
      [
        'AVZ-HOM-010',
        'Travertine & Smoked Amber Sanctuary Vessel',
        'AVENZO LIVING',
        'home-living',
        'Scented Candles',
        'Hand-carved Roman travertine plinth paired with a refillable 650g smoked amber soy-beeswax candle scented with cedarwood and myrrh.',
        29000,
        23500,
        19,
        JSON.stringify(['650g Vessel']),
        JSON.stringify(['Natural Travertine / Amber']),
        1.85,
        JSON.stringify({ BurnTime: '95 Hours', Wax: 'Pure Beeswax & Botanical Soy', Base: 'Natural Honed Travertine' }),
        'Double-boxed shock-insulated shipping',
        '14-day unused return',
        '/src/assets/images/product_travertine_candle_1795879474811.jpg',
        JSON.stringify(['/src/assets/images/product_travertine_candle_1795879474811.jpg']),
        'New Arrival',
        'Active',
        3,
        12500,
        4,
      ],
      [
        'AVZ-KID-011',
        'Junior Heritage Merino Blazer',
        'AVENZO JUNIOR',
        'kids',
        'Occasionwear',
        'Soft breathable Australian merino wool ceremonial jacket with brushed gold crest buttons for formal family occasions.',
        34000,
        27500,
        15,
        JSON.stringify(['4Y', '6Y', '8Y', '10Y', '12Y']),
        JSON.stringify(['Midnight Black']),
        0.55,
        JSON.stringify({ Material: '100% Extra-Fine Merino Wool', Lining: 'Organic Cotton Twill' }),
        'Standard 2-day domestic courier',
        '14-day size exchange',
        '/src/assets/images/product_kids_blazer_1795880261208.jpg',
        JSON.stringify(['/src/assets/images/product_kids_blazer_1795880261208.jpg']),
        'None',
        'Active',
        3,
        15800,
        3,
      ],
      [
        'AVZ-SPT-012',
        'Grand Tourer Full-Grain Weekender',
        'AVENZO SPORT',
        'sports',
        'Travel Gear',
        'Carry-on compliant leather and ballistic nylon duffle engineered for private aviation, polo weekends, and athletic club transit.',
        138000,
        112000,
        3,
        JSON.stringify(['45L Carry-On']),
        JSON.stringify(['Jet Black / Gold Trim']),
        1.65,
        JSON.stringify({ Capacity: '45 Liters', Compartment: 'Ventilated Shoe & Garment Sleeve', Hardware: 'Solid Brass Zippers' }),
        'Express insured delivery · Low stock alert active',
        '14-day unused return',
        '/src/assets/images/product_sport_weekender_1795880260492.jpg',
        JSON.stringify(['/src/assets/images/product_sport_weekender_1795880260492.jpg']),
        'Deal',
        'Active',
        2,
        71000,
        1,
      ],
    ];

    for (const p of products) {
      insertProd.run(...p);
    }
  } else if (!catalogInitializedRow && prodCount > 0) {
    db.prepare('INSERT OR REPLACE INTO site_settings (key, value_json) VALUES (?, ?)').run('catalog_initialized', 'true');
  }

  const currentProdCount = (db.prepare('SELECT COUNT(*) as c FROM products').get() as { c: number }).c;
  const revCount = (db.prepare('SELECT COUNT(*) as c FROM reviews').get() as { c: number }).c;
  if (revCount === 0 && currentProdCount > 0 && !catalogInitializedRow) {
    const firstFour = db.prepare('SELECT id FROM products ORDER BY id ASC LIMIT 4').all() as Array<{ id: number }>;
    if (firstFour.length >= 1) {
      const p1 = firstFour[0].id;
      const p2 = firstFour[1]?.id ?? p1;
      const p3 = firstFour[2]?.id ?? p1;
      const p4 = firstFour[3]?.id ?? p1;
      const insertRev = db.prepare(
        'INSERT INTO reviews (product_id, author_name, rating, comment, verified_purchase) VALUES (?, ?, ?, ?, ?)'
      );
      insertRev.run(p1, 'Zainab Tariq · Lahore', 5, 'The brushed 18k gold bezel catches studio light without feeling loud. Delivered by TCS Priority in under 24 hours.', 1);
      insertRev.run(p1, 'Omar Al-Mansoor · Dubai', 5, 'Remarkable finishing for the collection tier. Arrived in full lacquered presentation box via DHL.', 1);
      insertRev.run(p2, 'Ayesha Khan · Islamabad', 5, 'Tuscan calfskin feels structured yet supple, and the brass clasp has real weight.', 1);
      insertRev.run(p3, 'Hamza Siddiqui · Karachi', 5, 'Lasts well over 12 hours in humid weather. The saffron and Cambodian oud dry-down is extraordinary.', 1);
      insertRev.run(p4, 'Sophia Bennett · London', 5, 'Double-faced cashmere drapes effortlessly. Worth every rupee for winter travel.', 1);
    }
  }

  const couponCount = (db.prepare('SELECT COUNT(*) as c FROM coupons').get() as { c: number }).c;
  if (couponCount === 0) {
    db.prepare('INSERT INTO coupons (code, discount_type, value, min_order_pkr) VALUES (?, ?, ?, ?)').run(
      'AVENZO10',
      'percent',
      10,
      20000
    );
    db.prepare('INSERT INTO coupons (code, discount_type, value, min_order_pkr) VALUES (?, ?, ?, ?)').run(
      'LUXE5000',
      'fixed_pkr',
      5000,
      50000
    );
  }

  const orderCount = (db.prepare('SELECT COUNT(*) as c FROM orders').get() as { c: number }).c;
  if (orderCount === 0) {
    const insertOrder = db.prepare(`
      INSERT INTO orders (
        order_code, customer_name, email, phone, country, city, address, postal_code,
        currency, exchange_rate, subtotal_pkr, discount_pkr, delivery_fee_pkr, total_pkr,
        coupon_code, payment_method, payment_status, order_status, courier_name,
        tracking_number, estimated_delivery, risk_flag, items_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const items1 = [
      {
        product_id: 1,
        sku: 'AVZ-WCH-001',
        name: 'Aurélien Chronograph 41mm Brushed Gold',
        brand: 'AVENZO HOROLOGY',
        quantity: 1,
        unit_price_pkr: 295000,
        selectedSize: '41mm',
        selectedColor: 'Obsidian / 18k Gold',
        giftWrap: true,
        image_url: '/src/assets/images/product_chronograph_watch_1795877456897.jpg',
      },
    ];
    const r1 = insertOrder.run(
      'AVZ-2026-1042',
      'Bilal Raza',
      'bilal.raza@example.pk',
      '+92 321 555 0198',
      'PK',
      'Lahore',
      '42-B Gulberg III, Main Boulevard',
      '54660',
      'PKR',
      1,
      295000,
      0,
      0,
      295000,
      null,
      'Bank Transfer',
      'Paid',
      'Dispatched',
      'TCS Priority',
      'TCS-779402118',
      '2026-11-30',
      'Normal',
      JSON.stringify(items1)
    );
    const insertEvent = db.prepare('INSERT INTO order_events (order_id, status, note, actor) VALUES (?, ?, ?, ?)');
    insertEvent.run(r1.lastInsertRowid, 'New', 'Order placed via AVENZO LUXE Web Storefront', 'System');
    insertEvent.run(r1.lastInsertRowid, 'Confirmed', 'Bank transfer verified and receipt issued', 'Finance Verification');
    insertEvent.run(r1.lastInsertRowid, 'Packed', 'Insured lacquered watch trunk sealed with hologram', 'Lahore Fulfillment');
    insertEvent.run(r1.lastInsertRowid, 'Dispatched', 'Handed over to TCS Priority Express (AWB: TCS-779402118)', 'TCS Courier Desk');

    const items2 = [
      {
        product_id: 3,
        sku: 'AVZ-PRF-003',
        name: 'Oud Majestic Extrait de Parfum 100ml',
        brand: 'AVENZO PARFUMS',
        quantity: 2,
        unit_price_pkr: 39500,
        selectedSize: '100ml',
        selectedColor: 'Amber Crystal',
        giftWrap: false,
        image_url: '/src/assets/images/product_royal_oud_parfum_1795877456772.jpg',
      },
    ];
    const r2 = insertOrder.run(
      'AVZ-2026-1043',
      'Nadia Al-Harbi',
      'nadia.harbi@example.ae',
      '+971 50 555 0142',
      'AE',
      'Dubai',
      'Villa 18, Jumeirah Islands',
      '00000',
      'AED',
      0.0132,
      79000,
      7900,
      6500,
      77600,
      'AVENZO10',
      'Visa / Mastercard',
      'Paid',
      'Delivered',
      'DHL Express Worldwide',
      'DHL-9921048821',
      '2026-11-26',
      'Normal',
      JSON.stringify(items2)
    );
    insertEvent.run(r2.lastInsertRowid, 'New', 'International order submitted from UAE storefront', 'System');
    insertEvent.run(r2.lastInsertRowid, 'Confirmed', 'Card authorization confirmed', 'Payment Gateway');
    insertEvent.run(r2.lastInsertRowid, 'Dispatched', 'Cleared customs & dispatched via DHL Express', 'Export Desk');
    insertEvent.run(r2.lastInsertRowid, 'Delivered', 'Signed by recipient in Dubai', 'DHL Courier');
  }
}

export function getSiteSettings(): SiteSettings {
  const row = db.prepare('SELECT value_json FROM site_settings WHERE key = ?').get('main') as
    | { value_json: string }
    | undefined;
  if (!row) return DEFAULT_SITE_SETTINGS;
  try {
    const parsed = JSON.parse(row.value_json) as Partial<SiteSettings>;
    return {
      ...DEFAULT_SITE_SETTINGS,
      ...parsed,
      homepage_sections: {
        ...DEFAULT_SITE_SETTINGS.homepage_sections!,
        ...(parsed.homepage_sections || {}),
      },
    };
  } catch {
    return DEFAULT_SITE_SETTINGS;
  }
}

export function saveSiteSettings(settings: SiteSettings): void {
  db.prepare('INSERT OR REPLACE INTO site_settings (key, value_json) VALUES (?, ?)').run(
    'main',
    JSON.stringify(settings)
  );
}

export function logAudit(actorEmail: string, actorRole: string, action: string, target: string, details: string): void {
  db.prepare(
    'INSERT INTO audit_logs (actor_email, actor_role, action, target, details) VALUES (?, ?, ?, ?, ?)'
  ).run(actorEmail, actorRole, action, target, details);
}

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  Eye,
  Globe,
  Heart,
  Menu,
  MessageCircle,
  Mic,
  MicOff,
  Scale,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  Truck,
  User,
  X,
} from 'lucide-react';
import { AdminDashboard } from './components/AdminDashboard';
import { AiConciergeDrawer } from './components/AiConciergeDrawer';
import { AuthModal } from './components/AuthModal';
import { BrandMark } from './components/BrandMark';
import { CartCheckoutDrawer } from './components/CartCheckoutDrawer';
import { ProductDetailModal } from './components/ProductDetailModal';
import { BrandKitModal, OfflineIndicator, PWAInstallButton } from './components/PWAInstallControls';
import { TrackAndPoliciesModal, type InfoPageKey } from './components/TrackAndPoliciesModal';
import type {
  CartItem,
  Category,
  CountryCode,
  CurrencyCode,
  LanguageCode,
  Product,
  SiteSettings,
  UserProfile,
} from './shared/types';
import { LANGUAGES, UI_COPY, formatMoney, translateCategoryName } from './utils/currency';
import { HOMEPAGE_THEMES, getDailyThemeIndex, resolveHomepageTheme } from './utils/homepageThemes';

const WHATSAPP_NUMBER = '923048344478'; // 0304 8344478
const EXTRA_PRODUCTS_STORAGE_KEY = 'avenzo_extra_products_v1';
const ADMIN_UNLOCK_STORAGE_KEY = 'avenzo_admin_unlocked_v1';

const RAW_API_BASE_URL =
  (typeof import.meta !== 'undefined' &&
    (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL) ||
  (typeof window !== 'undefined'
    ? (window as unknown as { __API_BASE_URL__?: string }).__API_BASE_URL__
    : '') ||
  '';

const API_BASE_URL = RAW_API_BASE_URL.replace(/\/+$/, '');

function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalizedPath}` : normalizedPath;
}

interface SafeJsonResponse<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  data: T | null;
  error?: string;
}

async function safeApiFetch<T = Record<string, unknown>>(
  path: string,
  init: RequestInit = {}
): Promise<SafeJsonResponse<T>> {
  const url = resolveApiUrl(path);
  try {
    const response = await fetch(url, init);
    const rawText = await response.text();
    let parsed: (T & { message?: string; error?: string }) | null = null;

    if (rawText && rawText.trim().length > 0) {
      try {
        parsed = JSON.parse(rawText) as T & { message?: string; error?: string };
      } catch {
        parsed = null;
      }
    }

    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        data: parsed,
        error:
          parsed?.message ||
          parsed?.error ||
          `API returned status ${response.status} for ${path}.`,
      };
    }

    return {
      ok: true,
      status: response.status,
      data: parsed,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}

interface ReviewBannerItem {
  id: number;
  author_name: string;
  rating: number;
  comment: string;
  product_name: string;
}

const FALLBACK_SETTINGS: SiteSettings = {
  announcement_text:
    'Insured courier delivery across Pakistan with Cash on Delivery · WhatsApp 0304 8344478',
  announcement_visible: true,
  hero_kicker: 'Autumn / Winter Maison Collection',
  hero_headline: 'Beyond Luxury. Beyond Style.',
  hero_subheadline:
    'Precision Swiss horology, full-grain Italian leather, and rare oud formulations curated exclusively for collectors across Pakistan.',
  hero_cta_label: 'Explore the Collection',
  hero_image_url: '/src/assets/images/hero_avenzo_editorial_1795877455509.jpg',
  homepage_theme_mode: 'auto_daily',
  homepage_theme_index: 0,
  pk_standard_delivery_pkr: 125,
  pk_free_shipping_threshold_pkr: 0,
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
  active_countries: ['PK'],
  currency_rates_from_pkr: { PKR: 1, USD: 1, GBP: 1, AED: 1, EUR: 1, SAR: 1 },
  payment_gateways: [],
  courier_partners: [],
};

const FALLBACK_CATEGORIES = [
  { id: 1, slug: 'watches', name: 'Watches', description: '', is_visible: 1, sort_order: 1, subcategories: ['Chronographs', 'Dress Timepieces'] },
  { id: 2, slug: 'bags', name: 'Bags', description: '', is_visible: 1, sort_order: 2, subcategories: ['Atelier Totes', 'Weekenders'] },
  { id: 3, slug: 'perfumes', name: 'Perfumes', description: '', is_visible: 1, sort_order: 3, subcategories: ['Royal Oud', 'Extrait de Parfum'] },
  { id: 4, slug: 'women', name: 'Women', description: '', is_visible: 1, sort_order: 4, subcategories: ['Silk Couture', 'Evening Edit'] },
  { id: 5, slug: 'men', name: 'Men', description: '', is_visible: 1, sort_order: 5, subcategories: ['Tailored Overcoats', 'Formal Essentials'] },
  { id: 6, slug: 'shoes', name: 'Shoes', description: '', is_visible: 1, sort_order: 6, subcategories: ['Obsidian Footwear', 'Loafers'] },
  { id: 7, slug: 'beauty', name: 'Beauty', description: '', is_visible: 1, sort_order: 7, subcategories: ['Gold Elixirs', 'Skincare Rituals'] },
  { id: 8, slug: 'electronics', name: 'Electronics', description: '', is_visible: 1, sort_order: 8, subcategories: ['Obsidian Audio', 'Atelier Tech'] },
  { id: 9, slug: 'home-living', name: 'Home & Living', description: '', is_visible: 1, sort_order: 9, subcategories: ['Travertine Candles', 'Decor'] },
  { id: 10, slug: 'gifts', name: 'Gifts', description: '', is_visible: 1, sort_order: 10, subcategories: ['Luxury Coffrets', 'Presentation Sets'] },
] as unknown as Category[];

const CUSTOM_CATALOG_PRODUCTS: Array<Partial<Product> & { name: string; selling_price_pkr: number }> = [];

const FALLBACK_PRODUCTS = [
  {
    id: 13,
    sku: 'AVZ0001',
    name: 'Ali Mola (AS) LED Acrylic Lamp – Islamic Lamp Light with Mosque Design',
    brand: 'AVZ',
    category_slug: 'home-living',
    subcategory: 'Decor Lights',
    selling_price_pkr: 1068,
    original_price_pkr: 1068,
    image_url: 'https://static.markaz.app/pakistan/products/1261-408-736564-product-1262.webp',
    description: 'Premium Acrylic Plate (6x6 in) with Wooden LED Base (8x6 in, 42 in wire), Red LED light. Includes 1 x Table Lamp.',
    sizes: ['Standard'],
    colors: ['Red'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 12,
    badge: 'New Arrival',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-day easy returns',
    created_at: '2026-12-02T07:40:57.000Z',
  },
  {
    id: 16,
    sku: 'AVZ0002',
    name: '5 pcs islamic aesthetic Design Wall Art & Paintings islamic',
    brand: 'AVZ',
    category_slug: 'home-living',
    subcategory: 'Wall Decor',
    selling_price_pkr: 4380,
    original_price_pkr: 4880,
    image_url: 'https://static.markaz.app/pakistan/products/3733-275-MZ3733200045ASWS-786497001-product-1.webp',
    description: '5-piece Islamic aesthetic wall art and painting set crafted for modern home and lounge decor in Pakistan.',
    sizes: ['Standard'],
    colors: ['Signature'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 14,
    badge: 'Deal',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-day unused return & exchange policy',
    created_at: '2026-12-03T07:32:50.000Z',
  },
  {
    id: 18,
    sku: 'AVZ0003',
    name: 'KARANDI MOST HIT ARTICLES 3 Pcs Unstitched Digital Print Suit',
    brand: 'AVZ',
    category_slug: 'women',
    subcategory: '3 Piece Suits',
    selling_price_pkr: 3920,
    original_price_pkr: 4420,
    image_url: 'https://static.markaz.app/pakistan/products/2041-2-690234-product-1.webp',
    description: 'Rich brown Karandi 3-piece unstitched digital print suit featuring a 3-meter printed shirt, 2.5-gaz printed trouser, and 2.5-gaz digital print dupatta—ideal for stylish everyday and festive wear.',
    sizes: ['Standard'],
    colors: ['Signature'],
    stock: 100,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 19,
    badge: 'Best Seller',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-day unused return & exchange policy',
    created_at: '2026-12-03T07:44:34.000Z',
  },
  {
    id: 19,
    sku: 'AVZ0004',
    name: 'Green Embroidered 3-Piece Cotton Lawn Suit for Women',
    brand: 'AVZ',
    category_slug: 'women',
    subcategory: '3 Piece Suits',
    selling_price_pkr: 3870,
    original_price_pkr: 4370,
    image_url: 'https://static.markaz.app/pakistan/products/2381-10-723749-product-1.webp',
    description: 'Elegant green 3-piece embroidered cotton lawn suit featuring an embroidered shirt and gown (38-inch length, 21-inch chest), matching embroidered trouser (38-inch length), and a plain chiffon dupatta (2.25 gaz)—ideal for daily, festive, and formal wear.',
    sizes: ['Standard'],
    colors: ['Signature'],
    stock: 2,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 11,
    badge: 'New Arrival',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '14-day unused return & exchange policy',
    created_at: '2026-12-03T08:20:01.000Z',
  },
  {
    id: 21,
    sku: 'AVENZOLUXE0005',
    name: 'Brown Embroidered 3-Piece Lawn Suit for Women',
    brand: 'AVZ',
    category_slug: 'women',
    subcategory: '3 Piece Suits',
    selling_price_pkr: 4669,
    original_price_pkr: 5169,
    image_url: 'https://static.markaz.app/pakistan/products/817-2-706433-product-1.webp',
    description: 'Rich brown 3-piece unstitched lawn suit featuring an embroidered lawn shirt (2.5 gazz cutting with embroidered front, neckline, sleeves, and daman; plain back), plain lawn trouser (2.5 gazz), and printed diamond dupatta (2.5 gazz)—ideal for summer, Eid, and festive wear.',
    sizes: ['Standard'],
    colors: ['Signature'],
    stock: 10,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 16,
    badge: 'Trending',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-day unused return & exchange policy',
    created_at: '2026-12-03T08:32:51.000Z',
  },
  {
    id: 22,
    sku: 'AVENZOLUXE0006',
    name: 'Women Flocking V-Neck Long Sweater Autumn Loose Plus Size',
    brand: 'AVENZO LUXE',
    category_slug: 'women',
    subcategory: "Women's Sweater",
    selling_price_pkr: 3112,
    original_price_pkr: 3112,
    image_url: 'https://www.markaz.app/api/export/image/1257-229-638540-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F1257-229-638540-product-1.webp',
    description: 'Long V-neck sweater designed for plus-size comfort during autumn and winter in Pakistan.',
    sizes: ['Loose'],
    colors: ['Gray'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 9,
    badge: 'New Arrival',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 23,
    sku: 'AVENZOLUXE0007',
    name: 'Women Slim Fit Leather Jacket Black Autumn',
    brand: 'AVENZO LUXE',
    category_slug: 'women',
    subcategory: "Women's Coat",
    selling_price_pkr: 5212,
    original_price_pkr: 5212,
    image_url: 'https://www.markaz.app/api/export/image/1257-220-638531-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F1257-220-638531-product-1.webp',
    description: 'Sleek black PU leather slim-fit autumn jacket with lapel collar.',
    sizes: ['Slim Fit'],
    colors: ['Black'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 15,
    badge: 'Best Seller',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 24,
    sku: 'AVENZOLUXE0008',
    name: "Men's Thick Velvet Zipper Cardigan Autumn Warm V-Neck Coat",
    brand: 'AVENZO LUXE',
    category_slug: 'men',
    subcategory: "Men's Sweater",
    selling_price_pkr: 3526,
    original_price_pkr: 3526,
    image_url: 'https://www.markaz.app/api/export/image/1257-225-659370-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F1257-225-659370-product-1.webp',
    description: 'Thick velvet V-neck zipper cardigan coat for cool weather.',
    sizes: ['Loose'],
    colors: ['Lower navy blue', 'Wine Red', 'Under Blue'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 13,
    badge: 'Trending',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 25,
    sku: 'AVENZOLUXE0009',
    name: "Women's Black Wool Coat Loose Plus Size Winter",
    brand: 'AVENZO LUXE',
    category_slug: 'women',
    subcategory: "Women's Coat",
    selling_price_pkr: 2736,
    original_price_pkr: 2736,
    image_url: 'https://www.markaz.app/api/export/image/1257-220-650605-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F1257-220-650605-product-1.webp',
    description: 'Loose-fit winter wool coat with front pockets and relaxed silhouette.',
    sizes: ['Plus Size'],
    colors: ['Black', 'Blue', 'Camel', 'Red'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 10,
    badge: 'New Arrival',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 26,
    sku: 'AVENZOLUXE0010',
    name: 'Black Essentials Hoodie Pant Set for Men Women Autumn Winter',
    brand: 'AVENZO LUXE',
    category_slug: 'women',
    subcategory: "Men's Sweater",
    selling_price_pkr: 3831,
    original_price_pkr: 3831,
    image_url: 'https://www.markaz.app/api/export/image/1257-225-637583-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F1257-225-637583-product-1.webp',
    description: 'Heavyweight 230g unisex hoodie and joggers set for autumn and winter.',
    sizes: ['Standard'],
    colors: ['Black', 'Gray'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 18,
    badge: 'Best Seller',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 27,
    sku: 'AVENZOLUXE0011',
    name: 'White Knitted Cardigan Coat for Women Winter Korean Style',
    brand: 'AVENZO LUXE',
    category_slug: 'women',
    subcategory: 'Sweaters & Sweatshirts',
    selling_price_pkr: 5486,
    original_price_pkr: 5486,
    image_url: 'https://www.markaz.app/api/export/image/1257-224-653468-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F1257-224-653468-product-1.webp',
    description: 'Soft white knitted winter cardigan coat with oblique buckle detail.',
    sizes: ['Standard'],
    colors: ['White'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 8,
    badge: 'New Arrival',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 28,
    sku: 'AVENZOLUXE0012',
    name: "Men's Thick Velvet Zipper Cardigan Autumn Winter Warm Coat",
    brand: 'AVENZO LUXE',
    category_slug: 'men',
    subcategory: "Men's Coat",
    selling_price_pkr: 3526,
    original_price_pkr: 3526,
    image_url: 'https://www.markaz.app/api/export/image/pakistan_662175.png?src=https%3A%2F%2Fstatic.markaz.app%2FGenerativeMedia%2FPakistan%2Fimages%2Fpakistan_662175.png',
    description: 'Warm velvet zipper cardigan with soft interior lining for winter.',
    sizes: ['Standard'],
    colors: ['Signature'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 11,
    badge: 'Trending',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 29,
    sku: 'AVENZOLUXE0013',
    name: 'Unisex Long Lasting Floral Perfume 100ml + Body Spray 200ml',
    brand: 'AVENZO LUXE',
    category_slug: 'perfumes',
    subcategory: 'Floral Amber',
    selling_price_pkr: 4630,
    original_price_pkr: 4630,
    image_url: 'https://www.markaz.app/api/export/image/1586-281-588013-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F1586-281-588013-product-1.webp',
    description: 'Unisex floral-woody 100ml perfume and 200ml body spray bundle.',
    sizes: ['100ml + 200ml'],
    colors: ['Signature'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 14,
    badge: 'Best Seller',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 30,
    sku: 'AVENZOLUXE0014',
    name: 'LEGEND 120ml Body Mist for Men | Long Lasting Fresh Masculine Fragrance',
    brand: 'AVENZO LUXE',
    category_slug: 'perfumes',
    subcategory: 'Extrait de Parfum',
    selling_price_pkr: 1949,
    original_price_pkr: 1949,
    image_url: 'https://www.markaz.app/api/export/image/3040-206-MZ3040200008HZNDAD-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F3040-206-MZ3040200008HZNDAD-product-1.webp',
    description: '120ml long-lasting woody-amber body mist for men.',
    sizes: ['120ml'],
    colors: ['Signature'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 10,
    badge: 'New Arrival',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 31,
    sku: 'AVENZOLUXE0015',
    name: 'Krone Noir dune Gas Free body Spray long Lasting',
    brand: 'AVENZO LUXE',
    category_slug: 'perfumes',
    subcategory: 'Royal Oud',
    selling_price_pkr: 1920,
    original_price_pkr: 1920,
    image_url: 'https://www.markaz.app/api/export/image/2555-281-MZ2555200005FKMT-785566001-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F2555-281-MZ2555200005FKMT-785566001-product-1.webp',
    description: '120ml gas-free woody body spray with cedarwood base.',
    sizes: ['120ml'],
    colors: ['Signature'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 7,
    badge: 'New Arrival',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 32,
    sku: 'AVENZOLUXE0016',
    name: 'Unisex Long Lasting Silver Spray 200ml',
    brand: 'AVENZO LUXE',
    category_slug: 'perfumes',
    subcategory: 'Floral Amber',
    selling_price_pkr: 4489,
    original_price_pkr: 4489,
    image_url: 'https://www.markaz.app/api/export/image/1586-281-588014-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F1586-281-588014-product-1.webp',
    description: 'Long-lasting unisex fragrance set with silver spray bottle.',
    sizes: ['200ml'],
    colors: ['Silver'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 8,
    badge: 'Trending',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 33,
    sku: 'AVENZOLUXE0017',
    name: 'Perfume (Spicy Vanilla 50ml)',
    brand: 'AVENZO LUXE',
    category_slug: 'perfumes',
    subcategory: 'Extrait de Parfum',
    selling_price_pkr: 3589,
    original_price_pkr: 3589,
    image_url: 'https://www.markaz.app/api/export/image/628-206-MZ62800000222PE-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F628-206-MZ62800000222PE-product-1.webp',
    description: '50ml spicy men’s perfume with citrus top and vanilla base.',
    sizes: ['50ml'],
    colors: ['Signature'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 11,
    badge: 'New Arrival',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 34,
    sku: 'AVENZOLUXE0018',
    name: 'Perfume (Citrus Unisex)',
    brand: 'AVENZO LUXE',
    category_slug: 'perfumes',
    subcategory: 'Floral Amber',
    selling_price_pkr: 1869,
    original_price_pkr: 1869,
    image_url: 'https://www.markaz.app/api/export/image/3551-281-MZ3551200006MKEOMT-780136001-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F3551-281-MZ3551200006MKEOMT-780136001-product-1.webp',
    description: 'Fresh citrus unisex perfume for daily wear.',
    sizes: ['Standard'],
    colors: ['Signature'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 9,
    badge: 'New Arrival',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 35,
    sku: 'AVENZOLUXE0019',
    name: 'Perfume (Woody Pack of 2 x 50ml)',
    brand: 'AVENZO LUXE',
    category_slug: 'perfumes',
    subcategory: 'Royal Oud',
    selling_price_pkr: 4390,
    original_price_pkr: 4390,
    image_url: 'https://www.markaz.app/api/export/image/3208-206-MZ3208200005SRLYFE-762921001-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F3208-206-MZ3208200005SRLYFE-762921001-product-1.webp',
    description: 'Woody men’s perfume pack of 2 (50ml each) with sandalwood and musk.',
    sizes: ['2 x 50ml'],
    colors: ['Signature'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 13,
    badge: 'Best Seller',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 36,
    sku: 'AVENZOLUXE0020',
    name: 'Mens Perfume Armani 9 Pm black',
    brand: 'AVENZO LUXE',
    category_slug: 'perfumes',
    subcategory: 'Royal Oud',
    selling_price_pkr: 1869,
    original_price_pkr: 1869,
    image_url: 'https://www.markaz.app/api/export/image/1177-206-MZ1177200111CYCS-774362001-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F1177-206-MZ1177200111CYCS-774362001-product-1.webp',
    description: '100ml oriental fragrance for men.',
    sizes: ['100ml'],
    colors: ['Black'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 15,
    badge: 'Trending',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 37,
    sku: 'AVENZOLUXE0021',
    name: '12 Hrs Sweat Resistance Perfume Charli Red',
    brand: 'AVENZO LUXE',
    category_slug: 'perfumes',
    subcategory: 'Extrait de Parfum',
    selling_price_pkr: 1720,
    original_price_pkr: 1720,
    image_url: 'https://www.markaz.app/api/export/image/3551-281-MZ3551200013MKEOMT-784287001-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F3551-281-MZ3551200013MKEOMT-784287001-product-1.webp',
    description: 'Unisex lemon-oil fragrance with 12-hour sweat resistance.',
    sizes: ['Standard'],
    colors: ['Red'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 8,
    badge: 'New Arrival',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 38,
    sku: 'AVENZOLUXE0022',
    name: 'Mood Enhancing Perfume Charlie Red',
    brand: 'AVENZO LUXE',
    category_slug: 'perfumes',
    subcategory: 'Floral Amber',
    selling_price_pkr: 1959,
    original_price_pkr: 1959,
    image_url: 'https://www.markaz.app/api/export/image/1776-281-MZ1776200185BYBZHE-763453001-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F1776-281-MZ1776200185BYBZHE-763453001-product-1.webp',
    description: 'Floral unisex perfume crafted for daily freshness.',
    sizes: ['Standard'],
    colors: ['Red'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 6,
    badge: 'New Arrival',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 39,
    sku: 'AVENZOLUXE0023',
    name: 'Elegant Rhinestone Slides Women Silver',
    brand: 'AVENZO LUXE',
    category_slug: 'shoes',
    subcategory: 'Evening Heels',
    selling_price_pkr: 2069,
    original_price_pkr: 2069,
    image_url: 'https://www.markaz.app/api/export/image/992-139-712984-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F992-139-712984-product-1.webp',
    description: 'Silver synthetic leather rhinestone slides for women.',
    sizes: ['37', '38', '39', '40'],
    colors: ['Silver'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 12,
    badge: 'New Arrival',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 40,
    sku: 'AVENZOLUXE0024',
    name: "Women's Synthetic Leather Fancy Flats",
    brand: 'AVENZO LUXE',
    category_slug: 'shoes',
    subcategory: 'Loafers',
    selling_price_pkr: 2069,
    original_price_pkr: 2069,
    image_url: 'https://www.markaz.app/api/export/image/992-139-758102-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F992-139-758102-product-1.webp',
    description: 'Maroon synthetic leather fancy flats for women.',
    sizes: ['37', '38', '39', '40'],
    colors: ['Maroon'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 9,
    badge: 'New Arrival',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 41,
    sku: 'AVENZOLUXE0025',
    name: "Women's Maroon Satin Rhinestone Formal Flats",
    brand: 'AVENZO LUXE',
    category_slug: 'shoes',
    subcategory: 'Evening Heels',
    selling_price_pkr: 1969,
    original_price_pkr: 1969,
    image_url: 'https://www.markaz.app/api/export/image/992-139-628816-product-1.png?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F992-139-628816-product-1.png',
    description: 'Maroon satin formal flats with rhinestone straps.',
    sizes: ['37', '38', '39', '40'],
    colors: ['Maroon'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 8,
    badge: 'New Arrival',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 42,
    sku: 'AVENZOLUXE0026',
    name: 'Silver Bow Heels for Women with Sparkling Rhinestones',
    brand: 'AVENZO LUXE',
    category_slug: 'shoes',
    subcategory: 'Evening Heels',
    selling_price_pkr: 1969,
    original_price_pkr: 1969,
    image_url: 'https://www.markaz.app/api/export/image/992-150-663703-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F992-150-663703-product-1.webp',
    description: 'Silver synthetic leather heels with rhinestone bow detail.',
    sizes: ['37', '38', '39', '40'],
    colors: ['Silver'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 11,
    badge: 'Trending',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 43,
    sku: 'AVENZOLUXE0027',
    name: "Women's Synthetic Leather Fancy Flats (Rhinestone)",
    brand: 'AVENZO LUXE',
    category_slug: 'shoes',
    subcategory: 'Loafers',
    selling_price_pkr: 2099,
    original_price_pkr: 2099,
    image_url: 'https://www.markaz.app/api/export/image/992-139-739351-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F992-139-739351-product-1.webp',
    description: 'Trendy rhinestone flats for casual, semi-formal, and festive wear.',
    sizes: ['37', '38', '39', '40'],
    colors: ['Signature'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 7,
    badge: 'New Arrival',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 44,
    sku: 'AVENZOLUXE0028',
    name: 'Olive Green Rhinestone Tangle Flats Women Size 6-11',
    brand: 'AVENZO LUXE',
    category_slug: 'shoes',
    subcategory: 'Loafers',
    selling_price_pkr: 2051,
    original_price_pkr: 2051,
    image_url: 'https://www.markaz.app/api/export/image/317-139-729492-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F317-139-729492-product-1.webp',
    description: 'Olive green rhinestone flats for women.',
    sizes: ['37', '38', '39', '40'],
    colors: ['Olive Green'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 6,
    badge: 'New Arrival',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 45,
    sku: 'AVENZOLUXE0029',
    name: "Women's Velvet Formal Kolhapuri Chappal",
    brand: 'AVENZO LUXE',
    category_slug: 'shoes',
    subcategory: 'Obsidian Footwear',
    selling_price_pkr: 1869,
    original_price_pkr: 1869,
    image_url: 'https://www.markaz.app/api/export/image/2663-139-754472-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F2663-139-754472-product-1.webp',
    description: 'Maroon velvet Kolhapuri chappal for formal and casual wear.',
    sizes: ['37', '38', '39', '40'],
    colors: ['Maroon'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 10,
    badge: 'New Arrival',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 46,
    sku: 'AVENZOLUXE0030',
    name: 'Women Butterfly Rhinestone Flat Sandals Black',
    brand: 'AVENZO LUXE',
    category_slug: 'shoes',
    subcategory: 'Loafers',
    selling_price_pkr: 2020,
    original_price_pkr: 2020,
    image_url: 'https://www.markaz.app/api/export/image/317-139-730128-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F317-139-730128-product-1.webp',
    description: 'Black butterfly rhinestone flat sandals for women.',
    sizes: ['37', '38', '39', '40'],
    colors: ['Black'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 8,
    badge: 'New Arrival',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 47,
    sku: 'AVENZOLUXE0031',
    name: "Women's Synthetic Leather Fancy Flats (White)",
    brand: 'AVENZO LUXE',
    category_slug: 'shoes',
    subcategory: 'Loafers',
    selling_price_pkr: 2069,
    original_price_pkr: 2069,
    image_url: 'https://www.markaz.app/api/export/image/317-139-742319-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F317-139-742319-product-1.webp',
    description: 'White synthetic leather rhinestone flats for women.',
    sizes: ['37', '38', '39', '40'],
    colors: ['White'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 7,
    badge: 'New Arrival',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 48,
    sku: 'AVENZOLUXE0032',
    name: "Women's Summer Rhinestone Fancy Flats (White)",
    brand: 'AVENZO LUXE',
    category_slug: 'shoes',
    subcategory: 'Loafers',
    selling_price_pkr: 2069,
    original_price_pkr: 2069,
    image_url: 'https://www.markaz.app/api/export/image/317-139-754367-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F317-139-754367-product-1.webp',
    description: 'Lightweight white summer flats with rhinestone detailing.',
    sizes: ['37', '38', '39', '40'],
    colors: ['White'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 6,
    badge: 'New Arrival',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 49,
    sku: 'AVENZOLUXE0033',
    name: "Women's Classic Rhinestone Flats (White)",
    brand: 'AVENZO LUXE',
    category_slug: 'shoes',
    subcategory: 'Loafers',
    selling_price_pkr: 2069,
    original_price_pkr: 2069,
    image_url: 'https://www.markaz.app/api/export/image/992-139-749340-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F992-139-749340-product-1.webp',
    description: 'Comfortable white flats for casual and semi-formal wear.',
    sizes: ['37', '38', '39', '40'],
    colors: ['White'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 8,
    badge: 'New Arrival',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 50,
    sku: 'AVENZOLUXE0034',
    name: 'Black Velvet Bow Pumps for Women Wedding Office Wear',
    brand: 'AVENZO LUXE',
    category_slug: 'shoes',
    subcategory: 'Evening Heels',
    selling_price_pkr: 1969,
    original_price_pkr: 1969,
    image_url: 'https://www.markaz.app/api/export/image/317-141-635515-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F317-141-635515-product-1.webp',
    description: 'Black velvet pumps with bow accent for office and festive wear.',
    sizes: ['37', '38', '39', '40'],
    colors: ['Black'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 10,
    badge: 'New Arrival',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 51,
    sku: 'AVENZOLUXE0035',
    name: "Green Gold Stitched Women's Flat Pumps",
    brand: 'AVENZO LUXE',
    category_slug: 'shoes',
    subcategory: 'Loafers',
    selling_price_pkr: 2020,
    original_price_pkr: 2020,
    image_url: 'https://www.markaz.app/api/export/image/317-141-669474-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F317-141-669474-product-1.webp',
    description: 'Green synthetic leather flat pumps with gold stitching.',
    sizes: ['37', '38', '39', '40'],
    colors: ['Green'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 7,
    badge: 'New Arrival',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 52,
    sku: 'AVENZOLUXE0036',
    name: 'Maroon Synthetic Leather Fancy Pumps for Women',
    brand: 'AVENZO LUXE',
    category_slug: 'shoes',
    subcategory: 'Evening Heels',
    selling_price_pkr: 2069,
    original_price_pkr: 2069,
    image_url: 'https://www.markaz.app/api/export/image/317-141-674585-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F317-141-674585-product-1.webp',
    description: 'Maroon pointed-toe pumps with gold-tone buckle.',
    sizes: ['37', '38', '39', '40'],
    colors: ['Maroon'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 9,
    badge: 'New Arrival',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 53,
    sku: 'AVENZOLUXE0037',
    name: "Grey Synthetic Leather Women's Fancy Pumps",
    brand: 'AVENZO LUXE',
    category_slug: 'shoes',
    subcategory: 'Loafers',
    selling_price_pkr: 2020,
    original_price_pkr: 2020,
    image_url: 'https://www.markaz.app/api/export/image/317-141-669473-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F317-141-669473-product-1.webp',
    description: 'Quilted grey slip-on pumps for women.',
    sizes: ['37', '38', '39', '40'],
    colors: ['Grey'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 6,
    badge: 'New Arrival',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 55,
    sku: 'AVENZOLUXE0039',
    name: 'Women Brown LV Pattern Loafers Party Wear Comfortable',
    brand: 'AVENZO LUXE',
    category_slug: 'shoes',
    subcategory: 'Loafers',
    selling_price_pkr: 3929,
    original_price_pkr: 3929,
    image_url: 'https://www.markaz.app/api/export/image/784-141-625285-product-1.jpeg?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F784-141-625285-product-1.jpeg',
    description: 'Brown monogram pattern flats with gold-tone buckle for party and office wear.',
    sizes: ['37', '38', '39', '40'],
    colors: ['Brown'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 14,
    badge: 'Best Seller',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 56,
    sku: 'AVENZOLUXE0040',
    name: 'Men Black Eagle Print Track Suit Cotton',
    brand: 'AVENZO LUXE',
    category_slug: 'men',
    subcategory: 'Formal Essentials',
    selling_price_pkr: 2040,
    original_price_pkr: 2040,
    image_url: 'https://www.markaz.app/api/export/image/1176-167-457666-product-1.jpg?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F1176-167-457666-product-1.jpg',
    description: '2-piece cotton track suit with black eagle-print t-shirt and matching trousers.',
    sizes: ['M', 'L', 'XL'],
    colors: ['Black'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 11,
    badge: 'Trending',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 57,
    sku: 'AVENZOLUXE0041',
    name: "BTS Logo Black Men's 2Pc Set T-Shirt & Pants",
    brand: 'AVENZO LUXE',
    category_slug: 'men',
    subcategory: 'Formal Essentials',
    selling_price_pkr: 2040,
    original_price_pkr: 2040,
    image_url: 'https://www.markaz.app/api/export/image/237-167-728509-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F237-167-728509-product-1.webp',
    description: 'Micro interlock black 2-piece track suit set for men.',
    sizes: ['M', 'L', 'XL'],
    colors: ['Black'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 9,
    badge: 'New Arrival',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 58,
    sku: 'AVENZOLUXE0042',
    name: "Men's White Printed Dri Fit T-Shirt Round Neck Small to XL",
    brand: 'AVENZO LUXE',
    category_slug: 'men',
    subcategory: 'Formal Essentials',
    selling_price_pkr: 1789,
    original_price_pkr: 1789,
    image_url: 'https://www.markaz.app/api/export/image/1747-172-708503-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F1747-172-708503-product-1.webp',
    description: 'Breathable Dri-Fit printed t-shirt for warm weather.',
    sizes: ['S', 'M', 'L', 'XL'],
    colors: ['White'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 8,
    badge: 'New Arrival',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 59,
    sku: 'AVENZOLUXE0043',
    name: "Men's Black T-Shirt + Olive Green Cargo Pants Set",
    brand: 'AVENZO LUXE',
    category_slug: 'men',
    subcategory: 'Formal Essentials',
    selling_price_pkr: 2290,
    original_price_pkr: 2290,
    image_url: 'https://www.markaz.app/api/export/image/237-167-537934-product-1.jpg?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F237-167-537934-product-1.jpg',
    description: '2-piece set with black round-neck t-shirt and olive green cargo pants.',
    sizes: ['M', 'L', 'XL'],
    colors: ['Black', 'Olive Green'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 12,
    badge: 'Trending',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 60,
    sku: 'AVENZOLUXE0044',
    name: "Men's Embroidered Kurta Brown Patterned Traditional Pakistani",
    brand: 'AVENZO LUXE',
    category_slug: 'men',
    subcategory: 'Tailored Overcoats',
    selling_price_pkr: 4590,
    original_price_pkr: 4590,
    image_url: 'https://www.markaz.app/api/export/image/1119-189-713797-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F1119-189-713797-product-1.webp',
    description: 'Brown and gold patterned traditional kurta with mandarin collar for men.',
    sizes: ['M', 'L', 'XL'],
    colors: ['Brown'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 15,
    badge: 'Best Seller',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 61,
    sku: 'AVENZOLUXE0045',
    name: 'Beige Embroidered Kurta for Men with Pocket',
    brand: 'AVENZO LUXE',
    category_slug: 'men',
    subcategory: 'Tailored Overcoats',
    selling_price_pkr: 4590,
    original_price_pkr: 4590,
    image_url: 'https://www.markaz.app/api/export/image/1119-189-713796-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F1119-189-713796-product-1.webp',
    description: 'Embroidered men’s kurta with classic collar and front buttons.',
    sizes: ['M', 'L', 'XL'],
    colors: ['Beige'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 10,
    badge: 'New Arrival',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 62,
    sku: 'AVENZOLUXE0046',
    name: "Men's Unstitched Khaddar Plain Kurta",
    brand: 'AVENZO LUXE',
    category_slug: 'men',
    subcategory: 'Tailored Overcoats',
    selling_price_pkr: 2469,
    original_price_pkr: 2469,
    image_url: 'https://www.markaz.app/api/export/image/711-17-733354-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F711-17-733354-product-1.webp',
    description: '3-gaz blue unstitched khaddar kurta fabric for men.',
    sizes: ['3 Gaz Unstitched'],
    colors: ['Blue'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 8,
    badge: 'New Arrival',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
  {
    id: 63,
    sku: 'AVENZOLUXE0047',
    name: "Stylish Emporio Armani Men's Watch",
    brand: 'AVENZO LUXE',
    category_slug: 'watches',
    subcategory: 'Chronographs',
    selling_price_pkr: 1940,
    original_price_pkr: 1940,
    image_url: 'https://www.markaz.app/api/export/image/324-132-743500-product-1.webp?src=https%3A%2F%2Fstatic.markaz.app%2Fpakistan%2Fproducts%2F324-132-743500-product-1.webp',
    description: 'Analogue watch for men with carbon-fiber style finish.',
    sizes: ['Standard'],
    colors: ['Black'],
    stock: 25,
    weight_kg: 0.5,
    rating_avg: 5.0,
    rating_count: 14,
    badge: 'Trending',
    specs: {},
    delivery_info: 'Standard 2-4 day insured courier',
    return_info: '7-Day Easy Return & Exchange',
    created_at: '2026-12-03T16:45:41.000Z',
  },
] as unknown as Product[];

function normalizeAddedProduct(
  raw: Partial<Product> & { name: string; selling_price_pkr: number },
  nextId: number
): Product {
  const numId = typeof raw.id === 'number' && raw.id > 0 ? raw.id : nextId;
  return {
    id: numId,
    sku: raw.sku || `AVENZOLUXE${String(numId).padStart(4, '0')}`,
    name: raw.name,
    brand: raw.brand || 'AVENZO LUXE',
    category_slug: raw.category_slug || 'gifts',
    subcategory: raw.subcategory || 'Luxury Coffrets',
    selling_price_pkr: Number(raw.selling_price_pkr) || 1999,
    original_price_pkr: Number(raw.original_price_pkr ?? raw.selling_price_pkr) || 1999,
    image_url:
      raw.image_url ||
      'https://images.unsplash.com/photo-1523293182086-7651a899d37f?auto=format&fit=crop&w=900&q=80',
    description:
      raw.description ||
      'Curated AVENZO LUXE piece available with Cash on Delivery across Pakistan.',
    sizes: Array.isArray(raw.sizes) && raw.sizes.length > 0 ? raw.sizes : ['Standard'],
    colors: Array.isArray(raw.colors) && raw.colors.length > 0 ? raw.colors : ['Signature'],
    stock: typeof raw.stock === 'number' ? raw.stock : 25,
    weight_kg: typeof raw.weight_kg === 'number' ? raw.weight_kg : 0.5,
    rating_avg: typeof raw.rating_avg === 'number' ? raw.rating_avg : 5.0,
    rating_count: typeof raw.rating_count === 'number' ? raw.rating_count : 10,
    badge: raw.badge || 'New Arrival',
    specs: raw.specs || {},
    delivery_info: raw.delivery_info || 'Standard 2-4 day insured courier',
    return_info: raw.return_info || '7-Day Easy Return & Exchange',
    created_at: raw.created_at || new Date().toISOString(),
  } as unknown as Product;
}

function getInitialCatalogProducts(): Product[] {
  let storedExtras: Array<Partial<Product> & { name: string; selling_price_pkr: number }> = [];
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(EXTRA_PRODUCTS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) storedExtras = parsed;
      }
    } catch {
      storedExtras = [];
    }
  }

  const combined = [...FALLBACK_PRODUCTS, ...CUSTOM_CATALOG_PRODUCTS, ...storedExtras];
  const maxExistingId = Math.max(63, ...FALLBACK_PRODUCTS.map((p) => Number(p.id) || 0));
  let runningId = maxExistingId + 1;

  return combined.map((item, idx) => {
    if (idx < FALLBACK_PRODUCTS.length) return item as Product;
    return normalizeAddedProduct(item, runningId++);
  });
}

const FALLBACK_REVIEWS: ReviewBannerItem[] = [
  {
    id: 1,
    author_name: 'Bilal Siddiqui · Lahore',
    rating: 5,
    comment: 'Ordered on WhatsApp with Cash on Delivery — arrived neatly packed with strong projection.',
    product_name: 'Oud Majestic Extrait 100ml',
  },
  {
    id: 2,
    author_name: 'Hira Kamran · Karachi',
    rating: 5,
    comment: 'Clean black-and-gold presentation and responsive WhatsApp order confirmation.',
    product_name: 'Atelier Full-Grain Leather Tote',
  },
  {
    id: 3,
    author_name: 'Usman Tariq · Islamabad',
    rating: 5,
    comment: 'Solid wrist presence and fast dispatch across Pakistan.',
    product_name: 'Obsidian Royal Chronograph',
  },
];

const CATEGORY_SHOWCASE_IMAGES: Record<string, string> = {
  watches: '/src/assets/images/product_chronograph_watch_1795877456897.jpg',
  bags: '/src/assets/images/product_atelier_bag_1795877457019.jpg',
  perfumes: '/src/assets/images/product_royal_oud_parfum_1795877456772.jpg',
  women: '/src/assets/images/product_silk_couture_1795877458507.jpg',
  men: '/src/assets/images/product_mens_overcoat_1795880259922.jpg',
  shoes: '/src/assets/images/product_obsidian_footwear_1795877457871.jpg',
  beauty: '/src/assets/images/product_gold_elixir_1795879474892.jpg',
  electronics: '/src/assets/images/product_obsidian_audio_1795879473962.jpg',
  'home-living': '/src/assets/images/product_travertine_candle_1795879474811.jpg',
  kids: '/src/assets/images/product_kids_blazer_1795880261208.jpg',
  sports: '/src/assets/images/product_sport_weekender_1795880260492.jpg',
  gifts: '/src/assets/images/product_luxury_coffret_1795880260619.jpg',
};

function fuzzyMatch(haystack: string, needle: string): boolean {
  const q = needle.trim().toLowerCase();
  if (!q) return true;
  const h = haystack.toLowerCase();
  if (h.includes(q)) return true;
  let qi = 0;
  for (let i = 0; i < h.length && qi < q.length; i++) {
    if (h[i] === q[qi]) qi++;
  }
  return q.length >= 4 && qi >= q.length - 1;
}

export default function App() {
  const [settings, setSettings] = useState<SiteSettings>(FALLBACK_SETTINGS);
  const [categories, setCategories] = useState<Category[]>(FALLBACK_CATEGORIES);
  const [products, setProducts] = useState<Product[]>(() => getInitialCatalogProducts());
  const [reviews, setReviews] = useState<ReviewBannerItem[]>(FALLBACK_REVIEWS);
  const [loadingStore, setLoadingStore] = useState(true);

  const [country] = useState<CountryCode>('PK');
  const [currency] = useState<CurrencyCode>('PKR');
  const [language, setLanguage] = useState<LanguageCode>('en');
  const [regionOpen, setRegionOpen] = useState(false);

  const [announcementDismissed, setAnnouncementDismissed] = useState(false);
  const [cookieChoice, setCookieChoice] = useState<'pending' | 'essential' | 'all'>('pending');
  const [megaMenuOpen, setMegaMenuOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState(
    () => new URLSearchParams(window.location.search).get('q') || ''
  );

  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedSubcategory, setSelectedSubcategory] = useState<string>('all');
  const [collectionFacet, setCollectionFacet] = useState<string>('all');
  const [selectedBrand, setSelectedBrand] = useState<string>('all');
  const [priceBracket, setPriceBracket] = useState<'all' | 'under_35k' | 'mid' | 'luxury'>('all');
  const [selectedSize, setSelectedSize] = useState<string>('all');
  const [selectedColor, setSelectedColor] = useState<string>('all');
  const [minRating, setMinRating] = useState<number>(0);
  const [inStockOnly, setInStockOnly] = useState(false);
  const [discountOnly, setDiscountOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'featured' | 'newest' | 'price_asc' | 'price_desc' | 'rating'>(
    'featured'
  );
  const [routePath, setRoutePath] = useState<string>(() => window.location.pathname || '/');

  const [authToken, setAuthToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [viewMode, setViewMode] = useState<'storefront' | 'admin'>('storefront');

  const [ownerButtonUnlocked, setOwnerButtonUnlocked] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem(ADMIN_UNLOCK_STORAGE_KEY) === 'true';
  });

  const isPrivilegedStaff = Boolean(
    user && (user.role === 'super_admin' || user.role === 'staff')
  );
  const showAdminButton = isPrivilegedStaff || ownerButtonUnlocked;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setOwnerButtonUnlocked((prev) => {
          const next = !prev;
          try {
            if (next) {
              window.localStorage.setItem(ADMIN_UNLOCK_STORAGE_KEY, 'true');
            } else {
              window.localStorage.removeItem(ADMIN_UNLOCK_STORAGE_KEY);
            }
          } catch {
            // ignore storage errors
          }
          return next;
        });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [savedForLater, setSavedForLater] = useState<CartItem[]>([]);
  const [wishlistIds, setWishlistIds] = useState<number[]>([]);
  const [compareIds, setCompareIds] = useState<number[]>([]);
  const [recentlyViewedIds, setRecentlyViewedIds] = useState<number[]>([]);
  const [recentSearches, setRecentSearches] = useState<string[]>([
    'Swiss Chronograph',
    'Oud Parfum',
    'Italian Leather Bag',
  ]);
  const [voiceListening, setVoiceListening] = useState(false);

  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [wishlistOpen, setWishlistOpen] = useState(false);
  const [infoPage, setInfoPage] = useState<InfoPageKey | null>(null);
  const [trackedOrderCode, setTrackedOrderCode] = useState<string>('AVZ-2026-1042');
  const [brandKitOpen, setBrandKitOpen] = useState(false);
  const [bagSynced, setBagSynced] = useState(false);
  const [previewThemeIdx, setPreviewThemeIdx] = useState<number | null>(null);
  const [styleGalleryOpen, setStyleGalleryOpen] = useState(false);

  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterMsg, setNewsletterMsg] = useState('');

  const canSeeSupplierSku = isPrivilegedStaff;

  const addFutureProducts = useCallback(
    (newItems: Array<Partial<Product> & { name: string; selling_price_pkr: number }>) => {
      if (!Array.isArray(newItems) || newItems.length === 0) return;
      setProducts((prev: Product[]) => {
        const maxId = Math.max(63, ...prev.map((p) => Number(p.id) || 0));
        let nextId = maxId + 1;
        const normalized = newItems.map((item) => normalizeAddedProduct(item, nextId++));
        const merged = [...prev, ...normalized];

        if (typeof window !== 'undefined') {
          try {
            const existingSaved = JSON.parse(
              window.localStorage.getItem(EXTRA_PRODUCTS_STORAGE_KEY) || '[]'
            );
            const updatedSaved = Array.isArray(existingSaved)
              ? [...existingSaved, ...normalized]
              : normalized;
            window.localStorage.setItem(EXTRA_PRODUCTS_STORAGE_KEY, JSON.stringify(updatedSaved));
          } catch {
            // ignore storage quota errors
          }
        }
        return merged;
      });
    },
    []
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    (window as unknown as { AVENZO_ADD_PRODUCTS?: typeof addFutureProducts }).AVENZO_ADD_PRODUCTS =
      addFutureProducts;
  }, [addFutureProducts]);

  useEffect(() => {
    const onPopState = () => {
      setRoutePath(window.location.pathname || '/');
      setSearchQuery(new URLSearchParams(window.location.search).get('q') || '');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const loadStorefront = useCallback(async () => {
    try {
      const headers: Record<string, string> = {};
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }
      const res = await safeApiFetch<{
        settings?: Partial<SiteSettings>;
        categories?: Category[];
        products?: Product[];
        reviews?: ReviewBannerItem[];
      }>('/api/storefront/bootstrap', { headers });

      if (!res.ok || !res.data) {
        setCategories((prev) => (prev.length > 0 ? prev : FALLBACK_CATEGORIES));
        setProducts((prev) => (prev.length > 0 ? prev : getInitialCatalogProducts()));
        setReviews((prev) => (prev.length > 0 ? prev : FALLBACK_REVIEWS));
        return;
      }

      const data = res.data;
      const incoming = data.settings || FALLBACK_SETTINGS;
      setSettings({
        ...FALLBACK_SETTINGS,
        ...incoming,
        active_countries: ['PK'],
        currency_rates_from_pkr: { PKR: 1, USD: 1, GBP: 1, AED: 1, EUR: 1, SAR: 1 },
      });
      setCategories(
        Array.isArray(data.categories) && data.categories.length > 0
          ? data.categories
          : FALLBACK_CATEGORIES
      );
      if (Array.isArray(data.products) && data.products.length > 0) {
        const backendIds = new Set(data.products.map((p) => p.id));
        const localExtras = getInitialCatalogProducts().filter((p) => !backendIds.has(p.id));
        setProducts([...data.products, ...localExtras]);
      } else {
        setProducts((prev) => (prev.length > 0 ? prev : getInitialCatalogProducts()));
      }
      setReviews(
        Array.isArray(data.reviews) && data.reviews.length > 0 ? data.reviews : FALLBACK_REVIEWS
      );
    } catch {
      setCategories((prev) => (prev.length > 0 ? prev : FALLBACK_CATEGORIES));
      setProducts((prev) => (prev.length > 0 ? prev : getInitialCatalogProducts()));
      setReviews((prev) => (prev.length > 0 ? prev : FALLBACK_REVIEWS));
    } finally {
      setLoadingStore(false);
    }
  }, [authToken]);

  useEffect(() => {
    loadStorefront();
  }, [loadStorefront]);

  useEffect(() => {
    if (!selectedProduct) return;
    const updated = products.find((p) => p.id === selectedProduct.id);
    if (updated && updated !== selectedProduct) {
      setSelectedProduct(updated);
    }
  }, [products, selectedProduct]);

  const refreshUserProfile = useCallback(async () => {
    if (!authToken) return;
    const res = await safeApiFetch<{ user?: UserProfile }>('/api/auth/me', {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (res.ok && res.data?.user) {
      setUser(res.data.user);
    }
  }, [authToken]);

  useEffect(() => {
    if (!authToken) {
      setBagSynced(false);
      return;
    }
    if (products.length === 0 || bagSynced) return;
    let active = true;
    (async () => {
      const res = await safeApiFetch<{
        cart?: Array<{
          product_id: number;
          quantity: number;
          selectedSize: string;
          selectedColor: string;
          giftWrap: boolean;
        }>;
        wishlistIds?: number[];
      }>('/api/account/bag-wishlist', {
        headers: { Authorization: `Bearer ${authToken}` },
      });

      if (!active) return;
      if (!res.ok || !res.data) {
        setBagSynced(true);
        return;
      }

      const data = res.data;
      const savedCart = Array.isArray(data.cart)
        ? data.cart
            .map((saved) => {
              const product = products.find((p) => p.id === saved.product_id);
              if (!product) return null;
              return {
                product,
                quantity: Math.max(1, Number(saved.quantity || 1)),
                selectedSize: saved.selectedSize || product.sizes[0] || 'Standard',
                selectedColor: saved.selectedColor || product.colors[0] || 'Signature',
                giftWrap: Boolean(saved.giftWrap),
              } as CartItem;
            })
            .filter((item): item is CartItem => Boolean(item))
        : [];
      if (savedCart.length > 0) {
        setCart((prev) => {
          const merged = [...savedCart];
          for (const guestItem of prev) {
            const existingIdx = merged.findIndex(
              (it) =>
                it.product.id === guestItem.product.id &&
                it.selectedSize === guestItem.selectedSize &&
                it.selectedColor === guestItem.selectedColor
            );
            if (existingIdx >= 0) {
              merged[existingIdx] = {
                ...merged[existingIdx],
                quantity: merged[existingIdx].quantity + guestItem.quantity,
              };
            } else {
              merged.push(guestItem);
            }
          }
          return merged;
        });
      }
      if (Array.isArray(data.wishlistIds) && data.wishlistIds.length > 0) {
        setWishlistIds((prev) => Array.from(new Set([...data.wishlistIds!, ...prev])));
      }
      setBagSynced(true);
    })();
    return () => {
      active = false;
    };
  }, [authToken, products, bagSynced]);

  useEffect(() => {
    if (!authToken || !bagSynced || !API_BASE_URL) return;
    const payload = {
      cart: cart.map((it) => ({
        product_id: it.product.id,
        quantity: it.quantity,
        selectedSize: it.selectedSize,
        selectedColor: it.selectedColor,
        giftWrap: it.giftWrap,
      })),
      wishlistIds,
    };
    safeApiFetch('/api/account/bag-wishlist', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify(payload),
    }).catch(() => {});
  }, [authToken, bagSynced, cart, wishlistIds]);

  useEffect(() => {
    const id = 'avenzo-jsonld';
    let script = document.getElementById(id) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement('script');
      script.id = id;
      script.type = 'application/ld+json';
      document.head.appendChild(script);
    }
    script.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: 'AVENZO LUXE',
      slogan: 'Beyond Luxury. Beyond Style.',
      telephone: '+923048344478',
      url: window.location.origin,
      areaServed: ['PK'],
    });
  }, []);

  const langMeta = LANGUAGES.find((l) => l.code === language) || LANGUAGES[0];
  const copy = UI_COPY[language] || UI_COPY.en;
  const activeTheme = useMemo(
    () => resolveHomepageTheme(settings, previewThemeIdx),
    [settings, previewThemeIdx]
  );
  const dailyThemeIdx = getDailyThemeIndex();

  const availableBrands = useMemo(
    () => Array.from(new Set(products.map((p) => p.brand))).sort(),
    [products]
  );

  const availableSizes = useMemo(
    () => Array.from(new Set(products.flatMap((p) => p.sizes))).slice(0, 14),
    [products]
  );

  const availableColors = useMemo(
    () => Array.from(new Set(products.flatMap((p) => p.colors))).slice(0, 14),
    [products]
  );

  const filteredProducts = useMemo(() => {
    const list = products.filter((p) => {
      if (selectedCategory !== 'all' && p.category_slug !== selectedCategory) return false;
      if (selectedSubcategory !== 'all' && p.subcategory !== selectedSubcategory) return false;
      if (selectedBrand !== 'all' && p.brand !== selectedBrand) return false;
      if (priceBracket === 'under_35k' && p.selling_price_pkr >= 35000) return false;
      if (priceBracket === 'mid' && (p.selling_price_pkr < 35000 || p.selling_price_pkr > 120000))
        return false;
      if (priceBracket === 'luxury' && p.selling_price_pkr <= 120000) return false;
      if (selectedSize !== 'all' && !p.sizes.includes(selectedSize)) return false;
      if (selectedColor !== 'all' && !p.colors.includes(selectedColor)) return false;
      if (minRating > 0 && p.rating_avg < minRating) return false;
      if (
        discountOnly &&
        p.original_price_pkr <= p.selling_price_pkr &&
        p.badge !== 'Deal'
      )
        return false;
      if (collectionFacet !== 'all') {
        if (
          collectionFacet === 'deals' &&
          p.original_price_pkr <= p.selling_price_pkr &&
          p.badge !== 'Deal'
        )
          return false;
        if (collectionFacet === 'new' && p.badge !== 'New Arrival') return false;
        if (collectionFacet === 'bestsellers' && p.badge !== 'Best Seller') return false;
        if (collectionFacet === 'trending' && p.badge !== 'Trending' && p.rating_avg < 4.7)
          return false;
        if (collectionFacet === 'luxury' && p.badge !== 'Luxury' && p.selling_price_pkr < 120000)
          return false;
        if (
          collectionFacet === 'limited' &&
          p.badge !== 'Limited Edition' &&
          p.badge !== 'Exclusive'
        )
          return false;
        if (collectionFacet === 'under_budget' && p.selling_price_pkr >= 35000) return false;
      }
      if (inStockOnly && p.stock <= 0) return false;
      if (searchQuery.trim()) {
        const hay = `${p.name} ${p.brand} ${p.category_slug} ${p.subcategory} ${p.colors.join(
          ' '
        )} ${p.sizes.join(' ')} ${p.selling_price_pkr}`;
        if (!fuzzyMatch(hay, searchQuery)) return false;
      }
      return true;
    });

    if (sortBy === 'newest')
      return [...list].sort(
        (a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id
      );
    if (sortBy === 'price_asc')
      return [...list].sort((a, b) => a.selling_price_pkr - b.selling_price_pkr);
    if (sortBy === 'price_desc')
      return [...list].sort((a, b) => b.selling_price_pkr - a.selling_price_pkr);
    if (sortBy === 'rating') return [...list].sort((a, b) => b.rating_avg - a.rating_avg);
    return list;
  }, [
    products,
    selectedCategory,
    selectedSubcategory,
    selectedBrand,
    priceBracket,
    selectedSize,
    selectedColor,
    minRating,
    discountOnly,
    collectionFacet,
    inStockOnly,
    searchQuery,
    sortBy,
  ]);

  const wishlistProducts = useMemo(
    () => products.filter((p) => wishlistIds.includes(p.id)),
    [products, wishlistIds]
  );

  const compareProducts = useMemo(
    () => products.filter((p) => compareIds.includes(p.id)),
    [products, compareIds]
  );

  const recentlyViewedProducts = useMemo(
    () =>
      recentlyViewedIds
        .map((id) => products.find((p) => p.id === id))
        .filter((p): p is Product => Boolean(p)),
    [products, recentlyViewedIds]
  );

  const recommendedProducts = useMemo(() => {
    const excludeIds = new Set(recentlyViewedIds);
    return products.filter((p) => !excludeIds.has(p.id) && p.stock > 0).slice(0, 4);
  }, [products, recentlyViewedIds]);

  const newArrivalProducts = useMemo(
    () => products.filter((p) => p.badge === 'New Arrival').slice(0, 4),
    [products]
  );

  const bestSellerProducts = useMemo(
    () => products.filter((p) => p.badge === 'Best Seller' || p.rating_avg >= 4.8).slice(0, 4),
    [products]
  );

  const trendingProducts = useMemo(
    () =>
      [...products]
        .sort((a, b) => b.rating_count - a.rating_count || b.rating_avg - a.rating_avg)
        .slice(0, 4),
    [products]
  );

  const dealProducts = useMemo(
    () =>
      products
        .filter((p) => p.original_price_pkr > p.selling_price_pkr || p.badge === 'Deal')
        .slice(0, 4),
    [products]
  );

  function openProduct(product: Product) {
    setSelectedProduct(product);
    setRecentlyViewedIds((prev) =>
      [product.id, ...prev.filter((id) => id !== product.id)].slice(0, 4)
    );
  }

  function addToCart(
    product: Product,
    selectedSize: string,
    selectedColor: string,
    giftWrap = false
  ) {
    setCart((prev) => {
      const idx = prev.findIndex(
        (it) =>
          it.product.id === product.id &&
          it.selectedSize === selectedSize &&
          it.selectedColor === selectedColor
      );
      if (idx >= 0) {
        const copyCart = [...prev];
        copyCart[idx] = { ...copyCart[idx], quantity: copyCart[idx].quantity + 1 };
        return copyCart;
      }
      return [...prev, { product, quantity: 1, selectedSize, selectedColor, giftWrap }];
    });
    setCartOpen(true);
  }

  function updateCartQty(index: number, delta: number) {
    setCart((prev) =>
      prev
        .map((it, idx) => (idx === index ? { ...it, quantity: it.quantity + delta } : it))
        .filter((it) => it.quantity > 0)
    );
  }

  function recordSearch(term: string) {
    const clean = term.trim();
    if (!clean) return;
    setRecentSearches((prev) =>
      [clean, ...prev.filter((item) => item.toLowerCase() !== clean.toLowerCase())].slice(0, 6)
    );
  }

  const speechSupported =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
        .SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition
    );

  function startVoiceSearch() {
    if (!speechSupported || voiceListening) return;
    const SpeechRec =
      (
        window as unknown as {
          SpeechRecognition?: new () => unknown;
          webkitSpeechRecognition?: new () => unknown;
        }
      ).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;
    if (!SpeechRec) return;
    try {
      const recognition = new SpeechRec() as {
        lang: string;
        interimResults: boolean;
        onstart: (() => void) | null;
        onend: (() => void) | null;
        onerror: (() => void) | null;
        onresult:
          | ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void)
          | null;
        start: () => void;
      };
      recognition.lang = language === 'ur' ? 'ur-PK' : language === 'ar' ? 'ar-SA' : 'en-US';
      recognition.interimResults = false;
      recognition.onstart = () => setVoiceListening(true);
      recognition.onend = () => setVoiceListening(false);
      recognition.onerror = () => setVoiceListening(false);
      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim() || '';
        if (transcript) {
          setSearchQuery(transcript);
          recordSearch(transcript);
        }
      };
      recognition.start();
    } catch {
      setVoiceListening(false);
    }
  }

  function saveCartItemForLater(index: number) {
    const target = cart[index];
    if (!target) return;
    setCart((prev) => prev.filter((_, i) => i !== index));
    setSavedForLater((prev) => {
      const exists = prev.some(
        (it) =>
          it.product.id === target.product.id &&
          it.selectedSize === target.selectedSize &&
          it.selectedColor === target.selectedColor
      );
      return exists ? prev : [target, ...prev];
    });
  }

  function moveSavedItemToBag(index: number) {
    const target = savedForLater[index];
    if (!target) return;
    setSavedForLater((prev) => prev.filter((_, i) => i !== index));
    setCart((prev) => {
      const existingIdx = prev.findIndex(
        (it) =>
          it.product.id === target.product.id &&
          it.selectedSize === target.selectedSize &&
          it.selectedColor === target.selectedColor
      );
      if (existingIdx >= 0) {
        const copyCart = [...prev];
        copyCart[existingIdx] = {
          ...copyCart[existingIdx],
          quantity: copyCart[existingIdx].quantity + target.quantity,
        };
        return copyCart;
      }
      return [...prev, target];
    });
  }

  function toggleWishlist(productId: number) {
    setWishlistIds((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId]
    );
  }

  function toggleCompare(product: Product) {
    setCompareIds((prev) => {
      if (prev.includes(product.id)) return prev.filter((id) => id !== product.id);
      if (prev.length >= 3) return [...prev.slice(1), product.id];
      return [...prev, product.id];
    });
  }

  const handleSaveProduct = useCallback((saved: Product) => {
    setProducts((prev: Product[]) => {
      const exists = prev.some((p) => p.id === saved.id || p.sku === saved.sku);
      return exists
        ? prev.map((p) => (p.id === saved.id || p.sku === saved.sku ? { ...p, ...saved } : p))
        : [...prev, saved];
    });
  }, []);

  const handleDeleteProduct = useCallback((productId: number) => {
    setProducts((prev: Product[]) => prev.filter((p) => p.id !== productId));
  }, []);

  async function handleNewsletter(e: React.FormEvent) {
    e.preventDefault();
    const res = await safeApiFetch<{ message?: string; error?: string }>('/api/newsletter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: newsletterEmail }),
    });
    if (res.ok && res.data) {
      setNewsletterMsg(res.data.message || 'Subscribed to Private Dispatch List.');
      setNewsletterEmail('');
    } else {
      setNewsletterMsg(
        res.data?.error ||
          'Request noted. For instant updates, message us on WhatsApp at 0304 8344478.'
      );
      setNewsletterEmail('');
    }
  }

  if (viewMode === 'admin' && user && authToken && isPrivilegedStaff) {
    return (
      <>
        <AdminDashboard
          user={user}
          authToken={authToken}
          currency={currency}
          storefrontProducts={products}
          onSaveProduct={handleSaveProduct}
          onDeleteProduct={handleDeleteProduct}
          onExitAdmin={() => setViewMode('storefront')}
          onOpenAiHub={() => setAiOpen(true)}
          onSettingsUpdated={loadStorefront}
        />
        <AiConciergeDrawer
          open={aiOpen}
          user={user}
          authToken={authToken}
          currency={currency}
          country={country}
          onClose={() => setAiOpen(false)}
        />
      </>
    );
  }

  if (routePath !== '/' && routePath !== '/index.html' && routePath !== '/search') {
    return (
      <div className="min-h-screen bg-[#101010] text-white flex flex-col items-center justify-center p-8 text-center space-y-6">
        <BrandMark inverted />
        <div className="space-y-2 max-w-md">
          <p className="text-xs uppercase tracking-[0.25em] text-[#D6AD55]">Error 404</p>
          <h1 className="font-display text-3xl font-semibold">Page Not Found</h1>
          <p className="text-xs text-white/70 leading-relaxed">
            The requested AVENZO LUXE destination ({routePath}) could not be located in our archive.
          </p>
        </div>
        <button
          onClick={() => {
            window.history.pushState({}, '', '/');
            setRoutePath('/');
          }}
          className="px-6 py-3 bg-[#D6AD55] text-[#101010] text-xs font-semibold uppercase tracking-wider hover:bg-[#C29940]"
        >
          Return to Flagship Storefront
        </button>
      </div>
    );
  }

  if (settings.maintenance_mode) {
    return (
      <div className="min-h-screen bg-[#101010] text-white flex flex-col items-center justify-center p-8 text-center space-y-6">
        <BrandMark inverted />
        <div className="space-y-2 max-w-md">
          <p className="text-xs uppercase tracking-[0.25em] text-[#D6AD55]">Scheduled Atelier Maintenance</p>
          <h1 className="font-display text-3xl font-semibold">Private Archive Calibration</h1>
          <p className="text-xs text-white/70 leading-relaxed">
            AVENZO LUXE is temporarily undergoing verified inventory and concierge synchronization. We will reopen shortly.
          </p>
        </div>
        <button
          onClick={() => setAuthOpen(true)}
          className="px-5 py-2.5 border border-white/25 text-xs hover:bg-white/10"
        >
          Sign In
        </button>
        <AuthModal
          open={authOpen}
          user={user}
          authToken={authToken}
          currency={currency}
          settings={settings}
          onClose={() => setAuthOpen(false)}
          onAuthenticated={(tok, u) => {
            setAuthToken(tok);
            setUser(u);
            if (u.role === 'super_admin' || u.role === 'staff') {
              setAuthOpen(false);
              setViewMode('admin');
            }
          }}
          onLoggedOut={() => {
            setAuthToken(null);
            setUser(null);
          }}
          onOpenAdminDashboard={() => setViewMode('admin')}
        />
      </div>
    );
  }

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const heroImgSrc =
    settings.hero_image_url || '/src/assets/images/hero_avenzo_editorial_1795877455509.jpg';
  const selectInputClass = activeTheme.isDark
    ? `${activeTheme.surfaceBg} ${activeTheme.pageText} ${activeTheme.border}`
    : `bg-white ${activeTheme.pageText} ${activeTheme.border}`;

  return (
    <div
      dir={langMeta.dir}
      lang={language}
      style={{ fontFamily: activeTheme.bodyFont }}
      className={`min-h-screen flex flex-col transition-colors duration-300 ${activeTheme.pageBg} ${activeTheme.pageText}`}
    >
      {settings.announcement_visible && !announcementDismissed && (
        <div
          className={`${activeTheme.heroSectionBg} ${activeTheme.heroText} text-[11px] px-4 py-2 flex items-center justify-center relative border-b ${activeTheme.border}`}
        >
          <p className="text-center truncate pr-6">{settings.announcement_text}</p>
          <button
            onClick={() => setAnnouncementDismissed(true)}
            aria-label="Dismiss announcement"
            className="absolute right-3 opacity-60 hover:opacity-100 p-1"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <header
        className={`sticky top-0 z-40 backdrop-blur border-b ${activeTheme.headerBg} ${activeTheme.headerText} ${activeTheme.border}`}
      >
        <div className="max-w-[1400px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileNavOpen((v) => !v)}
              aria-label="Toggle mobile menu"
              className={`lg:hidden p-2 -ml-2 ${activeTheme.headerText}`}
            >
              <Menu className="w-5 h-5" />
            </button>
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                setSelectedCategory('all');
                setCollectionFacet('all');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="whitespace-nowrap shrink-0"
            >
              <BrandMark inverted={activeTheme.isDark} />
            </a>
          </div>

          <nav className={`hidden lg:flex items-center gap-6 text-xs font-medium ${activeTheme.mutedText}`}>
            <button
              onClick={() => {
                setSelectedCategory('all');
                setSelectedBrand('all');
                setCollectionFacet('all');
                setSearchQuery('');
                window.history.replaceState({}, '', '/');
                setRoutePath('/');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`hover:opacity-100 whitespace-nowrap shrink-0 py-1 border-b border-transparent hover:border-[#D6AD55] transition-colors ${activeTheme.headerText}`}
            >
              Home
            </button>
            <button
              onClick={() => setMegaMenuOpen((o) => !o)}
              className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 py-1 border-b border-transparent hover:border-[#D6AD55] transition-colors"
            >
              <span>{copy.collections}</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => {
                setSelectedCategory('all');
                setCollectionFacet('new');
                document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="whitespace-nowrap shrink-0 py-1 border-b border-transparent hover:border-[#D6AD55] transition-colors"
            >
              {copy.newArrivals}
            </button>
            <button
              onClick={() => {
                setSelectedCategory('all');
                setCollectionFacet('bestsellers');
                document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="whitespace-nowrap shrink-0 py-1 border-b border-transparent hover:border-[#D6AD55] transition-colors"
            >
              {copy.bestSellers}
            </button>
            <button
              onClick={() => {
                setSelectedCategory('all');
                setCollectionFacet('deals');
                document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="whitespace-nowrap shrink-0 py-1 border-b border-transparent hover:border-[#D6AD55] transition-colors"
            >
              {copy.deals}
            </button>
            <button
              onClick={() => {
                setSelectedCategory('all');
                setSelectedBrand('all');
                setCollectionFacet('all');
                document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="whitespace-nowrap shrink-0 py-1 border-b border-transparent hover:border-[#D6AD55] transition-colors"
            >
              Shop All
            </button>
            <button
              onClick={() => document.getElementById('brands-directory')?.scrollIntoView({ behavior: 'smooth' })}
              className="whitespace-nowrap shrink-0 py-1 border-b border-transparent hover:border-[#D6AD55] transition-colors"
            >
              Brands
            </button>
            <button
              onClick={() => setInfoPage('track')}
              className="whitespace-nowrap shrink-0 py-1 border-b border-transparent hover:border-[#D6AD55] transition-colors"
            >
              {copy.trackOrder}
            </button>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <PWAInstallButton />
            <button
              onClick={() => setSearchOpen((s) => !s)}
              aria-label="Search catalog"
              className={`w-9 h-9 flex items-center justify-center ${activeTheme.headerText} hover:opacity-75 transition-opacity`}
            >
              <Search className="w-4 h-4" />
            </button>
            <button
              onClick={() => setRegionOpen((r) => !r)}
              aria-label="Region and language"
              className={`h-9 px-2.5 flex items-center gap-1.5 text-xs font-medium ${activeTheme.headerText} hover:opacity-75 whitespace-nowrap shrink-0`}
            >
              <Globe className={`w-3.5 h-3.5 ${activeTheme.accentLabelText}`} />
              <span className="hidden sm:inline">PK / PKR</span>
            </button>
            <button
              onClick={() => setWishlistOpen(true)}
              aria-label="Wishlist"
              className={`w-9 h-9 relative flex items-center justify-center ${activeTheme.headerText} hover:opacity-75 transition-opacity`}
            >
              <Heart className="w-4 h-4" />
              {wishlistIds.length > 0 && (
                <span
                  className={`absolute top-1 right-1 text-[10px] font-mono-tabular font-semibold ${activeTheme.accentLabelText}`}
                >
                  {wishlistIds.length}
                </span>
              )}
            </button>
            <button
              onClick={() => setAuthOpen(true)}
              aria-label="Account"
              className={`h-9 px-2.5 flex items-center gap-1.5 text-xs font-medium ${activeTheme.headerText} hover:opacity-75 whitespace-nowrap shrink-0`}
            >
              <User className="w-4 h-4" />
              <span className="hidden md:inline">{user ? user.full_name.split(' ')[0] : 'Account'}</span>
            </button>
            <button
              onClick={() => setCartOpen(true)}
              className={`h-9 px-4 ${activeTheme.ctaBg} ${activeTheme.ctaText} text-xs font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${activeTheme.cardRadiusClass}`}
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span className="tabular-nums">Bag ({cartCount})</span>
            </button>
          </div>
        </div>

        <div className={`hidden lg:block border-t ${activeTheme.border} ${activeTheme.stripBg}`}>
          <div
            className={`max-w-[1400px] mx-auto px-8 h-9 flex items-center gap-5 overflow-x-auto text-[11px] font-medium ${activeTheme.stripText}`}
          >
            {categories.map((cat) => (
              <button
                key={cat.slug}
                onClick={() => {
                  setSelectedCategory(cat.slug);
                  setCollectionFacet('all');
                  document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                  selectedCategory === cat.slug
                    ? `border-[#D6AD55] ${activeTheme.pageText} font-semibold`
                    : 'border-transparent hover:border-[#D6AD55]/60'
                }`}
              >
                {translateCategoryName(cat.slug, cat.name, language)}
              </button>
            ))}
          </div>
        </div>

        {megaMenuOpen && (
          <div className="border-t border-black/10 bg-white text-[#101010] shadow-xl">
            <div className="max-w-[1400px] mx-auto px-8 py-8 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-6">
              {categories.map((cat) => (
                <div key={cat.slug} className="space-y-2">
                  <button
                    onClick={() => {
                      setSelectedCategory(cat.slug);
                      setCollectionFacet('all');
                      setMegaMenuOpen(false);
                      document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className="text-xs font-semibold uppercase tracking-wider text-[#101010] hover:text-[#9E7823]"
                  >
                    {translateCategoryName(cat.slug, cat.name, language)}
                  </button>
                  <ul className="space-y-1 text-xs text-[#242424]/75">
                    {cat.subcategories.map((sub) => (
                      <li key={sub}>
                        <button
                          onClick={() => {
                            setSelectedCategory(cat.slug);
                            setSelectedSubcategory(sub);
                            setMegaMenuOpen(false);
                            document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
                          }}
                          className="hover:text-[#101010] text-left"
                        >
                          {sub}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        )}

        {mobileNavOpen && (
          <div className="lg:hidden border-t border-black/10 bg-white text-[#101010] px-6 py-4 space-y-3 text-xs font-medium max-h-[75vh] overflow-y-auto">
            <div className="grid grid-cols-2 gap-2 pb-3 border-b border-black/10">
              <button
                onClick={() => {
                  setSelectedCategory('all');
                  setSelectedBrand('all');
                  setCollectionFacet('all');
                  setSearchQuery('');
                  setMobileNavOpen(false);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="text-left py-1.5 font-semibold"
              >
                Home
              </button>
              <button
                onClick={() => {
                  setSelectedCategory('all');
                  setCollectionFacet('new');
                  setMobileNavOpen(false);
                  document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="text-left py-1.5"
              >
                {copy.newArrivals}
              </button>
              <button
                onClick={() => {
                  setSelectedCategory('all');
                  setCollectionFacet('bestsellers');
                  setMobileNavOpen(false);
                  document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="text-left py-1.5"
              >
                {copy.bestSellers}
              </button>
              <button
                onClick={() => {
                  setSelectedCategory('all');
                  setCollectionFacet('deals');
                  setMobileNavOpen(false);
                  document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="text-left py-1.5"
              >
                {copy.deals}
              </button>
              <button
                onClick={() => {
                  setSelectedCategory('all');
                  setCollectionFacet('all');
                  setMobileNavOpen(false);
                  document.getElementById('brands-directory')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="text-left py-1.5"
              >
                Brands
              </button>
              <button
                onClick={() => {
                  setInfoPage('track');
                  setMobileNavOpen(false);
                }}
                className="text-left py-1.5 text-[#9E7823]"
              >
                {copy.trackOrder}
              </button>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-[#242424]/60 mb-2">All Categories</p>
              <div className="grid grid-cols-2 gap-1.5">
                {categories.map((cat) => (
                  <button
                    key={cat.slug}
                    onClick={() => {
                      setSelectedCategory(cat.slug);
                      setCollectionFacet('all');
                      setMobileNavOpen(false);
                      document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className="text-left py-1.5 px-2 bg-[#F7F4ED] text-[#101010] hover:bg-[#D6AD55]/25"
                  >
                    {translateCategoryName(cat.slug, cat.name, language)}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {searchOpen && (
          <div className="border-t border-black/10 bg-[#F7F4ED] text-[#101010] px-6 py-3.5 relative">
            <div className="max-w-3xl mx-auto">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  recordSearch(searchQuery);
                  setSearchOpen(false);
                  const nextUrl = searchQuery.trim()
                    ? `/search?q=${encodeURIComponent(searchQuery.trim())}`
                    : '/';
                  window.history.replaceState({}, '', nextUrl);
                  setRoutePath(searchQuery.trim() ? '/search' : '/');
                  document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="flex items-center gap-3"
              >
                <Search className="w-4 h-4 text-[#242424]/60 shrink-0" />
                <input
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={copy.searchPlaceholder}
                  className="flex-1 bg-transparent text-xs focus:outline-none"
                />
                {speechSupported && (
                  <button
                    type="button"
                    onClick={startVoiceSearch}
                    title={voiceListening ? 'Listening...' : 'Voice Search'}
                    aria-label="Voice Search"
                    className={`p-1.5 border text-xs transition-colors ${
                      voiceListening
                        ? 'border-[#D6AD55] bg-[#101010] text-[#D6AD55]'
                        : 'border-black/15 text-[#242424] hover:border-[#101010]'
                    }`}
                  >
                    {voiceListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                  </button>
                )}
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      window.history.replaceState({}, '', '/');
                      setRoutePath('/');
                    }}
                    className="text-xs text-[#242424]/60 hover:text-[#101010]"
                  >
                    Clear
                  </button>
                )}
                <button
                  type="submit"
                  className="px-3 py-1 bg-[#101010] text-white text-[11px] font-medium hover:bg-[#242424]"
                >
                  Search
                </button>
              </form>
              {recentSearches.length > 0 && !searchQuery.trim() && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="text-[#242424]/60 mr-1">Recent Searches:</span>
                  {recentSearches.map((term) => (
                    <button
                      key={term}
                      type="button"
                      onClick={() => {
                        setSearchQuery(term);
                        recordSearch(term);
                      }}
                      className="px-2.5 py-0.5 bg-white border border-black/10 text-[#101010] hover:border-[#D6AD55]"
                    >
                      {term}
                    </button>
                  ))}
                </div>
              )}
              {searchQuery.trim() && (
                <div className="mt-3 bg-white border border-black/10 shadow-lg divide-y divide-black/10">
                  {filteredProducts.slice(0, 5).length === 0 ? (
                    <p className="px-4 py-3 text-xs text-[#242424]/70">
                      No catalog pieces matched "{searchQuery}".
                    </p>
                  ) : (
                    filteredProducts.slice(0, 5).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          recordSearch(searchQuery);
                          openProduct(item);
                          setSearchOpen(false);
                        }}
                        className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#F7F4ED] transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={item.image_url}
                            alt={item.name}
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 object-cover bg-[#EFECE3] shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#101010] truncate">{item.name}</p>
                            <p className="text-[11px] text-[#242424]/70">
                              {item.brand} · {item.subcategory}
                            </p>
                          </div>
                        </div>
                        <span className="text-xs font-semibold tabular-nums text-[#101010] shrink-0">
                          {formatMoney(item.selling_price_pkr, currency, settings)}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {regionOpen && (
          <div className="border-t border-black/10 bg-white text-[#101010] px-6 py-5 shadow-lg">
            <div className="max-w-[1400px] mx-auto grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="block font-semibold text-[#101010] mb-1.5">Shipping Country</label>
                <select
                  value="PK"
                  disabled
                  className="w-full border border-black/15 px-3 py-2 bg-[#F7F4ED] text-[#101010] cursor-not-allowed"
                >
                  <option value="PK">Pakistan</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-[#101010] mb-1.5">Currency</label>
                <select
                  value="PKR"
                  disabled
                  className="w-full border border-black/15 px-3 py-2 bg-[#F7F4ED] text-[#101010] cursor-not-allowed"
                >
                  <option value="PKR">PKR</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-[#101010] mb-1.5">Language</label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as LanguageCode)}
                  className="w-full border border-black/15 px-3 py-2 bg-white"
                >
                  {LANGUAGES.filter(
                    (l) => !settings.enabled_languages?.length || settings.enabled_languages.includes(l.code)
                  ).map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}
      </header>

      <section
        className={`${activeTheme.heroSectionBg} ${activeTheme.heroText} border-b ${activeTheme.border} transition-colors duration-300`}
      >
        {activeTheme.heroLayout === 'centered' && (
          <div className="relative overflow-hidden">
            <img
              src={heroImgSrc}
              alt="AVENZO LUXE Atelier Showcase"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-35"
            />
            <div className="relative max-w-4xl mx-auto px-6 py-20 lg:py-28 text-center flex flex-col items-center">
              <p className={`text-xs uppercase tracking-[0.26em] ${activeTheme.heroKickerText}`}>
                {settings.hero_kicker} · {activeTheme.name}
              </p>
              <h1
                className="font-semibold mt-4 leading-[1.1] max-w-3xl"
                style={{
                  fontFamily: activeTheme.displayFont,
                  fontSize: 'clamp(2.4rem, 4.4vw, 3.8rem)',
                  textWrap: 'balance',
                }}
              >
                {settings.hero_headline}
              </h1>
              <p className={`mt-5 text-sm leading-relaxed max-w-xl ${activeTheme.heroSubtext}`}>
                {settings.hero_subheadline}
              </p>
              <div className="mt-8 flex flex-wrap justify-center items-center gap-4">
                <button
                  onClick={() => document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' })}
                  className={`px-7 py-3.5 ${activeTheme.heroCtaBg} ${activeTheme.heroCtaText} ${activeTheme.cardRadiusClass} text-xs font-semibold tracking-wider uppercase transition-colors whitespace-nowrap`}
                >
                  {settings.hero_cta_label || copy.shopNow}
                </button>
                <a
                  href={`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(
                    'Assalam-o-Alaikum AVENZO LUXE, I need shopping assistance.'
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className={`px-5 py-3.5 border ${activeTheme.heroSecondaryBorder} ${activeTheme.cardRadiusClass} text-xs font-medium inline-flex items-center gap-2 hover:bg-white/10 transition-colors whitespace-nowrap`}
                >
                  <MessageCircle className="w-4 h-4" /> WhatsApp Concierge
                </a>
              </div>
            </div>
          </div>
        )}

        {activeTheme.heroLayout === 'cinematic' && (
          <div className="relative min-h-[460px] lg:min-h-[540px] flex items-end overflow-hidden">
            <img
              src={heroImgSrc}
              alt="AVENZO LUXE Obsidian Chronograph, Calfskin Handbag, and Oud Majestic Extrait"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-55"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-black/20 pointer-events-none" />
            <div className="relative max-w-[1400px] w-full mx-auto px-6 sm:px-10 lg:px-12 py-14 lg:py-16 flex flex-col lg:flex-row lg:items-end justify-between gap-8">
              <div className="max-w-2xl">
                <p className={`text-xs uppercase tracking-[0.24em] ${activeTheme.heroKickerText}`}>
                  {settings.hero_kicker} · {activeTheme.name}
                </p>
                <h1
                  className="font-semibold mt-3 leading-[1.1] text-white"
                  style={{
                    fontFamily: activeTheme.displayFont,
                    fontSize: 'clamp(2.25rem, 4.2vw, 3.7rem)',
                    textWrap: 'balance',
                  }}
                >
                  {settings.hero_headline}
                </h1>
                <p className="mt-4 text-sm text-white/80 leading-relaxed max-w-lg">
                  {settings.hero_subheadline}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4 shrink-0">
                <button
                  onClick={() => document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' })}
                  className={`px-7 py-3.5 ${activeTheme.heroCtaBg} ${activeTheme.heroCtaText} ${activeTheme.cardRadiusClass} text-xs font-semibold tracking-wider uppercase transition-colors whitespace-nowrap`}
                >
                  {settings.hero_cta_label || copy.shopNow}
                </button>
                <a
                  href={`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(
                    'Assalam-o-Alaikum AVENZO LUXE, I need shopping assistance.'
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className={`px-5 py-3.5 border border-white/30 text-white ${activeTheme.cardRadiusClass} text-xs font-medium inline-flex items-center gap-2 hover:bg-white/10 transition-colors whitespace-nowrap`}
                >
                  <MessageCircle className="w-4 h-4" /> WhatsApp Concierge
                </a>
              </div>
            </div>
          </div>
        )}

        {activeTheme.heroLayout === 'editorial-frame' && (
          <div className="max-w-[1400px] mx-auto px-6 sm:px-10 lg:px-12 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-6 space-y-5">
              <p className={`text-xs uppercase tracking-[0.22em] ${activeTheme.heroKickerText}`}>
                {settings.hero_kicker} · {activeTheme.name}
              </p>
              <h1
                className="font-semibold leading-[1.12]"
                style={{
                  fontFamily: activeTheme.displayFont,
                  fontSize: 'clamp(2.2rem, 3.9vw, 3.4rem)',
                  textWrap: 'balance',
                }}
              >
                {settings.hero_headline}
              </h1>
              <p className={`text-sm leading-relaxed max-w-md ${activeTheme.heroSubtext}`}>
                {settings.hero_subheadline}
              </p>
              <div className="pt-2 flex flex-wrap items-center gap-4">
                <button
                  onClick={() => document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' })}
                  className={`px-7 py-3.5 ${activeTheme.heroCtaBg} ${activeTheme.heroCtaText} ${activeTheme.cardRadiusClass} text-xs font-semibold tracking-wider uppercase transition-colors whitespace-nowrap`}
                >
                  {settings.hero_cta_label || copy.shopNow}
                </button>
                <a
                  href={`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(
                    'Assalam-o-Alaikum AVENZO LUXE, I need shopping assistance.'
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className={`px-5 py-3.5 border ${activeTheme.heroSecondaryBorder} ${activeTheme.cardRadiusClass} text-xs font-medium inline-flex items-center gap-2 hover:bg-white/10 transition-colors whitespace-nowrap`}
                >
                  <MessageCircle className="w-4 h-4" /> WhatsApp Concierge
                </a>
              </div>
            </div>
            <div className="lg:col-span-6">
              <div className={`p-3 border border-[#D6AD55]/45 bg-black/25 ${activeTheme.cardRadiusClass}`}>
                <div className="aspect-[16/10] overflow-hidden">
                  <img
                    src={heroImgSrc}
                    alt="AVENZO LUXE Obsidian Chronograph, Calfskin Handbag, and Oud Majestic Extrait"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {(activeTheme.heroLayout === 'split-left' || activeTheme.heroLayout === 'split-right') && (
          <div className="max-w-[1400px] mx-auto grid grid-cols-1 lg:grid-cols-12 items-stretch">
            <div
              className={`lg:col-span-5 px-6 sm:px-10 lg:px-12 py-14 lg:py-20 flex flex-col justify-center ${
                activeTheme.heroLayout === 'split-right' ? 'lg:order-2' : ''
              }`}
            >
              <p className={`text-xs uppercase tracking-[0.22em] ${activeTheme.heroKickerText}`}>
                {settings.hero_kicker} · {activeTheme.name}
              </p>
              <h1
                className="font-semibold mt-4 leading-[1.12] max-w-xl"
                style={{
                  fontFamily: activeTheme.displayFont,
                  fontSize: 'clamp(2.25rem, 4vw, 3.5rem)',
                  textWrap: 'balance',
                }}
              >
                {settings.hero_headline}
              </h1>
              <p className={`mt-5 text-sm leading-relaxed max-w-md ${activeTheme.heroSubtext}`}>
                {settings.hero_subheadline}
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  onClick={() => document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' })}
                  className={`px-7 py-3.5 ${activeTheme.heroCtaBg} ${activeTheme.heroCtaText} ${activeTheme.cardRadiusClass} text-xs font-semibold tracking-wider uppercase transition-colors whitespace-nowrap`}
                >
                  {settings.hero_cta_label || copy.shopNow}
                </button>
                <a
                  href={`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(
                    'Assalam-o-Alaikum AVENZO LUXE, I need shopping assistance.'
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className={`px-5 py-3.5 border ${activeTheme.heroSecondaryBorder} ${activeTheme.cardRadiusClass} text-xs font-medium inline-flex items-center gap-2 hover:bg-white/10 transition-colors whitespace-nowrap`}
                >
                  <MessageCircle className="w-4 h-4" /> WhatsApp Concierge
                </a>
              </div>
            </div>

            <div
              className={`lg:col-span-7 relative min-h-[300px] lg:min-h-[520px] bg-[#242424] overflow-hidden ${
                activeTheme.heroLayout === 'split-right' ? 'lg:order-1' : ''
              }`}
            >
              <img
                src={heroImgSrc}
                alt="AVENZO LUXE Obsidian Chronograph, Calfskin Handbag, and Oud Majestic Extrait"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div
                className={`absolute inset-0 pointer-events-none ${
                  activeTheme.heroLayout === 'split-right'
                    ? 'bg-gradient-to-l from-black/55 via-transparent to-transparent'
                    : 'bg-gradient-to-r from-black/55 via-transparent to-transparent'
                }`}
              />
            </div>
          </div>
        )}
      </section>

      {settings.homepage_sections?.featured_categories !== false && categories.length > 0 && (
        <section className={`${activeTheme.surfaceBg} border-b ${activeTheme.border}`}>
          <div className="max-w-[1400px] mx-auto px-5 sm:px-8 py-12">
            <div className="flex items-end justify-between gap-4 mb-6">
              <div>
                <p className={`text-xs uppercase tracking-[0.2em] ${activeTheme.accentLabelText}`}>
                  Departments
                </p>
                <h2
                  style={{ fontFamily: activeTheme.displayFont }}
                  className={`text-2xl font-semibold ${activeTheme.pageText} mt-1`}
                >
                  Featured Categories
                </h2>
              </div>
              <button
                onClick={() => {
                  setSelectedCategory('all');
                  setCollectionFacet('all');
                  document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className={`text-xs font-medium ${activeTheme.pageText} border-b border-[#D6AD55] pb-0.5`}
              >
                Explore All {categories.length} Categories
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
              {categories.slice(0, 6).map((cat) => {
                const catImg =
                  CATEGORY_SHOWCASE_IMAGES[cat.slug] ||
                  products.find((p) => p.category_slug === cat.slug)?.image_url ||
                  '/src/assets/images/hero_avenzo_editorial_1795877455509.jpg';
                return (
                  <button
                    key={cat.slug}
                    onClick={() => {
                      setSelectedCategory(cat.slug);
                      setCollectionFacet('all');
                      document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className={`group text-left ${activeTheme.surfaceAltBg} ${activeTheme.cardRadiusClass} border ${activeTheme.border} overflow-hidden hover:border-[#D6AD55] transition-colors`}
                  >
                    <div className={`aspect-[4/3] overflow-hidden ${activeTheme.surfaceAltBg}`}>
                      <img
                        src={catImg}
                        alt={cat.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    </div>
                    <div className="p-3">
                      <p className={`text-xs font-semibold ${activeTheme.pageText}`}>
                        {translateCategoryName(cat.slug, cat.name, language)}
                      </p>
                      <p className={`text-[11px] ${activeTheme.mutedText} truncate mt-0.5`}>
                        {cat.subcategories[0] || 'Luxury Edit'}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}

      <section id="catalog" className="max-w-[1400px] mx-auto w-full px-5 sm:px-8 py-14 flex-1">
        <nav
          aria-label="Breadcrumb"
          className="mb-4 flex flex-wrap items-center gap-2 text-xs text-[#242424]/70"
        >
          <button
            type="button"
            onClick={() => {
              setSelectedCategory('all');
              setSelectedBrand('all');
              setCollectionFacet('all');
              setSearchQuery('');
            }}
            className="hover:text-[#101010]"
          >
            Home
          </button>
          <span>/</span>
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={
              selectedCategory === 'all' && selectedBrand === 'all'
                ? 'font-semibold text-[#101010]'
                : 'hover:text-[#101010]'
            }
          >
            Collections
          </button>
          {selectedCategory !== 'all' && (
            <>
              <span>/</span>
              <span className="font-semibold text-[#101010]">
                {translateCategoryName(
                  selectedCategory,
                  categories.find((c) => c.slug === selectedCategory)?.name || selectedCategory,
                  language
                )}
              </span>
            </>
          )}
          {selectedBrand !== 'all' && (
            <>
              <span>/</span>
              <span className="font-semibold text-[#9E7823]">{selectedBrand}</span>
            </>
          )}
          {searchQuery.trim() && (
            <>
              <span>/</span>
              <span className="text-[#101010]">Search: "{searchQuery}"</span>
            </>
          )}
        </nav>

        {searchQuery.trim() && (
          <div className="mb-5 bg-white border border-[#D6AD55]/40 px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div>
              <span className="uppercase tracking-wider text-[10px] text-[#9E7823] font-semibold">
                Search Results
              </span>
              <p className="text-[#101010] font-medium mt-0.5">
                Showing {filteredProducts.length} curated piece
                {filteredProducts.length === 1 ? '' : 's'} matching "{searchQuery}"
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                window.history.replaceState({}, '', '/');
                setRoutePath('/');
              }}
              className="px-3 py-1.5 border border-black/15 hover:bg-[#F7F4ED]"
            >
              Clear Search
            </button>
          </div>
        )}

        <div
          className={`flex flex-col md:flex-row md:items-end justify-between gap-6 border-b ${activeTheme.border} pb-6`}
        >
          <div>
            <p className={`text-xs uppercase tracking-[0.2em] ${activeTheme.accentLabelText}`}>
              Curated Archive
            </p>
            <h2
              style={{ fontFamily: activeTheme.displayFont }}
              className={`text-3xl font-semibold ${activeTheme.pageText} mt-1`}
            >
              {selectedCategory === 'all'
                ? copy.archiveTitle
                : translateCategoryName(
                    selectedCategory,
                    categories.find((c) => c.slug === selectedCategory)?.name || 'Collection',
                    language
                  )}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="relative">
              <Search
                className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${activeTheme.mutedText}`}
              />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by piece, brand, color..."
                className={`pl-8 pr-3 py-2 border w-56 focus:outline-none ${selectInputClass}`}
              />
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className={`px-3 py-2 border focus:outline-none ${selectInputClass}`}
            >
              <option value="featured">Curated Order</option>
              <option value="newest">Newest Arrivals</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="rating">Client Rating</option>
            </select>

            <label
              className={`inline-flex items-center gap-1.5 px-3 py-2 border cursor-pointer select-none ${selectInputClass}`}
            >
              <input
                type="checkbox"
                checked={inStockOnly}
                onChange={(e) => setInStockOnly(e.target.checked)}
                className="accent-[#D6AD55]"
              />
              <span>{copy.inStock}</span>
            </label>

            <label
              className={`inline-flex items-center gap-1.5 px-3 py-2 border cursor-pointer select-none ${selectInputClass}`}
            >
              <input
                type="checkbox"
                checked={discountOnly}
                onChange={(e) => setDiscountOnly(e.target.checked)}
                className="accent-[#D6AD55]"
              />
              <span>On Discount</span>
            </label>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => {
                setSelectedCategory('all');
                setSelectedSubcategory('all');
              }}
              className={`px-3.5 py-1.5 text-xs font-medium border transition-colors ${activeTheme.cardRadiusClass} ${
                selectedCategory === 'all'
                  ? `${activeTheme.ctaBg} ${activeTheme.ctaText} border-transparent`
                  : `${activeTheme.surfaceBg} ${activeTheme.pageText} ${activeTheme.border}`
              }`}
            >
              {copy.allCategories}
            </button>
            {categories.map((cat) => (
              <button
                key={cat.slug}
                onClick={() => {
                  setSelectedCategory(cat.slug);
                  setSelectedSubcategory('all');
                }}
                className={`px-3.5 py-1.5 text-xs font-medium border transition-colors whitespace-nowrap ${activeTheme.cardRadiusClass} ${
                  selectedCategory === cat.slug
                    ? `${activeTheme.ctaBg} ${activeTheme.ctaText} border-transparent`
                    : `${activeTheme.surfaceBg} ${activeTheme.pageText} ${activeTheme.border}`
                }`}
              >
                {translateCategoryName(cat.slug, cat.name, language)}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {[
              { id: 'all', label: 'All Tiers' },
              { id: 'new', label: copy.newArrivals },
              { id: 'bestsellers', label: copy.bestSellers },
              { id: 'trending', label: 'Trending' },
              { id: 'luxury', label: 'Luxury' },
              { id: 'limited', label: 'Exclusive & Limited' },
              { id: 'deals', label: copy.deals },
              { id: 'under_budget', label: 'Under Budget' },
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => setCollectionFacet(f.id)}
                className={`px-3 py-1.5 transition-colors whitespace-nowrap ${activeTheme.cardRadiusClass} ${
                  collectionFacet === f.id
                    ? `${activeTheme.accentBg} ${activeTheme.accentText} font-semibold`
                    : `${activeTheme.mutedText} hover:opacity-100`
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {selectedCategory !== 'all' &&
          (() => {
            const activeCat = categories.find((c) => c.slug === selectedCategory);
            if (!activeCat || activeCat.subcategories.length === 0) return null;
            return (
              <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
                <span
                  className={`uppercase tracking-wider ${activeTheme.accentLabelText} font-semibold mr-1`}
                >
                  Subcategories:
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedSubcategory('all')}
                  className={`px-2.5 py-1 border ${activeTheme.cardRadiusClass} ${
                    selectedSubcategory === 'all'
                      ? `${activeTheme.ctaBg} ${activeTheme.ctaText} border-transparent`
                      : `${activeTheme.surfaceBg} ${activeTheme.pageText} ${activeTheme.border}`
                  }`}
                >
                  All
                </button>
                {activeCat.subcategories.map((sub) => (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => setSelectedSubcategory(sub)}
                    className={`px-2.5 py-1 border ${activeTheme.cardRadiusClass} ${
                      selectedSubcategory === sub
                        ? `${activeTheme.ctaBg} ${activeTheme.ctaText} border-transparent`
                        : `${activeTheme.surfaceBg} ${activeTheme.pageText} ${activeTheme.border} hover:border-[#D6AD55]`
                    }`}
                  >
                    {sub}
                  </button>
                ))}
              </div>
            );
          })()}

        <div
          className={`mt-4 pt-4 border-t ${activeTheme.border} grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs`}
        >
          <select
            value={selectedBrand}
            onChange={(e) => setSelectedBrand(e.target.value)}
            className={`px-3 py-2 border ${selectInputClass}`}
          >
            <option value="all">All Brands</option>
            {availableBrands.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
          <select
            value={priceBracket}
            onChange={(e) => setPriceBracket(e.target.value as typeof priceBracket)}
            className={`px-3 py-2 border ${selectInputClass}`}
          >
            <option value="all">All Price Tiers</option>
            <option value="under_35k">Under Budget (less than PKR 35k)</option>
            <option value="mid">PKR 35k – 120k</option>
            <option value="luxury">Haute Luxury (greater than PKR 120k)</option>
          </select>
          <select
            value={selectedSize}
            onChange={(e) => setSelectedSize(e.target.value)}
            className={`px-3 py-2 border ${selectInputClass}`}
          >
            <option value="all">All Sizes</option>
            {availableSizes.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select
            value={selectedColor}
            onChange={(e) => setSelectedColor(e.target.value)}
            className={`px-3 py-2 border ${selectInputClass}`}
          >
            <option value="all">All Colors</option>
            {availableColors.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={minRating}
            onChange={(e) => setMinRating(Number(e.target.value))}
            className={`px-3 py-2 border ${selectInputClass}`}
          >
            <option value={0}>Any Client Rating</option>
            <option value={4.5}>4.5+ Stars</option>
            <option value={4.8}>4.8+ Stars</option>
          </select>
        </div>

        {compareProducts.length > 0 && (
          <div
            className={`mt-6 ${activeTheme.heroSectionBg} ${activeTheme.heroText} px-5 py-3 flex flex-wrap items-center justify-between gap-4 text-xs`}
          >
            <div className="flex items-center gap-3">
              <Scale className="w-4 h-4 text-[#D6AD55]" />
              <span>
                Comparing {compareProducts.length} / 3 pieces:{' '}
                {compareProducts.map((p) => p.name).join(' · ')}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={() => setCompareOpen(true)}
                className={`px-3.5 py-1.5 ${activeTheme.accentBg} ${activeTheme.accentText} font-semibold`}
              >
                View Comparison
              </button>
              <button onClick={() => setCompareIds([])} className="opacity-70 hover:opacity-100">
                Clear
              </button>
            </div>
          </div>
        )}

        {loadingStore ? (
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className={`${activeTheme.surfaceBg} border ${activeTheme.border} h-96 animate-pulse`}
              />
            ))}
          </div>
        ) : products.length === 0 ? (
          <div
            className={`mt-12 ${activeTheme.surfaceBg} ${activeTheme.cardRadiusClass} border ${activeTheme.border} p-12 text-center space-y-3`}
          >
            <p className={`text-xs uppercase tracking-[0.2em] ${activeTheme.accentLabelText}`}>
              Catalog Archive Ready
            </p>
            <p style={{ fontFamily: activeTheme.displayFont }} className={`text-2xl ${activeTheme.pageText}`}>
              No Products Published Yet
            </p>
            <p className={`text-xs ${activeTheme.mutedText} max-w-md mx-auto leading-relaxed`}>
              Upload your product catalog or message us on WhatsApp at 0304 8344478 for custom sourcing.
            </p>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div
            className={`mt-12 ${activeTheme.surfaceBg} border ${activeTheme.border} p-12 text-center space-y-3`}
          >
            <p style={{ fontFamily: activeTheme.displayFont }} className={`text-xl ${activeTheme.pageText}`}>
              No matching pieces found.
            </p>
            <p className={`text-xs ${activeTheme.mutedText}`}>
              Adjust your category or filter criteria to explore the full collection.
            </p>
            <button
              onClick={() => {
                setSelectedCategory('all');
                setSelectedSubcategory('all');
                setSelectedBrand('all');
                setPriceBracket('all');
                setSelectedSize('all');
                setSelectedColor('all');
                setMinRating(0);
                setCollectionFacet('all');
                setSearchQuery('');
                setInStockOnly(false);
                setDiscountOnly(false);
              }}
              className={`px-5 py-2.5 ${activeTheme.ctaBg} ${activeTheme.ctaText} text-xs font-medium`}
            >
              Reset All Filters
            </button>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7">
            {filteredProducts.map((product) => {
              const wishlisted = wishlistIds.includes(product.id);
              const compared = compareIds.includes(product.id);
              return (
                <article
                  key={product.id}
                  className={`${activeTheme.surfaceBg} ${activeTheme.cardRadiusClass} border ${activeTheme.border} flex flex-col justify-between group transition-transform duration-200 hover:-translate-y-0.5 overflow-hidden`}
                >
                  <div>
                    <div
                      onClick={() => openProduct(product)}
                      className={`relative aspect-[4/3] ${activeTheme.surfaceAltBg} overflow-hidden cursor-pointer`}
                    >
                      <img
                        src={product.image_url}
                        alt={product.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    </div>

                    <div className="p-5">
                      <div
                        className={`flex items-center justify-between gap-2 text-[11px] ${activeTheme.mutedText}`}
                      >
                        <span className="uppercase tracking-wider truncate">
                          {product.brand} · {product.subcategory}
                        </span>
                        {product.badge !== 'None' && (
                          <span className={`${activeTheme.accentLabelText} font-semibold shrink-0`}>
                            {product.badge}
                          </span>
                        )}
                      </div>

                      <h3
                        onClick={() => openProduct(product)}
                        className={`font-product text-base font-semibold ${activeTheme.pageText} mt-1.5 cursor-pointer transition-colors line-clamp-1`}
                      >
                        {product.name}
                      </h3>

                      <div className="mt-2.5 flex items-baseline gap-2.5">
                        <span className={`text-sm font-semibold ${activeTheme.pageText} tabular-nums`}>
                          {formatMoney(product.selling_price_pkr, currency, settings)}
                        </span>
                        {product.original_price_pkr > product.selling_price_pkr && (
                          <span className={`text-xs ${activeTheme.mutedText} line-through tabular-nums`}>
                            {formatMoney(product.original_price_pkr, currency, settings)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className={`px-5 pb-5 pt-2 flex items-center gap-1.5 border-t ${activeTheme.border}`}>
                    <button
                      disabled={product.stock <= 0}
                      onClick={() =>
                        addToCart(
                          product,
                          product.sizes[0] || 'Standard',
                          product.colors[0] || 'Signature',
                          false
                        )
                      }
                      className={`flex-1 py-2.5 px-3 ${activeTheme.ctaBg} ${activeTheme.ctaText} ${activeTheme.cardRadiusClass} text-xs font-medium disabled:opacity-40 transition-colors`}
                    >
                      {product.stock > 0 ? copy.addToBag : 'Out of Stock'}
                    </button>
                    <button
                      onClick={() => setQuickViewProduct(product)}
                      aria-label="Quick view"
                      title="Quick View"
                      className={`p-2.5 border ${activeTheme.border} ${activeTheme.pageText} ${activeTheme.cardRadiusClass} hover:border-[#D6AD55] transition-colors`}
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => toggleWishlist(product.id)}
                      aria-label="Save to wishlist"
                      className={`p-2.5 border ${activeTheme.cardRadiusClass} transition-colors ${
                        wishlisted
                          ? `border-[#D6AD55] ${activeTheme.accentLabelText}`
                          : `${activeTheme.border} ${activeTheme.pageText}`
                      }`}
                    >
                      <Heart className={`w-4 h-4 ${wishlisted ? 'fill-[#D6AD55]' : ''}`} />
                    </button>
                    <button
                      onClick={() => toggleCompare(product)}
                      aria-label="Compare product"
                      className={`p-2.5 border ${activeTheme.cardRadiusClass} transition-colors ${
                        compared
                          ? `${activeTheme.ctaBg} ${activeTheme.ctaText} border-transparent`
                          : `${activeTheme.border} ${activeTheme.pageText}`
                      }`}
                    >
                      <Scale className="w-4 h-4" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {[
          {
            enabled: settings.homepage_sections?.new_arrivals !== false && newArrivalProducts.length > 0,
            eyebrow: 'Just Landed',
            title: copy.newArrivals,
            facet: 'new',
            items: newArrivalProducts,
          },
          {
            enabled: settings.homepage_sections?.best_sellers !== false && bestSellerProducts.length > 0,
            eyebrow: 'Collector Favorites',
            title: copy.bestSellers,
            facet: 'bestsellers',
            items: bestSellerProducts,
          },
          {
            enabled: settings.homepage_sections?.trending !== false && trendingProducts.length > 0,
            eyebrow: 'Most Requested',
            title: 'Trending Products',
            facet: 'trending',
            items: trendingProducts,
          },
          {
            enabled: settings.homepage_sections?.deals !== false && dealProducts.length > 0,
            eyebrow: 'Seasonal Privileges',
            title: copy.deals,
            facet: 'deals',
            items: dealProducts,
          },
        ]
          .filter((sec) => sec.enabled)
          .map((sec) => (
            <div key={sec.facet} className={`mt-14 pt-8 border-t ${activeTheme.border}`}>
              <div className="flex items-end justify-between mb-4 gap-4">
                <div>
                  <p className={`text-xs uppercase tracking-[0.2em] ${activeTheme.accentLabelText}`}>
                    {sec.eyebrow}
                  </p>
                  <h3
                    style={{ fontFamily: activeTheme.displayFont }}
                    className={`text-xl font-semibold ${activeTheme.pageText} mt-0.5`}
                  >
                    {sec.title}
                  </h3>
                </div>
                <button
                  onClick={() => {
                    setSelectedCategory('all');
                    setCollectionFacet(sec.facet);
                    document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className={`text-xs font-medium ${activeTheme.pageText} border-b border-[#D6AD55] pb-0.5`}
                >
                  Filter in Archive
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {sec.items.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => openProduct(p)}
                    className={`${activeTheme.surfaceBg} ${activeTheme.cardRadiusClass} border ${activeTheme.border} p-3 text-left hover:border-[#D6AD55] transition-colors`}
                  >
                    <div className={`aspect-[4/3] ${activeTheme.surfaceAltBg} overflow-hidden mb-2.5`}>
                      <img
                        src={p.image_url}
                        alt={p.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <p className={`text-[10px] uppercase tracking-wider ${activeTheme.mutedText}`}>
                      {p.brand}
                    </p>
                    <p className={`font-product text-xs font-semibold truncate mt-0.5 ${activeTheme.pageText}`}>
                      {p.name}
                    </p>
                    <div className="mt-1 flex items-baseline gap-2 tabular-nums">
                      <span className={`text-xs ${activeTheme.pageText} font-semibold`}>
                        {formatMoney(p.selling_price_pkr, currency, settings)}
                      </span>
                      {p.original_price_pkr > p.selling_price_pkr && (
                        <span className={`text-[11px] ${activeTheme.mutedText} line-through`}>
                          {formatMoney(p.original_price_pkr, currency, settings)}
                        </span>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ))}

        {settings.homepage_sections?.recently_viewed !== false && recentlyViewedProducts.length > 0 && (
          <div className={`mt-14 pt-8 border-t ${activeTheme.border}`}>
            <h3
              style={{ fontFamily: activeTheme.displayFont }}
              className={`text-xl font-semibold ${activeTheme.pageText} mb-4`}
            >
              Recently Viewed
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {recentlyViewedProducts.map((p) => (
                <button
                  key={p.id}
                  onClick={() => openProduct(p)}
                  className={`${activeTheme.surfaceBg} ${activeTheme.cardRadiusClass} border ${activeTheme.border} p-3 text-left flex items-center gap-3 hover:border-[#D6AD55]`}
                >
                  <img
                    src={p.image_url}
                    alt={p.name}
                    referrerPolicy="no-referrer"
                    className="w-14 h-14 object-cover shrink-0"
                  />
                  <div className="min-w-0">
                    <p className={`font-product text-xs font-semibold truncate ${activeTheme.pageText}`}>
                      {p.name}
                    </p>
                    <p className={`text-[11px] ${activeTheme.mutedText} tabular-nums mt-0.5`}>
                      {formatMoney(p.selling_price_pkr, currency, settings)}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {settings.homepage_sections?.recommendations !== false && recommendedProducts.length > 0 && (
          <div className={`mt-14 pt-8 border-t ${activeTheme.border}`}>
            <div className="flex items-center justify-between mb-4">
              <h3
                style={{ fontFamily: activeTheme.displayFont }}
                className={`text-xl font-semibold ${activeTheme.pageText}`}
              >
                Curated For You
              </h3>
              <span className={`text-xs ${activeTheme.accentLabelText}`}>Atelier Recommendations</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {recommendedProducts.map((p) => (
                <button
                  key={p.id}
                  onClick={() => openProduct(p)}
                  className={`${activeTheme.surfaceBg} ${activeTheme.cardRadiusClass} border ${activeTheme.border} p-3 text-left hover:border-[#D6AD55] transition-colors`}
                >
                  <div className={`aspect-[4/3] ${activeTheme.surfaceAltBg} overflow-hidden mb-2.5`}>
                    <img
                      src={p.image_url}
                      alt={p.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <p className={`text-[10px] uppercase tracking-wider ${activeTheme.mutedText}`}>
                    {p.brand}
                  </p>
                  <p className={`font-product text-xs font-semibold truncate mt-0.5 ${activeTheme.pageText}`}>
                    {p.name}
                  </p>
                  <p className={`text-xs ${activeTheme.accentLabelText} font-medium tabular-nums mt-1`}>
                    {formatMoney(p.selling_price_pkr, currency, settings)}
                  </p>
                </button>
              ))}
            </div>
          </div>
        )}

        {settings.homepage_sections?.brands !== false && availableBrands.length > 0 && (
          <div id="brands-directory" className={`mt-14 pt-8 border-t ${activeTheme.border}`}>
            <p className={`text-xs uppercase tracking-[0.2em] ${activeTheme.accentLabelText}`}>
              House Signatures
            </p>
            <h3
              style={{ fontFamily: activeTheme.displayFont }}
              className={`text-xl font-semibold ${activeTheme.pageText} mt-1 mb-4`}
            >
              Maison Brands
            </h3>
            <div className="flex flex-wrap gap-2">
              {availableBrands.map((brand) => (
                <button
                  key={brand}
                  onClick={() => {
                    setSelectedBrand((prev) => (prev === brand ? 'all' : brand));
                    document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className={`px-4 py-2 text-xs font-medium border ${activeTheme.cardRadiusClass} transition-colors ${
                    selectedBrand === brand
                      ? `${activeTheme.ctaBg} ${activeTheme.ctaText} border-transparent`
                      : `${activeTheme.surfaceBg} ${activeTheme.pageText} ${activeTheme.border} hover:border-[#D6AD55]`
                  }`}
                >
                  {brand}
                </button>
              ))}
            </div>
          </div>
        )}

        {settings.homepage_sections?.gallery !== false && (
          <div className={`mt-14 pt-8 border-t ${activeTheme.border}`}>
            <div className="flex items-center justify-between mb-4">
              <div>
                <p className={`text-xs uppercase tracking-[0.2em] ${activeTheme.accentLabelText}`}>
                  @AvenzoLuxe
                </p>
                <h3
                  style={{ fontFamily: activeTheme.displayFont }}
                  className={`text-xl font-semibold ${activeTheme.pageText} mt-0.5`}
                >
                  Editorial Lookbook Gallery
                </h3>
              </div>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {[
                {
                  img: '/src/assets/images/hero_avenzo_editorial_1795877455509.jpg',
                  cap: 'Lahore & Geneva Capsule',
                },
                {
                  img: '/src/assets/images/product_obsidian_audio_1795879473962.jpg',
                  cap: 'Anodized Acoustics',
                },
                {
                  img: '/src/assets/images/product_gold_elixir_1795879474892.jpg',
                  cap: '24K Saffron Ritual',
                },
                {
                  img: '/src/assets/images/product_travertine_candle_1795879474811.jpg',
                  cap: 'Travertine Sanctuary',
                },
              ].map((item) => (
                <div
                  key={item.cap}
                  className={`${activeTheme.surfaceBg} ${activeTheme.cardRadiusClass} border ${activeTheme.border} overflow-hidden`}
                >
                  <div className="aspect-[4/3] overflow-hidden">
                    <img
                      src={item.img}
                      alt={item.cap}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <p className={`px-3 py-2 text-[11px] font-medium ${activeTheme.mutedText}`}>{item.cap}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {(settings.homepage_sections?.benefits !== false ||
        settings.homepage_sections?.reviews !== false) && (
        <section
          className={`${activeTheme.darkBandBg} ${activeTheme.darkBandText} border-t ${activeTheme.border}`}
        >
          <div className="max-w-[1400px] mx-auto px-5 sm:px-8 py-14 space-y-10">
            {settings.homepage_sections?.benefits !== false && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 border-b border-white/10 pb-10 text-xs">
                <div className="space-y-2">
                  <ShieldCheck className="w-5 h-5 text-[#D6AD55]" />
                  <h3 className="font-semibold text-sm">Verified Provenance</h3>
                  <p className="text-white/70 leading-relaxed">
                    Every timepiece, leather piece, and parfum is sourced via documented atelier agreements.
                  </p>
                </div>
                <div className="space-y-2">
                  <Truck className="w-5 h-5 text-[#D6AD55]" />
                  <h3 className="font-semibold text-sm">Insured Nationwide Delivery</h3>
                  <p className="text-white/70 leading-relaxed">
                    Reliable courier dispatch across Pakistan with Cash on Delivery and direct WhatsApp ordering.
                  </p>
                </div>
                <div className="space-y-2">
                  <Sparkles className="w-5 h-5 text-[#D6AD55]" />
                  <h3 className="font-semibold text-sm">Signature Lacquer Presentation</h3>
                  <p className="text-white/70 leading-relaxed">
                    Delivered in matte black and gold presentation coffrets with optional concierge gifting notes.
                  </p>
                </div>
                <div className="space-y-2">
                  <MessageCircle className="w-5 h-5 text-[#D6AD55]" />
                  <h3 className="font-semibold text-sm">Direct WhatsApp Desk</h3>
                  <p className="text-white/70 leading-relaxed">
                    Instant sizing, availability, and Cash on Delivery order support on 0304 8344478.
                  </p>
                </div>
              </div>
            )}

            {settings.homepage_sections?.reviews !== false && (
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-[#D6AD55]">
                  Verified Client Impressions
                </p>
                <div className="mt-5 grid grid-cols-1 md:grid-cols-3 gap-6">
                  {reviews.slice(0, 3).map((r) => (
                    <div
                      key={r.id}
                      className={`${activeTheme.darkBandCardBg} ${activeTheme.cardRadiusClass} border border-white/10 p-6 text-xs space-y-3`}
                    >
                      <div className="flex items-center justify-between text-[#D6AD55]">
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Star className="w-3.5 h-3.5 fill-[#D6AD55]" /> {r.rating}.0
                        </span>
                        <span className="text-white/50 truncate max-w-[160px]">{r.product_name}</span>
                      </div>
                      <p className="text-white/90 leading-relaxed">"{r.comment}"</p>
                      <p className="text-white/60 font-medium">{r.author_name}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      <footer
        className={`${activeTheme.footerBg} border-t ${activeTheme.border} text-xs ${activeTheme.mutedText}`}
      >
        <div className="max-w-[1400px] mx-auto px-5 sm:px-8 py-12 grid grid-cols-1 md:grid-cols-4 gap-8">
          <div className="space-y-3">
            <BrandMark inverted={activeTheme.isDark} />
            <p className="leading-relaxed">
              Beyond Luxury. Beyond Style. Flagship luxury e-commerce destination serving clients across Pakistan in PKR.
            </p>
            <a
              href={`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(
                'Assalam-o-Alaikum AVENZO LUXE Concierge'
              )}`}
              target="_blank"
              rel="noreferrer"
              className={`inline-flex items-center gap-2 px-3.5 py-2 border ${activeTheme.border} ${activeTheme.pageText} font-medium`}
            >
              <MessageCircle className="w-3.5 h-3.5 text-emerald-700" /> WhatsApp Concierge (0304 8344478)
            </a>
          </div>

          <div className="space-y-2">
            <h4 className={`font-semibold ${activeTheme.pageText} uppercase tracking-wider text-[11px]`}>
              Maison & Support
            </h4>
            <ul className="space-y-1.5">
              <li>
                <button onClick={() => setInfoPage('about')} className="hover:opacity-100">
                  About Us
                </button>
              </li>
              <li>
                <button onClick={() => setInfoPage('contact')} className="hover:opacity-100">
                  Contact Concierge
                </button>
              </li>
              <li>
                <button onClick={() => setInfoPage('help')} className="hover:opacity-100">
                  Help Center & FAQ
                </button>
              </li>
              <li>
                <button onClick={() => setInfoPage('track')} className="hover:opacity-100">
                  Track My Order
                </button>
              </li>
              <li>
                <button onClick={() => setInfoPage('mobile')} className="hover:opacity-100">
                  Android, iOS & Shared API
                </button>
              </li>
              <li>
                <button onClick={() => setBrandKitOpen(true)} className="hover:opacity-100">
                  Brand & Packaging Kit
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-2">
            <h4 className={`font-semibold ${activeTheme.pageText} uppercase tracking-wider text-[11px]`}>
              Legal & Policies
            </h4>
            <ul className="space-y-1.5">
              <li>
                <button onClick={() => setInfoPage('shipping')} className="hover:opacity-100">
                  Shipping Policy
                </button>
              </li>
              <li>
                <button onClick={() => setInfoPage('returns')} className="hover:opacity-100">
                  Return & Refund Policy
                </button>
              </li>
              <li>
                <button onClick={() => setInfoPage('privacy')} className="hover:opacity-100">
                  Privacy Policy
                </button>
              </li>
              <li>
                <button onClick={() => setInfoPage('terms')} className="hover:opacity-100">
                  Terms & Conditions
                </button>
              </li>
              <li>
                <button onClick={() => setInfoPage('cookies')} className="hover:opacity-100">
                  Cookie Policy
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <h4 className={`font-semibold ${activeTheme.pageText} uppercase tracking-wider text-[11px]`}>
              Private Dispatch List
            </h4>
            <p>Receive private invitations for numbered horology releases and seasonal edits.</p>
            <form onSubmit={handleNewsletter} className="flex gap-2">
              <input
                required
                type="email"
                value={newsletterEmail}
                onChange={(e) => setNewsletterEmail(e.target.value)}
                placeholder="Email address"
                className={`flex-1 border px-3 py-2 focus:outline-none ${selectInputClass}`}
              />
              <button
                type="submit"
                className={`px-4 py-2 ${activeTheme.ctaBg} ${activeTheme.ctaText} font-medium`}
              >
                Join
              </button>
            </form>
            {newsletterMsg && <p className="text-emerald-600">{newsletterMsg}</p>}
          </div>
        </div>
        <div
          className={`border-t ${activeTheme.border} px-5 sm:px-8 py-4 max-w-[1400px] mx-auto flex flex-wrap items-center justify-between gap-4 text-[11px]`}
        >
          <span>© 2026 AVENZO LUXE. All rights reserved.</span>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => setStyleGalleryOpen(true)}
              className={`hover:opacity-100 inline-flex items-center gap-1.5 underline ${activeTheme.accentLabelText}`}
            >
              Daily Style #{activeTheme.index + 1}/20 · {activeTheme.name}
            </button>

            {showAdminButton && (
              <button
                type="button"
                onClick={() => {
                  if (isPrivilegedStaff && authToken) {
                    setViewMode('admin');
                  } else {
                    setAuthOpen(true);
                  }
                }}
                className={`${activeTheme.pageText} underline font-medium`}
              >
                Admin Dashboard
              </button>
            )}
          </div>
        </div>
      </footer>

      {cookieChoice === 'pending' && (
        <div className="fixed bottom-5 left-5 z-30 max-w-xs bg-white border border-black/15 shadow-lg p-3.5 text-[11px] text-[#242424] hidden sm:block">
          <p className="leading-relaxed">
            AVENZO LUXE uses essential session preferences and optional analytics.{' '}
            <button onClick={() => setInfoPage('cookies')} className="underline text-[#101010]">
              Cookie Policy
            </button>
          </p>
          <div className="mt-2.5 flex items-center gap-2">
            <button
              onClick={() => setCookieChoice('essential')}
              className="px-2.5 py-1 border border-black/20 text-[#101010] hover:bg-[#F7F4ED]"
            >
              Essential Only
            </button>
            <button
              onClick={() => setCookieChoice('all')}
              className="px-2.5 py-1 bg-[#101010] text-white hover:bg-[#242424]"
            >
              Accept All
            </button>
          </div>
        </div>
      )}

      <a
        href={`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(
          'Assalam-o-Alaikum AVENZO LUXE, I would like assistance with an order.'
        )}`}
        target="_blank"
        rel="noreferrer"
        aria-label="Chat with AVENZO LUXE on WhatsApp"
        className="fixed bottom-5 right-5 z-40 px-4 py-3 bg-[#101010] text-white border border-[#D6AD55]/50 shadow-xl inline-flex items-center gap-2 text-xs font-medium hover:bg-[#242424] transition-colors"
      >
        <MessageCircle className="w-4 h-4 text-[#D6AD55]" />
        <span>WhatsApp Desk</span>
      </a>

      <ProductDetailModal
        product={selectedProduct}
        allProducts={products}
        currency={currency}
        settings={settings}
        isWishlisted={selectedProduct ? wishlistIds.includes(selectedProduct.id) : false}
        isCompared={selectedProduct ? compareIds.includes(selectedProduct.id) : false}
        canSeeSupplierSku={canSeeSupplierSku}
        authToken={authToken}
        userEmail={user?.email}
        onClose={() => setSelectedProduct(null)}
        onAddToCart={addToCart}
        onToggleWishlist={toggleWishlist}
        onToggleCompare={toggleCompare}
        onSelectProduct={openProduct}
      />

      {quickViewProduct && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setQuickViewProduct(null)}
        >
          <div
            className="w-full max-w-2xl bg-white border border-black/10 shadow-2xl grid grid-cols-1 sm:grid-cols-2 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#F7F4ED] aspect-square overflow-hidden">
              <img
                src={quickViewProduct.image_url}
                alt={quickViewProduct.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-6 flex flex-col justify-between space-y-4">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[11px] uppercase tracking-widest text-[#9E7823] font-semibold">
                    {quickViewProduct.brand} · Quick View
                  </p>
                  <button
                    onClick={() => setQuickViewProduct(null)}
                    aria-label="Close quick view"
                    className="p-1 text-[#242424] hover:text-[#101010]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <h3 className="font-display text-xl font-semibold text-[#101010]">
                  {quickViewProduct.name}
                </h3>
                <div className="flex items-baseline gap-2.5 tabular-nums">
                  <span className="text-base font-semibold text-[#101010]">
                    {formatMoney(quickViewProduct.selling_price_pkr, currency, settings)}
                  </span>
                  {quickViewProduct.original_price_pkr > quickViewProduct.selling_price_pkr && (
                    <span className="text-xs text-[#242424]/45 line-through">
                      {formatMoney(quickViewProduct.original_price_pkr, currency, settings)}
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#242424]/80 leading-relaxed line-clamp-3">
                  {quickViewProduct.description}
                </p>
                <p className="text-[11px] text-[#242424]/70">
                  Status:{' '}
                  {quickViewProduct.stock > 0
                    ? `${quickViewProduct.stock} available`
                    : 'Out of Stock'}{' '}
                  · Sizes: {quickViewProduct.sizes.join(', ')}
                </p>
                {canSeeSupplierSku &&
                  (quickViewProduct as Product & { supplier_sku?: string }).supplier_sku && (
                    <p className="text-[11px] font-mono text-[#9E7823]">
                      Original Code:{' '}
                      {(quickViewProduct as Product & { supplier_sku?: string }).supplier_sku}
                    </p>
                  )}
              </div>
              <div className="space-y-2">
                <button
                  disabled={quickViewProduct.stock <= 0}
                  onClick={() => {
                    addToCart(
                      quickViewProduct,
                      quickViewProduct.sizes[0] || 'Standard',
                      quickViewProduct.colors[0] || 'Signature',
                      false
                    );
                    setQuickViewProduct(null);
                  }}
                  className="w-full py-2.5 bg-[#101010] text-white text-xs font-semibold hover:bg-[#242424] disabled:opacity-40"
                >
                  {quickViewProduct.stock > 0 ? copy.addToBag : 'Out of Stock'}
                </button>
                <button
                  onClick={() => {
                    const target = quickViewProduct;
                    setQuickViewProduct(null);
                    openProduct(target);
                  }}
                  className="w-full py-2.5 border border-black/15 text-xs font-medium text-[#101010] hover:border-[#101010]"
                >
                  View Full Details & Specs
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <CartCheckoutDrawer
        open={cartOpen}
        items={cart}
        savedForLater={savedForLater}
        currency={currency}
        country={country}
        settings={settings}
        user={user}
        authToken={authToken}
        onClose={() => setCartOpen(false)}
        onUpdateQty={updateCartQty}
        onRemoveItem={(idx) => setCart((prev) => prev.filter((_, i) => i !== idx))}
        onSaveForLater={saveCartItemForLater}
        onMoveToBag={moveSavedItemToBag}
        onRemoveSaved={(idx) => setSavedForLater((prev) => prev.filter((_, i) => i !== idx))}
        onClearCart={() => setCart([])}
        onOrderCreated={(order) => {
          setTrackedOrderCode(order.order_code);
          loadStorefront();
          refreshUserProfile();
        }}
      />

      <AuthModal
        open={authOpen}
        user={user}
        authToken={authToken}
        currency={currency}
        settings={settings}
        onClose={() => setAuthOpen(false)}
        onAuthenticated={(token, nextUser) => {
          setAuthToken(token);
          setUser(nextUser);
          if (nextUser.role === 'super_admin' || nextUser.role === 'staff') {
            setAuthOpen(false);
            setViewMode('admin');
          }
        }}
        onLoggedOut={() => {
          setAuthToken(null);
          setUser(null);
          setViewMode('storefront');
        }}
        onOpenAdminDashboard={() => setViewMode('admin')}
      />

      <AiConciergeDrawer
        open={aiOpen}
        user={user}
        authToken={authToken}
        currency={currency}
        country={country}
        onClose={() => setAiOpen(false)}
      />

      <TrackAndPoliciesModal
        activePage={infoPage}
        initialOrderCode={trackedOrderCode}
        currency={currency}
        settings={settings}
        onClose={() => setInfoPage(null)}
      />

      {wishlistOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/60"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white text-[#101010] h-full flex flex-col p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-black/10 pb-4">
              <h2 className="font-display text-xl font-semibold">
                Saved Wishlist ({wishlistProducts.length})
              </h2>
              <button onClick={() => setWishlistOpen(false)} className="p-2 hover:bg-[#F7F4ED]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto py-4 space-y-4">
              {wishlistProducts.length === 0 ? (
                <p className="text-xs text-[#242424]/70">No items saved yet.</p>
              ) : (
                wishlistProducts.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center gap-3 border-b border-black/10 pb-3 text-xs"
                  >
                    <img
                      src={p.image_url}
                      alt={p.name}
                      referrerPolicy="no-referrer"
                      className="w-16 h-16 object-cover"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold truncate">{p.name}</p>
                      <p className="text-[#242424]/70 tabular-nums mt-0.5">
                        {formatMoney(p.selling_price_pkr, currency, settings)}
                      </p>
                      <div className="mt-2 flex gap-2">
                        <button
                          onClick={() => {
                            addToCart(
                              p,
                              p.sizes[0] || 'Standard',
                              p.colors[0] || 'Signature',
                              false
                            );
                            setWishlistOpen(false);
                          }}
                          className="px-3 py-1 bg-[#101010] text-white"
                        >
                          Move to Bag
                        </button>
                        <button
                          onClick={() => toggleWishlist(p.id)}
                          className="text-[#242424]/60 hover:text-red-700"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {compareOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white text-[#101010] border border-black/10 max-w-4xl w-full p-6 shadow-2xl overflow-x-auto">
            <div className="flex items-center justify-between border-b border-black/10 pb-4 mb-4">
              <h2 className="font-display text-xl font-semibold">Piece Comparison</h2>
              <button onClick={() => setCompareOpen(false)} className="p-2 hover:bg-[#F7F4ED]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-black/10">
                  <th className="py-2 pr-4 font-semibold">Attribute</th>
                  {compareProducts.map((p) => (
                    <th key={p.id} className="py-2 px-3 font-display text-sm">
                      {p.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-black/10">
                <tr>
                  <td className="py-2.5 pr-4 text-[#242424]/70">Brand</td>
                  {compareProducts.map((p) => (
                    <td key={p.id} className="py-2.5 px-3 font-medium">
                      {p.brand}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 text-[#242424]/70">Price</td>
                  {compareProducts.map((p) => (
                    <td key={p.id} className="py-2.5 px-3 font-semibold tabular-nums">
                      {formatMoney(p.selling_price_pkr, currency, settings)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 text-[#242424]/70">Availability</td>
                  {compareProducts.map((p) => (
                    <td key={p.id} className="py-2.5 px-3 tabular-nums">
                      {p.stock > 0 ? `${p.stock} in stock` : 'Out of Stock'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 text-[#242424]/70">Weight</td>
                  {compareProducts.map((p) => (
                    <td key={p.id} className="py-2.5 px-3 tabular-nums">
                      {p.weight_kg} kg
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 text-[#242424]/70">Rating</td>
                  {compareProducts.map((p) => (
                    <td key={p.id} className="py-2.5 px-3 tabular-nums">
                      {p.rating_avg} / 5.0
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {styleGalleryOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          onClick={() => setStyleGalleryOpen(false)}
        >
          <div
            className="bg-white text-[#101010] border border-black/15 max-w-4xl w-full p-6 shadow-2xl space-y-4 my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-black/10 pb-3">
              <div>
                <p className="text-[11px] uppercase tracking-[0.2em] text-[#9E7823] font-semibold">
                  20 Daily Rotating Storefront Themes
                </p>
                <h2 className="font-display text-xl font-semibold">
                  Preview All 20 Daily Homepage Styles (Today is Day {dailyThemeIdx + 1})
                </h2>
              </div>
              <button onClick={() => setStyleGalleryOpen(false)} className="p-2 hover:bg-[#F7F4ED]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#242424]/75">
              Homepage updates automatically every 24 hours (
              {settings.homepage_theme_mode === 'manual'
                ? 'Manual pin active in Admin'
                : 'Auto Daily mode active'}
              ). Admin Dashboard stays strictly in Black, Gold & White.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 max-h-[60vh] overflow-y-auto pr-1">
              {HOMEPAGE_THEMES.map((theme) => {
                const isActive = activeTheme.index === theme.index;
                const isToday = dailyThemeIdx === theme.index;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() => {
                      setPreviewThemeIdx(theme.index);
                      setStyleGalleryOpen(false);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className={`p-3 text-left border transition-colors ${
                      isActive
                        ? 'border-[#101010] ring-2 ring-[#D6AD55] bg-[#F7F4ED]'
                        : 'border-black/15 bg-white hover:border-[#101010]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 mb-1.5">
                      <span className="font-mono-tabular text-[10px] font-semibold text-[#9E7823]">
                        Day {theme.index + 1} {isToday ? '· Today' : ''}
                      </span>
                      <span className="flex items-center gap-1">
                        <span
                          className="w-2.5 h-2.5 border border-black/20"
                          style={{ backgroundColor: theme.swatchPrimary }}
                        />
                        <span
                          className="w-2.5 h-2.5 border border-black/20"
                          style={{ backgroundColor: theme.swatchSurface }}
                        />
                        <span
                          className="w-2.5 h-2.5 border border-black/20"
                          style={{ backgroundColor: theme.swatchAccent }}
                        />
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-[#101010] truncate">{theme.name}</p>
                    <p className="text-[11px] text-[#242424]/65 truncate">{theme.subtitle}</p>
                  </button>
                );
              })}
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-black/10 text-xs">
              <button
                type="button"
                onClick={() => {
                  setPreviewThemeIdx(null);
                  setStyleGalleryOpen(false);
                }}
                className="px-4 py-2 border border-black/20 hover:border-[#101010]"
              >
                Reset to Scheduled Mode
              </button>
              <span className="text-[#242424]/65">
                Currently showing: #{activeTheme.index + 1} {activeTheme.name}
              </span>
            </div>
          </div>
        </div>
      )}

      <OfflineIndicator />
      <BrandKitModal open={brandKitOpen} onClose={() => setBrandKitOpen(false)} />
    </div>
  );
}
import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bot,
  Boxes,
  Check,
  CheckCircle2,
  DatabaseBackup,
  Download,
  Edit3,
  Globe,
  LayoutDashboard,
  Lock,
  MessageSquare,
  Palette,
  Plus,
  Printer,
  Shield,
  ShoppingBag,
  Sparkles,
  Store,
  Tag,
  Trash2,
  Truck,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type {
  AdminApproval,
  AiLog,
  AuditLog,
  BackupRecord,
  Category,
  ConversionStats,
  CountryCode,
  Coupon,
  CurrencyCode,
  CustomerSummary,
  DashboardKPIs,
  LanguageCode,
  Order,
  OrderStatus,
  Product,
  Seller,
  SiteSettings,
  StaffMember,
  Supplier,
  SupplierOrderRecord,
  SupportTicket,
  UserProfile,
} from '../shared/types';
import { BrandMark } from './BrandMark';
import { COUNTRIES, CURRENCIES, LANGUAGES, formatMoney } from '../utils/currency';
import { HOMEPAGE_THEMES, getDailyThemeIndex } from '../utils/homepageThemes';

type ProductWithSupplierSku = Product & { supplier_sku?: string };

interface AdminDashboardProps {
  user: UserProfile;
  authToken: string;
  currency: CurrencyCode;
  onExitAdmin: () => void;
  onOpenAiHub: () => void;
  onSettingsUpdated: () => void;
}

type AdminSection =
  | 'overview'
  | 'products'
  | 'categories'
  | 'orders'
  | 'customers'
  | 'suppliers'
  | 'marketplace'
  | 'coupons'
  | 'support'
  | 'governance'
  | 'design'
  | 'security';

const COURIER_PARTNER_OPTIONS = [
  'TCS Priority',
  'Leopards Courier',
  'M&P Logistics',
  'Pakistan Post',
  'DHL Express Worldwide',
  'FedEx International',
  'UPS Worldwide',
];

const PAYMENT_STATUS_OPTIONS = ['Pending', 'Authorized', 'Paid', 'Failed', 'Refunded'];

const ORDER_STATUSES: OrderStatus[] = [
  'New',
  'Under Verification',
  'Confirmed',
  'Supplier Processing',
  'Packed',
  'Dispatched',
  'Out for Delivery',
  'Delivered',
  'On Hold',
  'Cancelled',
  'Delivery Failed',
  'Return Requested',
  'Returned',
  'Refunded',
];

const DEFAULT_FALLBACK_SETTINGS = {
  announcement_text: 'Insured courier delivery across Pakistan with Cash on Delivery · WhatsApp 0304 8344478',
  announcement_visible: true,
  hero_kicker: 'MAISON COLLECTION · SOLAR',
  hero_headline: 'BEYOND LUXURY. BEYOND STYLE.',
  hero_subheadline: 'Architectural timepieces, full-grain Italian leather, and rare oud formulations curated exclusively for collectors across Pakistan.',
  hero_cta_label: 'EXPLORE THE COLLECTION',
  hero_image_url: '/src/assets/images/hero_avenzo_editorial_1795877455509.jpg',
  pk_standard_delivery_pkr: 650,
  pk_free_shipping_threshold_pkr: 25000,
  monthly_operating_expense_pkr: 145000,
  active_countries: ['PK', 'AE', 'GB', 'US', 'SA'] as CountryCode[],
  enabled_languages: LANGUAGES.map((l) => l.code) as LanguageCode[],
  currency_rates_from_pkr: {
    PKR: 1,
    USD: 0.0036,
    AED: 0.0132,
    GBP: 0.0028,
    SAR: 0.0135,
    EUR: 0.0033,
  } as Record<CurrencyCode, number>,
  maintenance_mode: false,
  homepage_theme_mode: 'auto_daily' as const,
  homepage_theme_index: 0,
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
  payment_gateways: [
    { id: 'cod', name: 'Cash on Delivery (COD)', region: 'Pakistan', mode: 'Active Manual' },
    { id: 'bank', name: 'Bank Transfer / IBFT', region: 'Pakistan', mode: 'Active Manual' },
  ],
  courier_partners: [
    { id: 'tcs', name: 'TCS Priority', region: 'Pakistan', mode: 'Manual AWB' },
    { id: 'leopards', name: 'Leopards Courier', region: 'Pakistan', mode: 'Manual AWB' },
  ],
} as unknown as SiteSettings;

const DEFAULT_FALLBACK_KPIS = {
  totalSalesPkr: 0,
  todaysSalesPkr: 0,
  estimatedProfitPkr: 0,
  totalOrders: 0,
  todaysOrders: 0,
  pendingOrders: 0,
  deliveredOrders: 0,
  lowStockProducts: 0,
  monthlyExpensePkr: 145000,
} as unknown as DashboardKPIs;

async function safeAdminFetch<T = Record<string, unknown>>(
  path: string,
  init: RequestInit = {}
): Promise<{ ok: boolean; status: number; data: T | null; error?: string }> {
  try {
    const res = await fetch(path, init);
    const text = await res.text();
    let parsed: (T & { error?: string; message?: string }) | null = null;
    if (text && text.trim().length > 0) {
      try {
        parsed = JSON.parse(text) as T & { error?: string; message?: string };
      } catch {
        parsed = null;
      }
    }
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        data: parsed,
        error: parsed?.error || parsed?.message || `Request failed (${res.status})`,
      };
    }
    return { ok: true, status: res.status, data: parsed };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}

export function AdminDashboard({
  user,
  authToken,
  currency,
  onExitAdmin,
  onOpenAiHub,
  onSettingsUpdated,
}: AdminDashboardProps) {
  const [section, setSection] = useState<AdminSection>('overview');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [kpis, setKpis] = useState<DashboardKPIs | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [products, setProducts] = useState<ProductWithSupplierSku[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [sellers, setSellers] = useState<Seller[]>([]);
  const [approvals, setApprovals] = useState<AdminApproval[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [aiLogs, setAiLogs] = useState<AiLog[]>([]);
  const [backupLogs, setBackupLogs] = useState<BackupRecord[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [settings, setSettings] = useState<SiteSettings | null>(null);
  const [categorySales, setCategorySales] = useState<Array<{ category: string; revenuePkr: number; units: number }>>([]);
  const [productHistory, setProductHistory] = useState<AuditLog[]>([]);
  const [customers, setCustomers] = useState<CustomerSummary[]>([]);
  const [supplierOrders, setSupplierOrders] = useState<SupplierOrderRecord[]>([]);
  const [conversionStats, setConversionStats] = useState<ConversionStats | null>(null);
  const [orderEdits, setOrderEdits] = useState<
    Record<
      number,
      {
        order_status: OrderStatus;
        courier_name: string;
        tracking_number: string;
        payment_status: string;
        estimated_delivery: string;
        note: string;
      }
    >
  >({});

  // Supplier PO Form
  const [poSupplierId, setPoSupplierId] = useState<number>(1);
  const [poItemsSummary, setPoItemsSummary] = useState('');
  const [poCostPkr, setPoCostPkr] = useState('45000');

  // Integrity Check
  const [integrityResult, setIntegrityResult] = useState<{
    status: string;
    checkedAt: string;
    counts?: Record<string, number>;
  } | null>(null);

  // New / Edit Product
  const [newSku, setNewSku] = useState('');
  const [newSupplierSku, setNewSupplierSku] = useState('');
  const [newName, setNewName] = useState('');
  const [newBrand, setNewBrand] = useState('AVENZO ATELIER');
  const [newCat, setNewCat] = useState('watches');
  const [newPrice, setNewPrice] = useState('45000');
  const [newCost, setNewCost] = useState('26000');
  const [newStock, setNewStock] = useState('10');
  const [newDesc, setNewDesc] = useState('');
  const [newImageUrl, setNewImageUrl] = useState('');
  const [newGalleryUrls, setNewGalleryUrls] = useState('');
  const [newReturnInfo, setNewReturnInfo] = useState('14-day unused return & exchange policy');
  const [newVideoUrl, setNewVideoUrl] = useState('');
  const [newAffiliateUrl, setNewAffiliateUrl] = useState('');
  const [newAffiliatePartner, setNewAffiliatePartner] = useState('');
  const [aiDrafting, setAiDrafting] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductWithSupplierSku | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editSizesStr, setEditSizesStr] = useState('');
  const [editColorsStr, setEditColorsStr] = useState('');
  const [editGalleryStr, setEditGalleryStr] = useState('');
  const [editVariantsJson, setEditVariantsJson] = useState('[]');

  // New & Edit Category
  const [catName, setCatName] = useState('');
  const [catSubs, setCatSubs] = useState('Signature, Limited');
  const [editingCategoryId, setEditingCategoryId] = useState<number | null>(null);
  const [editCatName, setEditCatName] = useState('');
  const [editCatSubs, setEditCatSubs] = useState('');

  // New Coupon
  const [cpCode, setCpCode] = useState('');
  const [cpType, setCpType] = useState<'percent' | 'fixed_pkr'>('percent');
  const [cpVal, setCpVal] = useState('15');
  const [cpMin, setCpMin] = useState('25000');

  // Ticket Reply & Staff Creation
  const [ticketReplies, setTicketReplies] = useState<Record<number, string>>({});
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPass, setStaffPass] = useState('');

  // Bulk CSV Import (supports 5,000+ rows via file upload without UI lag)
  const [csvText, setCsvText] = useState(
    'SKU,Name,Brand,Category,SellingPricePKR,WholesaleCostPKR,Stock,Status,ImageURL,Subcategory,Description,OriginalPricePKR\nAVZ-CSV-101,Milano Silk Pocket Square,AVENZO MILANO,men,12500,6200,20,Active,,Signature,"Hand-rolled Italian silk square.",15000'
  );
  const [largeCsvFile, setLargeCsvFile] = useState<{ name: string; text: string; rows: number } | null>(null);
  const [csvImporting, setCsvImporting] = useState(false);
  const [csvPreset, setCsvPreset] = useState<'standard' | 'markaz'>('standard');
  const [csvProfitMarkupPkr, setCsvProfitMarkupPkr] = useState('0');
  const [csvDeliveryFeePkr, setCsvDeliveryFeePkr] = useState('0');
  const [csvSupplierName, setCsvSupplierName] = useState('');
  const [confirmClearCatalog, setConfirmClearCatalog] = useState(false);

  // New Supplier Form
  const [supCompany, setSupCompany] = useState('');
  const [supCountry, setSupCountry] = useState('Pakistan');
  const [supEmail, setSupEmail] = useState('');
  const [supTerms, setSupTerms] = useState('Net 15');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      if (authToken.startsWith('local-session-')) {
        setKpis(DEFAULT_FALLBACK_KPIS);
        setSettings(DEFAULT_FALLBACK_SETTINGS);
        setCategories([
          { id: 1, name: 'Watches', slug: 'watches', subcategories: ['Signature', 'Limited'], is_visible: true } as unknown as Category,
          { id: 2, name: 'Bags', slug: 'bags', subcategories: ['Totes', 'Crossbody'], is_visible: true } as unknown as Category,
          { id: 3, name: 'Perfumes', slug: 'perfumes', subcategories: ['Oud', 'Extrait'], is_visible: true } as unknown as Category,
          { id: 4, name: 'Women', slug: 'women', subcategories: ['Couture', 'Ready-to-Wear'], is_visible: true } as unknown as Category,
          { id: 5, name: 'Men', slug: 'men', subcategories: ['Tailoring', 'Essentials'], is_visible: true } as unknown as Category,
        ]);
        setNotice('Preview / local session active: showing executive console without live /api backend.');
        return;
      }

      const res = await safeAdminFetch<{
        kpis?: DashboardKPIs;
        orders?: Order[];
        products?: ProductWithSupplierSku[];
        categories?: Category[];
        suppliers?: Supplier[];
        sellers?: Seller[];
        approvals?: AdminApproval[];
        auditLogs?: AuditLog[];
        aiLogs?: AiLog[];
        backupLogs?: BackupRecord[];
        coupons?: Coupon[];
        tickets?: SupportTicket[];
        staff?: StaffMember[];
        settings?: SiteSettings;
        categorySales?: Array<{ category: string; revenuePkr: number; units: number }>;
        productHistory?: AuditLog[];
        customers?: CustomerSummary[];
        supplierOrders?: SupplierOrderRecord[];
        conversionStats?: ConversionStats;
      }>('/api/admin/overview', {
        headers: { Authorization: `Bearer ${authToken}` },
      });

      if (res.ok && res.data) {
        const data = res.data;
        setKpis(data.kpis || DEFAULT_FALLBACK_KPIS);
        const loadedOrders: Order[] = data.orders || [];
        setOrders(loadedOrders);
        setOrderEdits(
          Object.fromEntries(
            loadedOrders.map((o) => [
              o.id,
              {
                order_status: o.order_status,
                courier_name: o.courier_name,
                tracking_number: o.tracking_number,
                payment_status: o.payment_status,
                estimated_delivery: o.estimated_delivery,
                note: '',
              },
            ])
          )
        );
        setProducts(data.products || []);
        setCategories(data.categories || []);
        const loadedSuppliers: Supplier[] = data.suppliers || [];
        setSuppliers(loadedSuppliers);
        if (loadedSuppliers.length > 0) {
          setPoSupplierId((prev) => (loadedSuppliers.some((s) => s.id === prev) ? prev : loadedSuppliers[0].id));
        }
        setSellers(data.sellers || []);
        setApprovals(data.approvals || []);
        setAuditLogs(data.auditLogs || []);
        setAiLogs(data.aiLogs || []);
        setBackupLogs(data.backupLogs || []);
        setCoupons(data.coupons || []);
        setTickets(data.tickets || []);
        setStaff(data.staff || []);
        setSettings(data.settings || DEFAULT_FALLBACK_SETTINGS);
        setCategorySales(data.categorySales || []);
        setProductHistory(data.productHistory || []);
        setCustomers(data.customers || []);
        setSupplierOrders(data.supplierOrders || []);
        setConversionStats(data.conversionStats || null);
      } else {
        setKpis(DEFAULT_FALLBACK_KPIS);
        setSettings(DEFAULT_FALLBACK_SETTINGS);
        setNotice(res.error || 'Failed to load live admin API — running in standalone preview mode.');
      }
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  async function generateAiProductDraft() {
    if (!newName.trim()) {
      setNotice('Enter a product name first so the AI Product Assistant can draft copy.');
      return;
    }
    setAiDrafting(true);
    try {
      const res = await safeAdminFetch<{ reply?: string }>('/api/ai/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({
          assistantRole: 'product',
          prompt: `Write a concise 2-sentence luxury product description and 4 SEO keywords for "${newName}" in category "${newCat}".`,
        }),
      });
      if (res.ok && res.data?.reply) {
        setNewDesc(res.data.reply);
        setNotice('AI draft generated. Please review before publishing.');
      } else {
        setNotice(res.error || 'AI Assistant unavailable.');
      }
    } finally {
      setAiDrafting(false);
    }
  }

  function downloadCsvTemplate() {
    const sample = [
      'SKU,Name,Brand,Category,SellingPricePKR,WholesaleCostPKR,Stock,Status,ImageURL,Subcategory,Description,OriginalPricePKR,AffiliateURL,AffiliatePartner,GalleryURLs,ReturnPolicy,Sizes,Colors',
      'AVZ-BULK-001,"Signature Leather Loafers",AVENZO MILANO,shoes,34500,21000,25,Active,/src/assets/images/product_obsidian_footwear_1795877457871.jpg,Formal,"Full-grain calfskin loafers.",39000,,,/src/assets/images/product_obsidian_footwear_1795877457871.jpg|/src/assets/images/product_atelier_bag_1795877457019.jpg,"14-day unworn return & size exchange","40|41|42|43","Obsidian|Espresso"',
      'AVZ-BULK-002,"Imperial Saffron Eau de Parfum",AVENZO OUD,perfumes,28000,15000,40,Active,/src/assets/images/product_royal_oud_parfum_1795877456772.jpg,Extrait,"Long-wearing ambergris & saffron.",32000,https://daraz.pk/,Daraz Affiliate,/src/assets/images/product_royal_oud_parfum_1795877456772.jpg|/src/assets/images/product_gold_elixir_1795879474892.jpg,"7-day sealed cellophane return only","50ml|100ml","Amber Crystal"',
    ].join('\n');
    const blob = new Blob([sample], { type: 'text/csv;charset=utf-8' });
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href;
    a.download = 'avenzo_5000_bulk_import_template.csv';
    a.click();
    URL.revokeObjectURL(href);
  }

  function downloadMarkazTemplate() {
    const sample = [
      'SKU,Name,Brand,Category,SellingPricePKR,WholesaleCostPKR,Stock,Status,ImageURL,Subcategory,Description,OriginalPricePKR,AffiliateURL,AffiliatePartner,GalleryURLs,ReturnPolicy,Sizes,Colors',
      'MKZ-1001,"Embroidered Festive Velvet Suit 3-Pc",MARKAZ ATELIER,women,2890,1800,35,Active,/src/assets/images/product_silk_couture_1795877458507.jpg,Festive Couture,"Complete 3-piece stitched velvet suit with organza dupatta sourced from Markaz supplier catalog.",3600,,Markaz Verified Luxury Partner,/src/assets/images/product_silk_couture_1795877458507.jpg|/src/assets/images/product_atelier_bag_1795877457019.jpg,"7-day Markaz & AVENZO quality exchange policy","S|M|L|XL","Emerald|Maroon|Obsidian"',
      'MKZ-1002,"Men Italian Formal Calfskin Derby",MARKAZ FOOTWEAR,shoes,4590,3500,20,Active,/src/assets/images/product_obsidian_footwear_1795877457871.jpg,Formal,"Cushioned insole formal leather shoes with breathable lining.",5400,,Markaz Verified Luxury Partner,/src/assets/images/product_obsidian_footwear_1795877457871.jpg|/src/assets/images/product_mens_overcoat_1795880259922.jpg,"7-day unworn size exchange policy","40|41|42|43|44","Jet Black|Tan Brown"',
    ].join('\n');
    const blob = new Blob([sample], { type: 'text/csv;charset=utf-8' });
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href;
    a.download = 'markaz_5000_plus_1000_profit_template.csv';
    a.click();
    URL.revokeObjectURL(href);
  }

  async function importCsvBatch(e: React.FormEvent) {
    e.preventDefault();
    const rawText = largeCsvFile ? largeCsvFile.text : csvText;
    const allLines = rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (allLines.length < 2) {
      setNotice('Include a header row and at least one product row.');
      return;
    }

    const profitMarkupPkr = Math.max(0, Math.round(Number(csvProfitMarkupPkr || 0)));
    const deliveryChargePkr = Math.max(0, Math.round(Number(csvDeliveryFeePkr || 0)));

    setCsvImporting(true);
    try {
      const header = allLines[0];
      const dataLines = allLines.slice(1);
      const chunkSize = 1000;
      let totalImported = 0;
      let totalSkipped = 0;

      for (let offset = 0; offset < dataLines.length; offset += chunkSize) {
        const chunkPayload = [header, ...dataLines.slice(offset, offset + chunkSize)].join('\n');
        const res = await safeAdminFetch<{ imported?: number; skipped?: number }>('/api/admin/products/import-csv', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
          body: JSON.stringify({
            csvText: chunkPayload,
            profitMarkupPkr,
            deliveryChargePkr,
            supplierName: csvSupplierName.trim() || undefined,
          }),
        });
        if (!res.ok) {
          setNotice(res.error || `CSV import stopped at row ${offset + 1}.`);
          return;
        }
        totalImported += Number(res.data?.imported || 0);
        totalSkipped += Number(res.data?.skipped || 0);
      }

      const markupSummary =
        profitMarkupPkr > 0 || deliveryChargePkr > 0
          ? ` (Applied +PKR ${profitMarkupPkr.toLocaleString()} profit & +PKR ${deliveryChargePkr.toLocaleString()} delivery per SKU)`
          : '';
      setNotice(`Bulk import finished: ${totalImported.toLocaleString()} imported/updated, ${totalSkipped.toLocaleString()} skipped.${markupSummary}`);
      setLargeCsvFile(null);
      loadOverview();
      onSettingsUpdated();
    } finally {
      setCsvImporting(false);
    }
  }

  async function saveOrderFulfillment(orderId: number) {
    setNotice('');
    const draft = orderEdits[orderId];
    if (!draft) return;
    const res = await safeAdminFetch<{ requiresDualApproval?: boolean; message?: string; order?: Order }>(`/api/admin/orders/${orderId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        order_status: draft.order_status,
        courier_name: draft.courier_name,
        tracking_number: draft.tracking_number,
        payment_status: draft.payment_status,
        estimated_delivery: draft.estimated_delivery,
        note: draft.note,
      }),
    });
    if (!res.ok) {
      setNotice(res.error || 'Failed to update order.');
      return;
    }
    if (res.data?.requiresDualApproval) {
      setNotice(res.data.message || 'Dual approval required.');
    } else {
      setNotice(`Order ${res.data?.order?.order_code || orderId} updated (${draft.order_status} · ${draft.courier_name}).`);
    }
    loadOverview();
  }

  async function adjustProduct(productId: number, stock: number, price: number, status?: Product['status']) {
    const res = await safeAdminFetch(`/api/admin/products/${productId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ stock, selling_price_pkr: price, status }),
    });
    if (res.ok) {
      setNotice('Product updated.');
      loadOverview();
      onSettingsUpdated();
    }
  }

  async function deleteProduct(productId: number, sku: string) {
    const res = await safeAdminFetch(`/api/admin/products/${productId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (res.ok) {
      setNotice(`Removed product ${sku}.`);
      loadOverview();
      onSettingsUpdated();
    } else {
      setNotice(res.error || 'Could not remove product.');
    }
  }

  async function clearAllProducts() {
    const res = await safeAdminFetch<{ removedCount?: number }>('/api/admin/products', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (res.ok) {
      setConfirmClearCatalog(false);
      setNotice(`Removed all ${Number(res.data?.removedCount || 0)} products from storefront.`);
      loadOverview();
      onSettingsUpdated();
    } else {
      setNotice(res.error || 'Could not clear catalog.');
    }
  }

  async function createProduct(e: React.FormEvent) {
    e.preventDefault();
    const res = await safeAdminFetch<{ product?: ProductWithSupplierSku }>('/api/admin/products', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        sku: newSku,
        supplier_sku: newSupplierSku.trim().toUpperCase(),
        name: newName,
        brand: newBrand,
        category_slug: newCat,
        description: newDesc,
        image_url: newImageUrl,
        gallery_urls: newGalleryUrls,
        return_info: newReturnInfo,
        video_url: newVideoUrl,
        affiliate_url: newAffiliateUrl,
        affiliate_partner: newAffiliatePartner,
        selling_price_pkr: Number(newPrice),
        wholesale_cost_pkr: Number(newCost),
        stock: Number(newStock),
      }),
    });
    if (!res.ok || !res.data?.product) {
      setNotice(res.error || 'Could not create product.');
      return;
    }
    setNewSku('');
    setNewSupplierSku('');
    setNewName('');
    setNewDesc('');
    setNewImageUrl('');
    setNewGalleryUrls('');
    setNewReturnInfo('14-day unused return & exchange policy');
    setNewVideoUrl('');
    setNewAffiliateUrl('');
    setNewAffiliatePartner('');
    setNotice(`Created SKU ${res.data.product.sku}${res.data.product.supplier_sku ? ` (Orig: ${res.data.product.supplier_sku})` : ''}.`);
    loadOverview();
    onSettingsUpdated();
  }

  async function moderateSeller(sellerId: number, status: 'Approved' | 'Suspended') {
    const res = await safeAdminFetch(`/api/admin/sellers/${sellerId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      setNotice(`Seller status updated to ${status}.`);
      loadOverview();
    }
  }

  async function toggleCategoryVisibility(cat: Category) {
    await safeAdminFetch(`/api/admin/categories/${cat.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ is_visible: !cat.is_visible }),
    });
    loadOverview();
    onSettingsUpdated();
  }

  async function createCategory(e: React.FormEvent) {
    e.preventDefault();
    const res = await safeAdminFetch('/api/admin/categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({
        name: catName,
        subcategories: catSubs.split(',').map((s) => s.trim()).filter(Boolean),
      }),
    });
    if (!res.ok) {
      setNotice(res.error || 'Could not add category.');
      return;
    }
    setCatName('');
    setNotice('New category published.');
    loadOverview();
    onSettingsUpdated();
  }

  async function saveEditedCategory(catId: number) {
    const res = await safeAdminFetch(`/api/admin/categories/${catId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({
        name: editCatName.trim(),
        subcategories: editCatSubs.split(',').map((s) => s.trim()).filter(Boolean),
      }),
    });
    if (!res.ok) {
      setNotice(res.error || 'Could not update category.');
      return;
    }
    setEditingCategoryId(null);
    setNotice('Category updated.');
    loadOverview();
    onSettingsUpdated();
  }

  async function saveEditedProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!editingProduct || savingEdit) return;
    let parsedVariants = editingProduct.variants || [];
    try {
      const candidate = JSON.parse(editVariantsJson || '[]');
      if (Array.isArray(candidate)) parsedVariants = candidate;
    } catch {
      setNotice('Invalid Variant Pricing/Stock JSON format.');
      return;
    }

    const cleanSupplierSku = String(editingProduct.supplier_sku || '').trim().toUpperCase();
    setSavingEdit(true);
    try {
      const res = await safeAdminFetch<{ product?: ProductWithSupplierSku }>(`/api/admin/products/${editingProduct.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({
          ...editingProduct,
          sku: String(editingProduct.sku || '').trim().toUpperCase(),
          supplier_sku: cleanSupplierSku,
          sizes: editSizesStr.split(',').map((s) => s.trim()).filter(Boolean),
          colors: editColorsStr.split(',').map((s) => s.trim()).filter(Boolean),
          gallery: editGalleryStr.split(/[\n,|]+/).map((s) => s.trim()).filter(Boolean),
          variants: parsedVariants,
        }),
      });
      if (!res.ok) {
        setNotice(res.error || 'Could not save product changes.');
        return;
      }
      const savedOrig = res.data?.product?.supplier_sku || cleanSupplierSku || 'none';
      setNotice(`Updated SKU ${res.data?.product?.sku || editingProduct.sku} · Original Code: ${savedOrig}.`);
      setEditingProduct(null);
      await loadOverview();
      onSettingsUpdated();
    } finally {
      setSavingEdit(false);
    }
  }

  async function createCoupon(e: React.FormEvent) {
    e.preventDefault();
    const res = await safeAdminFetch('/api/admin/coupons', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({
        code: cpCode,
        discount_type: cpType,
        value: Number(cpVal),
        min_order_pkr: Number(cpMin),
      }),
    });
    if (!res.ok) {
      setNotice(res.error || 'Could not create coupon.');
      return;
    }
    setCpCode('');
    setNotice('Promo coupon saved.');
    loadOverview();
  }

  async function toggleCoupon(code: string, is_active: boolean) {
    await safeAdminFetch(`/api/admin/coupons/${encodeURIComponent(code)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({ is_active }),
    });
    loadOverview();
  }

  async function replyTicket(id: number, status: 'Replied' | 'Closed') {
    const admin_reply = ticketReplies[id] ?? '';
    await safeAdminFetch(`/api/admin/tickets/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({ status, admin_reply }),
    });
    setNotice(`Support ticket #${id} marked ${status}.`);
    loadOverview();
  }

  async function createStaff(e: React.FormEvent) {
    e.preventDefault();
    const res = await safeAdminFetch('/api/admin/staff', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({ full_name: staffName, email: staffEmail, password: staffPass }),
    });
    if (!res.ok) {
      setNotice(res.error || 'Could not create staff user.');
      return;
    }
    setStaffName('');
    setStaffEmail('');
    setStaffPass('');
    setNotice('Staff account created.');
    loadOverview();
  }

  async function toggleStaff(id: number, is_active: boolean) {
    const res = await safeAdminFetch(`/api/admin/staff/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({ is_active }),
    });
    if (res.ok) loadOverview();
  }

  async function createSupplier(e: React.FormEvent) {
    e.preventDefault();
    const res = await safeAdminFetch('/api/admin/suppliers', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        company_name: supCompany,
        country: supCountry,
        email: supEmail,
        payment_terms: supTerms,
        integration_type: 'authorized_manual_csv',
      }),
    });
    if (res.ok) {
      setSupCompany('');
      setSupEmail('');
      setNotice('Supplier added with Authorized Manual CSV verification.');
      loadOverview();
    }
  }

  async function decideApproval(id: number, decision: 'Approved' | 'Rejected') {
    setNotice('');
    const res = await safeAdminFetch(`/api/admin/approvals/${id}/decide`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ decision }),
    });
    if (!res.ok) {
      setNotice(res.error || 'Decision could not be recorded.');
      return;
    }
    setNotice(`Dual-owner request #${id} ${decision.toLowerCase()}.`);
    loadOverview();
    onSettingsUpdated();
  }

  async function saveDesignSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!settings) return;
    const res = await safeAdminFetch('/api/admin/settings', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify(settings),
    });
    if (res.ok) {
      setNotice('Storefront design, gateway readiness & international settings saved.');
      loadOverview();
      onSettingsUpdated();
    }
  }

  async function downloadProtected(url: string, filename: string) {
    try {
      const res = await fetch(url, { headers: { Authorization: `Bearer ${authToken}` } });
      if (!res.ok) return;
      const blob = await res.blob();
      const href = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = href;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(href);
      loadOverview();
    } catch {
      setNotice('Download unavailable in static preview mode.');
    }
  }

  async function createSupplierPo(e: React.FormEvent) {
    e.preventDefault();
    const res = await safeAdminFetch<{ po_code?: string }>('/api/admin/suppliers/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({
        supplier_id: poSupplierId,
        items_summary: poItemsSummary,
        total_cost_pkr: Number(poCostPkr),
      }),
    });
    if (!res.ok) {
      setNotice(res.error || 'Could not create supplier PO.');
      return;
    }
    setPoItemsSummary('');
    setNotice(`Purchase order ${res.data?.po_code || ''} logged for supplier fulfillment.`);
    loadOverview();
  }

  async function updateSupplierPo(id: number, payment_status: string, fulfillment_status: string) {
    const res = await safeAdminFetch(`/api/admin/suppliers/orders/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({ payment_status, fulfillment_status }),
    });
    if (res.ok) {
      setNotice('Supplier purchase order status updated.');
      loadOverview();
    }
  }

  async function verifyBackupIntegrity() {
    setNotice('');
    const res = await safeAdminFetch<{ status?: string; checkedAt?: string; counts?: Record<string, number> }>('/api/admin/backup/verify', {
      method: 'POST',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (!res.ok || !res.data) {
      setNotice(res.error || 'Backup verification unavailable in preview mode.');
      return;
    }
    setIntegrityResult({
      status: res.data.status || 'Verified',
      checkedAt: res.data.checkedAt || new Date().toISOString(),
      counts: res.data.counts,
    });
    setNotice(`Database integrity test passed: ${res.data.status || 'Verified'}`);
    loadOverview();
  }

  const navItems: Array<{ id: AdminSection; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'overview', label: 'Executive Overview', icon: LayoutDashboard },
    { id: 'products', label: 'Products, CSV & AI', icon: Boxes },
    { id: 'categories', label: 'Categories', icon: ShoppingBag },
    { id: 'orders', label: 'Orders, Courier & POD', icon: Truck },
    { id: 'customers', label: 'Customers, Pay & Reports', icon: UserCheck },
    { id: 'suppliers', label: 'Suppliers, POs & Margins', icon: Users },
    { id: 'marketplace', label: 'Seller Marketplace', icon: Store },
    { id: 'coupons', label: 'Promo Coupons', icon: Tag },
    { id: 'support', label: 'Tickets & Staff RBAC', icon: MessageSquare },
    { id: 'governance', label: 'Dual-Owner Approvals', icon: Shield },
    { id: 'design', label: 'Design, Rates & Global', icon: Palette },
    { id: 'security', label: 'Security, Audit & Backups', icon: DatabaseBackup },
  ];

  const pendingProducts = products.filter((p) => p.status === 'Pending Approval');

  return (
    <div className="min-h-screen bg-[#F7F4ED] text-[#101010] flex flex-col lg:flex-row">
      <aside className="w-full lg:w-64 bg-[#101010] text-white shrink-0 flex flex-col justify-between border-r border-white/10">
        <div>
          <div className="p-6 border-b border-white/10">
            <BrandMark inverted compact />
            <p className="text-[11px] text-[#D6AD55] mt-2 tracking-wider uppercase">
              {user.owner_slot === 'owner_1'
                ? 'Super Admin · Owner 1'
                : user.owner_slot === 'owner_2'
                ? 'Super Admin · Owner 2'
                : 'Executive Console'}
            </p>
          </div>

          <nav className="p-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setSection(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-xs font-medium transition-colors text-left ${
                    active
                      ? 'bg-[#D6AD55] text-[#101010] font-semibold'
                      : 'text-white/75 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-white/10 space-y-2">
          <button
            onClick={onOpenAiHub}
            className="w-full py-2.5 px-3 bg-white/10 hover:bg-white/20 text-white text-xs font-medium flex items-center justify-center gap-2"
          >
            <Bot className="w-4 h-4 text-[#D6AD55]" /> AI Executive Hub
          </button>
          <button
            onClick={onExitAdmin}
            className="w-full py-2.5 px-3 border border-white/20 hover:bg-white/10 text-white text-xs font-medium flex items-center justify-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" /> Return to Storefront
          </button>
        </div>
      </aside>

      <main className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-black/10 px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs text-[#242424]">
            <span>AVENZO LUXE Console</span>
            <span className="mx-2">/</span>
            <span className="font-semibold text-[#101010]">
              {navItems.find((n) => n.id === section)?.label}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={() => downloadProtected('/api/admin/export/products.csv', 'avenzo_luxe_products.csv')}
              className="px-3.5 py-2 border border-black/15 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#F7F4ED] whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
            <button
              onClick={() => downloadProtected('/api/admin/export/products.xls', 'avenzo_luxe_products.xls')}
              className="px-3.5 py-2 border border-black/15 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#F7F4ED] whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-[#9E7823]" /> Export Excel (.xls)
            </button>
            <button
              onClick={() => downloadProtected('/api/admin/backup/snapshot.json', 'avenzo_luxe_backup.json')}
              className="px-3.5 py-2 bg-[#101010] text-white text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#242424] whitespace-nowrap"
            >
              <DatabaseBackup className="w-3.5 h-3.5 text-[#D6AD55]" /> Backup Snapshot
            </button>
          </div>
        </header>

        <div className="p-6 lg:p-8 space-y-6 flex-1 overflow-y-auto">
          {notice && (
            <div className="bg-[#101010] text-white px-4 py-3 text-xs flex items-center justify-between">
              <span>{notice}</span>
              <button onClick={() => setNotice('')} className="text-white/70 hover:text-white">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {loading || !kpis || !settings ? (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-24 bg-white border border-black/10 animate-pulse" />
              ))}
            </div>
          ) : (
            <>
              {section === 'overview' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    {[
                      { label: 'Total Sales', value: formatMoney(kpis.totalSalesPkr, currency, settings) },
                      { label: "Today's Sales", value: formatMoney(kpis.todaysSalesPkr, currency, settings) },
                      { label: 'Estimated Net Profit', value: formatMoney(kpis.estimatedProfitPkr, currency, settings) },
                      { label: 'Total Orders', value: `${kpis.totalOrders} (${kpis.todaysOrders} today)` },
                      { label: 'Pending / Active Orders', value: String(kpis.pendingOrders) },
                      { label: 'Delivered Orders', value: String(kpis.deliveredOrders) },
                      { label: 'Low Stock Alerts', value: `${kpis.lowStockProducts} SKUs` },
                      { label: 'Monthly Expenses', value: formatMoney(kpis.monthlyExpensePkr, currency, settings) },
                    ].map((stat) => (
                      <div key={stat.label} className="bg-white border border-black/10 p-5">
                        <p className="text-xs text-[#242424]/70">{stat.label}</p>
                        <p className="font-mono-tabular text-lg font-semibold text-[#101010] mt-1.5">{stat.value}</p>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="bg-white border border-black/10 p-6">
                      <h3 className="font-display text-lg font-semibold text-[#101010] mb-4">Recent Orders</h3>
                      <div className="divide-y divide-black/10 text-xs">
                        {orders.slice(0, 5).map((o) => (
                          <div key={o.id} className="py-3 flex items-center justify-between gap-4">
                            <div>
                              <span className="font-mono-tabular font-semibold">{o.order_code}</span>
                              <span className="text-[#242424]/70 ml-2">
                                {o.customer_name} · {o.city}
                              </span>
                            </div>
                            <div className="text-right">
                              <span className="font-medium text-[#9E7823]">{o.order_status}</span>
                              <p className="tabular-nums text-[#101010]">{formatMoney(o.total_pkr, currency, settings)}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="bg-white border border-black/10 p-6">
                      <h3 className="font-display text-lg font-semibold text-[#101010] mb-4">Low Stock Watchlist</h3>
                      <div className="divide-y divide-black/10 text-xs">
                        {products
                          .filter((p) => p.stock <= 8)
                          .slice(0, 5)
                          .map((p) => (
                            <div key={p.id} className="py-3 flex items-center justify-between gap-4">
                              <div>
                                <span className="font-mono-tabular text-[#242424]/60 mr-2">{p.sku}</span>
                                <span className="font-medium">{p.name}</span>
                              </div>
                              <span className={`font-mono-tabular font-semibold ${p.stock <= 3 ? 'text-red-700' : 'text-amber-700'}`}>
                                {p.stock} units
                              </span>
                            </div>
                          ))}
                      </div>
                    </div>
                  </div>

                  {/* Category Revenue Visual Analytics */}
                  <div className="bg-white border border-black/10 p-6 space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-lg font-semibold text-[#101010]">Sales Revenue by Category</h3>
                      <span className="text-xs text-[#9E7823]">Live Order Breakdown</span>
                    </div>
                    {categorySales.length === 0 ? (
                      <p className="text-xs text-[#242424]/70">No active category sales recorded yet.</p>
                    ) : (
                      <div className="space-y-3 text-xs">
                        {(() => {
                          const maxRev = Math.max(...categorySales.map((c) => c.revenuePkr), 1);
                          return categorySales.map((cat) => (
                            <div key={cat.category} className="space-y-1">
                              <div className="flex items-center justify-between">
                                <span className="font-semibold uppercase tracking-wider text-[#101010]">
                                  {cat.category} <span className="font-normal text-[#242424]/60">({cat.units} units)</span>
                                </span>
                                <span className="font-mono-tabular font-semibold text-[#101010]">
                                  {formatMoney(cat.revenuePkr, currency, settings)}
                                </span>
                              </div>
                              <div className="h-2.5 bg-[#F7F4ED] w-full overflow-hidden">
                                <div
                                  className="h-full bg-[#D6AD55]"
                                  style={{ width: `${Math.max(4, Math.round((cat.revenuePkr / maxRev) * 100))}%` }}
                                />
                              </div>
                            </div>
                          ));
                        })()}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {section === 'products' && (
                <div className="space-y-6">
                  <form onSubmit={createProduct} className="bg-white border border-black/10 p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h3 className="font-display text-lg font-semibold flex items-center gap-2">
                        <Plus className="w-4 h-4 text-[#D6AD55]" /> Add Catalog Product (with AI Copywriter)
                      </h3>
                      <button
                        type="button"
                        disabled={aiDrafting}
                        onClick={generateAiProductDraft}
                        className="px-3.5 py-1.5 bg-[#F7F4ED] border border-[#D6AD55] text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#D6AD55]/20"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-[#9E7823]" />
                        {aiDrafting ? 'Drafting Copy...' : 'AI Draft Description'}
                      </button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-7 gap-3 text-xs">
                      <input
                        required
                        value={newSku}
                        onChange={(e) => setNewSku(e.target.value)}
                        placeholder="Store SKU (AVENZOLUXE0005)"
                        className="border border-black/15 px-3 py-2 font-mono-tabular"
                      />
                      <input
                        value={newSupplierSku}
                        onChange={(e) => setNewSupplierSku(e.target.value)}
                        placeholder="Original Code (Admin Only)"
                        className="border border-[#D6AD55]/60 bg-[#F7F4ED]/50 px-3 py-2 font-mono-tabular"
                      />
                      <input
                        required
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        placeholder="Product Name"
                        className="border border-black/15 px-3 py-2 md:col-span-2"
                      />
                      <select
                        value={newCat}
                        onChange={(e) => setNewCat(e.target.value)}
                        className="border border-black/15 px-3 py-2 bg-white"
                      >
                        {categories.map((c) => (
                          <option key={c.slug} value={c.slug}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                      <input
                        required
                        type="number"
                        value={newPrice}
                        onChange={(e) => setNewPrice(e.target.value)}
                        placeholder="Price PKR"
                        className="border border-black/15 px-3 py-2 tabular-nums"
                      />
                      <input
                        required
                        type="number"
                        value={newStock}
                        onChange={(e) => setNewStock(e.target.value)}
                        placeholder="Stock"
                        className="border border-black/15 px-3 py-2 tabular-nums"
                      />
                    </div>
                    <textarea
                      rows={2}
                      value={newDesc}
                      onChange={(e) => setNewDesc(e.target.value)}
                      placeholder="Product editorial description (use AI Draft above and review before publishing)"
                      className="w-full border border-black/15 p-3 text-xs"
                    />
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      <input
                        value={newImageUrl}
                        onChange={(e) => setNewImageUrl(e.target.value)}
                        placeholder="Primary Image URL (https://... or /src/assets/images/...)"
                        className="border border-black/15 px-3 py-2"
                      />
                      <input
                        value={newReturnInfo}
                        onChange={(e) => setNewReturnInfo(e.target.value)}
                        placeholder="Product Return Policy (e.g. 14-day unused return & exchange)"
                        className="border border-black/15 px-3 py-2"
                      />
                    </div>
                    <textarea
                      rows={2}
                      value={newGalleryUrls}
                      onChange={(e) => setNewGalleryUrls(e.target.value)}
                      placeholder="Additional Gallery Image URLs for multiple product photos (comma or newline separated)"
                      className="w-full border border-black/15 p-3 text-xs font-mono-tabular"
                    />
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <input
                        value={newBrand}
                        onChange={(e) => setNewBrand(e.target.value)}
                        placeholder="Brand"
                        className="border border-black/15 px-3 py-2"
                      />
                      <input
                        type="number"
                        value={newCost}
                        onChange={(e) => setNewCost(e.target.value)}
                        placeholder="Wholesale Cost PKR"
                        className="border border-black/15 px-3 py-2 tabular-nums"
                      />
                      <input
                        value={newVideoUrl}
                        onChange={(e) => setNewVideoUrl(e.target.value)}
                        placeholder="Optional Product Video URL"
                        className="border border-black/15 px-3 py-2 flex-1 min-w-[180px]"
                      />
                      <input
                        value={newAffiliatePartner}
                        onChange={(e) => setNewAffiliatePartner(e.target.value)}
                        placeholder="Affiliate Partner (e.g. Daraz)"
                        className="border border-black/15 px-3 py-2"
                      />
                      <input
                        value={newAffiliateUrl}
                        onChange={(e) => setNewAffiliateUrl(e.target.value)}
                        placeholder="Optional Affiliate URL (https://...)"
                        className="border border-black/15 px-3 py-2 flex-1 min-w-[200px]"
                      />
                      <button type="submit" className="px-5 py-2 bg-[#101010] text-white font-medium hover:bg-[#242424]">
                        Publish SKU
                      </button>
                    </div>
                  </form>

                  {/* Bulk CSV / Excel TSV Import (with Markaz +1,000 Profit & Delivery Engine) */}
                  <form onSubmit={importCsvBatch} className="bg-white border border-black/10 p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h3 className="font-display text-lg font-semibold flex items-center gap-2">
                        <Upload className="w-4 h-4 text-[#D6AD55]" /> Bulk CSV / Excel & Markaz Product Import (5,000+ SKUs Ready)
                      </h3>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={downloadMarkazTemplate}
                          className="px-3 py-1.5 border border-[#D6AD55] bg-[#F7F4ED] text-[#101010] text-xs font-semibold hover:bg-[#D6AD55]/25"
                        >
                          Markaz +1,000 Profit Template (.CSV)
                        </button>
                        <button
                          type="button"
                          onClick={downloadCsvTemplate}
                          className="px-3 py-1.5 border border-black/15 text-xs font-medium hover:bg-[#F7F4ED]"
                        >
                          Standard Template (.CSV)
                        </button>
                        <label className="px-3 py-1.5 bg-[#101010] text-white text-xs font-medium cursor-pointer hover:bg-[#242424]">
                          Upload .CSV / .TSV File
                          <input
                            type="file"
                            accept=".csv,.tsv,.txt"
                            className="sr-only"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              file.text().then((txt) => {
                                const rowCount = Math.max(0, txt.split(/\r?\n/).filter((l) => l.trim()).length - 1);
                                if (rowCount > 100) {
                                  setLargeCsvFile({ name: file.name, text: txt, rows: rowCount });
                                  setNotice(`Loaded "${file.name}" (${rowCount.toLocaleString()} rows) ready for chunked transactional import.`);
                                } else {
                                  setLargeCsvFile(null);
                                  setCsvText(txt);
                                  setNotice(`Loaded "${file.name}" (${rowCount} rows) into import preview.`);
                                }
                              });
                            }}
                          />
                        </label>
                      </div>
                    </div>

                    <div className="bg-[#F7F4ED] border border-black/10 p-4 space-y-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#101010]">Import Mode & Automated Profit Calculator</span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setCsvPreset('standard');
                              setCsvProfitMarkupPkr('0');
                              setCsvDeliveryFeePkr('0');
                              setCsvSupplierName('');
                            }}
                            className={`px-3 py-1 border ${
                              csvPreset === 'standard'
                                ? 'bg-[#101010] text-white border-[#101010]'
                                : 'bg-white text-[#242424] border-black/15'
                            }`}
                          >
                            Standard CSV Prices
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCsvPreset('markaz');
                              setCsvProfitMarkupPkr('1000');
                              setCsvDeliveryFeePkr('90');
                              setCsvSupplierName('Markaz Verified Luxury Partner');
                            }}
                            className={`px-3 py-1 border font-semibold ${
                              csvPreset === 'markaz'
                                ? 'bg-[#D6AD55] text-[#101010] border-[#D6AD55]'
                                : 'bg-white text-[#242424] border-black/15'
                            }`}
                          >
                            Markaz Reseller (+PKR 1,000 Profit)
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] font-medium mb-1">Your Profit Markup / Item (PKR)</label>
                          <input
                            type="number"
                            min={0}
                            value={csvProfitMarkupPkr}
                            onChange={(e) => setCsvProfitMarkupPkr(e.target.value)}
                            className="w-full bg-white border border-black/15 px-3 py-1.5 tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium mb-1">Supplier Delivery Add-On / Item (PKR)</label>
                          <input
                            type="number"
                            min={0}
                            value={csvDeliveryFeePkr}
                            onChange={(e) => setCsvDeliveryFeePkr(e.target.value)}
                            className="w-full bg-white border border-black/15 px-3 py-1.5 tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium mb-1">Link Supplier Directory Record</label>
                          <input
                            value={csvSupplierName}
                            onChange={(e) => setCsvSupplierName(e.target.value)}
                            placeholder="e.g. Markaz Verified Luxury Partner"
                            className="w-full bg-white border border-black/15 px-3 py-1.5"
                          />
                        </div>
                      </div>
                      <p className="text-[11px] text-[#242424]/80">
                        {Number(csvProfitMarkupPkr || 0) > 0 || Number(csvDeliveryFeePkr || 0) > 0
                          ? `Active Pricing Rule: Selling Price = WholesaleCostPKR + PKR ${Number(
                              csvProfitMarkupPkr || 0
                            ).toLocaleString()} Profit + PKR ${Number(
                              csvDeliveryFeePkr || 0
                            ).toLocaleString()} Delivery. All sizes, colors, gallery photos & return policies import automatically.`
                          : 'Using SellingPricePKR column directly from your uploaded CSV. Set Profit Markup above (e.g. 1000) to auto-compute reseller prices from WholesaleCostPKR.'}
                      </p>
                    </div>

                    <p className="text-xs text-[#242424]/70">
                      Upload an authorized Markaz, Daraz Seller Center, or supplier catalog export (CSV/TSV up to 5,000+ rows). Supports full details including `GalleryURLs`, `ReturnPolicy`, `Sizes` (`S|M|L`), and `Colors` (`Obsidian|Emerald`).
                    </p>
                    {largeCsvFile ? (
                      <div className="bg-[#F7F4ED] border border-[#D6AD55] p-3.5 text-xs flex items-center justify-between gap-3">
                        <span>
                          File queued: <strong>{largeCsvFile.name}</strong> ({largeCsvFile.rows.toLocaleString()} product rows — will auto-import in 1,000-row batches)
                        </span>
                        <button
                          type="button"
                          onClick={() => setLargeCsvFile(null)}
                          className="text-red-700 underline"
                        >
                          Clear File
                        </button>
                      </div>
                    ) : (
                      <textarea
                        rows={3}
                        value={csvText}
                        onChange={(e) => setCsvText(e.target.value)}
                        className="w-full border border-black/15 p-3 text-xs font-mono-tabular"
                      />
                    )}
                    <button
                      type="submit"
                      disabled={csvImporting}
                      className="px-5 py-2 bg-[#D6AD55] text-[#101010] text-xs font-semibold hover:bg-[#C29940] disabled:opacity-50"
                    >
                      {csvImporting ? 'Importing Batches...' : 'Import CSV / Markaz Batch'}
                    </button>
                  </form>

                  <div className="bg-white border border-black/10 overflow-x-auto">
                    <div className="px-4 py-3 border-b border-black/10 flex flex-wrap items-center justify-between gap-3 bg-[#F7F4ED]/60 text-xs">
                      <span className="font-semibold text-[#101010]">
                        Catalog Inventory ({products.length.toLocaleString()} {products.length === 1 ? 'Product' : 'Products'})
                      </span>
                      {products.length > 0 && (
                        <div className="flex items-center gap-2">
                          {confirmClearCatalog ? (
                            <>
                              <span className="text-red-700 font-medium">Remove all {products.length} products?</span>
                              <button
                                type="button"
                                onClick={clearAllProducts}
                                className="px-3 py-1 bg-red-700 text-white font-semibold hover:bg-red-800"
                              >
                                Confirm Remove All
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmClearCatalog(false)}
                                className="px-2.5 py-1 border border-black/15 hover:bg-white"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmClearCatalog(true)}
                              className="px-3 py-1 border border-red-700/40 text-red-700 hover:bg-red-700 hover:text-white inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Clear All Products
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#F7F4ED] border-b border-black/10 text-[#242424]">
                        <tr>
                          <th className="p-3.5 font-semibold">SKU & Original Code</th>
                          <th className="p-3.5 font-semibold">Product</th>
                          <th className="p-3.5 font-semibold">Category</th>
                          <th className="p-3.5 font-semibold text-right">Price (PKR)</th>
                          <th className="p-3.5 font-semibold text-right">Cost (PKR)</th>
                          <th className="p-3.5 font-semibold text-right">Stock</th>
                          <th className="p-3.5 font-semibold">Status</th>
                          <th className="p-3.5 font-semibold text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-black/10">
                        {products.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="p-8 text-center text-[#242424]/70">
                              No products in catalog. Use the Add New Product form or Markaz/CSV Bulk Importer above to add products.
                            </td>
                          </tr>
                        ) : (
                          products.map((p) => (
                            <tr key={p.id} className="hover:bg-[#F7F4ED]/60">
                              <td className="p-3.5 font-mono-tabular">
                                <div>{p.sku}</div>
                                {p.supplier_sku && (
                                  <div className="text-[10px] text-[#9E7823] mt-0.5">Orig: {p.supplier_sku}</div>
                                )}
                              </td>
                              <td className="p-3.5 font-medium">{p.name}</td>
                              <td className="p-3.5 text-[#242424]/70">{p.category_slug}</td>
                              <td className="p-3.5 text-right tabular-nums">{p.selling_price_pkr.toLocaleString()}</td>
                              <td className="p-3.5 text-right tabular-nums text-[#242424]/70">{p.wholesale_cost_pkr.toLocaleString()}</td>
                              <td className="p-3.5 text-right font-mono-tabular">{p.stock}</td>
                              <td className="p-3.5">{p.status}</td>
                              <td className="p-3.5 text-right space-x-2 whitespace-nowrap">
                                <button
                                  onClick={() => {
                                    setEditingProduct({ ...p, supplier_sku: p.supplier_sku || '' });
                                    setEditSizesStr(p.sizes.join(', '));
                                    setEditColorsStr(p.colors.join(', '));
                                    setEditGalleryStr((p.gallery || [p.image_url]).join('\n'));
                                    setEditVariantsJson(JSON.stringify(p.variants || [], null, 2));
                                  }}
                                  className="px-2.5 py-1 border border-black/15 hover:border-[#101010] inline-flex items-center gap-1"
                                >
                                  <Edit3 className="w-3 h-3" /> Edit
                                </button>
                                <button
                                  onClick={() => adjustProduct(p.id, p.stock + 5, p.selling_price_pkr)}
                                  className="px-2.5 py-1 border border-black/15 hover:bg-[#101010] hover:text-white"
                                >
                                  +5 Stock
                                </button>
                                <button
                                  onClick={() => deleteProduct(p.id, p.sku)}
                                  className="px-2.5 py-1 border border-red-700/30 text-red-700 hover:bg-red-700 hover:text-white inline-flex items-center gap-1"
                                  aria-label={`Delete ${p.sku}`}
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* Product History & Edit Audit Log */}
                  <div className="bg-white border border-black/10 p-6 space-y-3">
                    <h3 className="font-display text-lg font-semibold text-[#101010]">Product Catalog History & Audit Trail</h3>
                    {productHistory.length === 0 ? (
                      <p className="text-xs text-[#242424]/70">No recent product modifications logged.</p>
                    ) : (
                      <div className="divide-y divide-black/10 text-xs max-h-60 overflow-y-auto">
                        {productHistory.map((h) => (
                          <div key={h.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <span className="font-semibold text-[#101010]">{h.action}</span>
                              <span className="font-mono-tabular text-[#9E7823] mx-2">{h.target}</span>
                              <span className="text-[#242424]/80">{h.details}</span>
                            </div>
                            <span className="text-[#242424]/60 font-mono-tabular">
                              {h.actor_email} · {h.created_at}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {section === 'categories' && (
                <div className="space-y-6">
                  <form onSubmit={createCategory} className="bg-white border border-black/10 p-6 flex flex-wrap gap-3 text-xs items-end">
                    <div className="flex-1 min-w-[180px]">
                      <label className="block font-medium mb-1">New Category Name</label>
                      <input required value={catName} onChange={(e) => setCatName(e.target.value)} placeholder="e.g. Fine Jewelry" className="w-full border border-black/15 px-3 py-2" />
                    </div>
                    <div className="flex-1 min-w-[220px]">
                      <label className="block font-medium mb-1">Subcategories (comma-separated)</label>
                      <input value={catSubs} onChange={(e) => setCatSubs(e.target.value)} className="w-full border border-black/15 px-3 py-2" />
                    </div>
                    <button type="submit" className="px-5 py-2 bg-[#101010] text-white font-medium hover:bg-[#242424]">
                      Add Category
                    </button>
                  </form>

                  <div className="bg-white border border-black/10 divide-y divide-black/10">
                    {categories.map((cat) => (
                      <div key={cat.id} className="p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
                        {editingCategoryId === cat.id ? (
                          <div className="flex-1 flex flex-wrap items-center gap-2">
                            <input
                              value={editCatName}
                              onChange={(e) => setEditCatName(e.target.value)}
                              placeholder="Category name"
                              className="border border-black/15 px-3 py-1.5 min-w-[160px]"
                            />
                            <input
                              value={editCatSubs}
                              onChange={(e) => setEditCatSubs(e.target.value)}
                              placeholder="Subcategories (comma-separated)"
                              className="border border-black/15 px-3 py-1.5 flex-1 min-w-[220px]"
                            />
                            <button
                              type="button"
                              onClick={() => saveEditedCategory(cat.id)}
                              className="px-3.5 py-1.5 bg-[#101010] text-white font-medium"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingCategoryId(null)}
                              className="px-3 py-1.5 border border-black/15"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <>
                            <div>
                              <p className="font-semibold text-[#101010]">{cat.name}</p>
                              <p className="text-[#242424]/70 mt-0.5">{cat.subcategories.join(' · ')}</p>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCategoryId(cat.id);
                                  setEditCatName(cat.name);
                                  setEditCatSubs(cat.subcategories.join(', '));
                                }}
                                className="px-3 py-1.5 border border-black/15 hover:border-[#101010] inline-flex items-center gap-1"
                              >
                                <Edit3 className="w-3 h-3" /> Edit
                              </button>
                              <button
                                onClick={() => toggleCategoryVisibility(cat)}
                                className={`px-3.5 py-1.5 border font-medium ${
                                  cat.is_visible ? 'border-emerald-700 text-emerald-700' : 'border-black/20 text-[#242424]/60'
                                }`}
                              >
                                {cat.is_visible ? 'Visible on Storefront' : 'Hidden'}
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {section === 'orders' && (
                <div className="space-y-4">
                  <div className="bg-white border border-black/10 p-4 text-xs text-[#242424]/80 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Manage courier assignment (TCS, Leopards, M&P, Pakistan Post, DHL, FedEx, UPS), AWB tracking numbers, payment verification, partial shipments, and POD notes.
                    </span>
                    <span className="text-[#9E7823] font-semibold">High-value refunds (&gt; PKR 50,000) queue dual-owner approval</span>
                  </div>
                  <div className="space-y-3">
                    {orders.map((ord) => {
                      const draft = orderEdits[ord.id] || {
                        order_status: ord.order_status,
                        courier_name: ord.courier_name,
                        tracking_number: ord.tracking_number,
                        payment_status: ord.payment_status,
                        estimated_delivery: ord.estimated_delivery,
                        note: '',
                      };
                      const updateDraft = (patch: Partial<typeof draft>) =>
                        setOrderEdits((prev) => ({ ...prev, [ord.id]: { ...draft, ...patch } }));

                      return (
                        <div key={ord.id} className="bg-white border border-black/10 p-5 space-y-3 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/10 pb-3">
                            <div>
                              <span className="font-mono-tabular font-semibold text-sm text-[#101010]">{ord.order_code}</span>
                              <span className="ml-2 font-medium text-[#242424]">{ord.customer_name}</span>
                              <span className="ml-2 text-[#242424]/60">
                                {ord.city}, {ord.country} · {ord.delivery_method === 'express' ? 'Express Priority' : 'Standard'}
                              </span>
                            </div>
                            <div className="flex items-center gap-4">
                              <span className={`font-medium ${ord.risk_flag !== 'Normal' ? 'text-amber-700' : 'text-emerald-700'}`}>
                                Fraud: {ord.risk_flag}
                              </span>
                              <span className="font-mono-tabular font-semibold text-sm text-[#101010]">
                                {formatMoney(ord.total_pkr, currency, settings)}
                              </span>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                            <div>
                              <label className="block text-[11px] text-[#242424]/65 mb-1">Order Status</label>
                              <select
                                value={draft.order_status}
                                onChange={(e) => updateDraft({ order_status: e.target.value as OrderStatus })}
                                className="w-full border border-black/15 px-2.5 py-1.5 bg-white"
                              >
                                {ORDER_STATUSES.map((s) => (
                                  <option key={s} value={s}>
                                    {s}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="block text-[11px] text-[#242424]/65 mb-1">Payment ({ord.payment_method})</label>
                              <select
                                value={draft.payment_status}
                                onChange={(e) => updateDraft({ payment_status: e.target.value })}
                                className="w-full border border-black/15 px-2.5 py-1.5 bg-white"
                              >
                                {PAYMENT_STATUS_OPTIONS.map((ps) => (
                                  <option key={ps} value={ps}>
                                    {ps}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="block text-[11px] text-[#242424]/65 mb-1">Courier Partner</label>
                              <select
                                value={draft.courier_name}
                                onChange={(e) => updateDraft({ courier_name: e.target.value })}
                                className="w-full border border-black/15 px-2.5 py-1.5 bg-white"
                              >
                                {COURIER_PARTNER_OPTIONS.map((cp) => (
                                  <option key={cp} value={cp}>
                                    {cp}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="block text-[11px] text-[#242424]/65 mb-1">AWB / Tracking #</label>
                              <input
                                value={draft.tracking_number}
                                onChange={(e) => updateDraft({ tracking_number: e.target.value })}
                                className="w-full border border-black/15 px-2.5 py-1.5 font-mono-tabular"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] text-[#242424]/65 mb-1">Est. Delivery Window</label>
                              <input
                                value={draft.estimated_delivery}
                                onChange={(e) => updateDraft({ estimated_delivery: e.target.value })}
                                className="w-full border border-black/15 px-2.5 py-1.5"
                              />
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2.5">
                            <input
                              value={draft.note}
                              onChange={(e) => updateDraft({ note: e.target.value })}
                              placeholder="Optional partial shipment, POD confirmation, or return/exchange note..."
                              className="flex-1 min-w-[220px] border border-black/15 px-3 py-1.5"
                            />
                            <button
                              type="button"
                              onClick={() => saveOrderFulfillment(ord.id)}
                              className="px-4 py-1.5 bg-[#101010] text-white font-medium hover:bg-[#242424]"
                            >
                              Save Update
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {section === 'customers' && (
                <div className="space-y-6">
                  <div className="bg-white border border-black/10 p-5 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h3 className="font-display text-lg font-semibold text-[#101010]">Conversion, Payment Ledger & Client Directory</h3>
                      <p className="text-xs text-[#242424]/70">
                        Live funnel metrics, tokenized payment method ledger, and exportable executive financial summary.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="px-4 py-2 bg-[#101010] text-white text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#242424]"
                    >
                      <Printer className="w-3.5 h-3.5 text-[#D6AD55]" /> Print Financial & Order Report
                    </button>
                  </div>

                  {conversionStats && (
                    <div className="grid grid-cols-2 md:grid-cols-5 gap-4 text-xs">
                      <div className="bg-white border border-black/10 p-4">
                        <p className="text-[#242424]/70">Avg. Order Value</p>
                        <p className="font-mono-tabular text-base font-semibold mt-1">
                          {formatMoney(conversionStats.avgOrderValuePkr, currency, settings)}
                        </p>
                      </div>
                      <div className="bg-white border border-black/10 p-4">
                        <p className="text-[#242424]/70">Delivery Completion</p>
                        <p className="font-mono-tabular text-base font-semibold mt-1">
                          {conversionStats.totalOrders > 0
                            ? `${Math.round((conversionStats.deliveredOrders / conversionStats.totalOrders) * 100)}%`
                            : '0%'}
                        </p>
                      </div>
                      <div className="bg-white border border-black/10 p-4">
                        <p className="text-[#242424]/70">Recovery Consent Orders</p>
                        <p className="font-mono-tabular text-base font-semibold mt-1">{conversionStats.cartRecoveryConsented}</p>
                      </div>
                      <div className="bg-white border border-black/10 p-4">
                        <p className="text-[#242424]/70">Price / Stock Alerts</p>
                        <p className="font-mono-tabular text-base font-semibold mt-1">{conversionStats.activeAlerts}</p>
                      </div>
                      <div className="bg-white border border-black/10 p-4">
                        <p className="text-[#242424]/70">Newsletter Subscribers</p>
                        <p className="font-mono-tabular text-base font-semibold mt-1">{conversionStats.subscriberCount}</p>
                      </div>
                    </div>
                  )}

                  <div className="bg-white border border-black/10 overflow-x-auto">
                    <div className="px-4 py-3 border-b border-black/10 flex items-center justify-between">
                      <h4 className="font-display text-base font-semibold">Registered Customer Accounts ({customers.length})</h4>
                      <span className="text-xs text-[#242424]/60">No raw card credentials stored</span>
                    </div>
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#F7F4ED] border-b border-black/10">
                        <tr>
                          <th className="p-3.5 font-semibold">Client</th>
                          <th className="p-3.5 font-semibold">Email</th>
                          <th className="p-3.5 font-semibold">Country</th>
                          <th className="p-3.5 font-semibold">Preferred Pay</th>
                          <th className="p-3.5 font-semibold text-right">Orders</th>
                          <th className="p-3.5 font-semibold text-right">Total Spent</th>
                          <th className="p-3.5 font-semibold text-right">Loyalty Pts</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-black/10">
                        {customers.map((c) => (
                          <tr key={c.id}>
                            <td className="p-3.5 font-medium">{c.full_name}</td>
                            <td className="p-3.5 text-[#242424]/75">{c.email}</td>
                            <td className="p-3.5">{c.country}</td>
                            <td className="p-3.5">{c.preferred_payment_method || 'Unset'}</td>
                            <td className="p-3.5 text-right tabular-nums">{c.order_count}</td>
                            <td className="p-3.5 text-right font-mono-tabular">
                              {formatMoney(c.total_spent_pkr, currency, settings)}
                            </td>
                            <td className="p-3.5 text-right tabular-nums text-[#9E7823] font-semibold">{c.loyalty_points}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {section === 'suppliers' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                    <div className="bg-white border border-black/10 p-4">
                      <p className="text-[#242424]/70">Authorized Manual CSV Partners</p>
                      <p className="font-mono-tabular text-lg font-semibold mt-1">
                        {suppliers.filter((s) => s.integration_type === 'authorized_manual_csv').length}
                      </p>
                    </div>
                    <div className="bg-white border border-black/10 p-4">
                      <p className="text-[#242424]/70">Platforms Pending API Verification</p>
                      <p className="font-mono-tabular text-lg font-semibold text-amber-700 mt-1">
                        {suppliers.filter((s) => s.integration_type === 'pending_verification').length}
                      </p>
                    </div>
                    <div className="bg-white border border-black/10 p-4">
                      <p className="text-[#242424]/70">Avg. Verified Reliability / Lead</p>
                      <p className="font-mono-tabular text-lg font-semibold mt-1">
                        {suppliers.length > 0
                          ? `${Math.round(suppliers.reduce((s, x) => s + x.reliability_score, 0) / suppliers.length)}% · ${Math.round(
                              suppliers.reduce((s, x) => s + x.avg_lead_days, 0) / suppliers.length
                            )}d`
                          : '—'}
                      </p>
                    </div>
                  </div>

                  <form onSubmit={createSupplier} className="bg-white border border-black/10 p-6 space-y-3">
                    <h3 className="font-display text-lg font-semibold">Register Vetted Supplier (Authorized CSV Sync)</h3>
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
                      <input
                        required
                        value={supCompany}
                        onChange={(e) => setSupCompany(e.target.value)}
                        placeholder="Company Name"
                        className="border border-black/15 px-3 py-2"
                      />
                      <input
                        required
                        value={supCountry}
                        onChange={(e) => setSupCountry(e.target.value)}
                        placeholder="Country"
                        className="border border-black/15 px-3 py-2"
                      />
                      <input
                        required
                        type="email"
                        value={supEmail}
                        onChange={(e) => setSupEmail(e.target.value)}
                        placeholder="Supplier Email"
                        className="border border-black/15 px-3 py-2"
                      />
                      <input
                        value={supTerms}
                        onChange={(e) => setSupTerms(e.target.value)}
                        placeholder="Payment Terms"
                        className="border border-black/15 px-3 py-2"
                      />
                    </div>
                    <button type="submit" className="px-5 py-2 bg-[#101010] text-white text-xs font-medium">
                      Add Supplier
                    </button>
                  </form>

                  <div className="bg-white border border-black/10 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#F7F4ED] border-b border-black/10">
                        <tr>
                          <th className="p-3.5 font-semibold">Company / Platform</th>
                          <th className="p-3.5 font-semibold">Country</th>
                          <th className="p-3.5 font-semibold">Integration & Status</th>
                          <th className="p-3.5 font-semibold text-right">Reliability</th>
                          <th className="p-3.5 font-semibold text-right">Lead Time</th>
                          <th className="p-3.5 font-semibold">Terms</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-black/10">
                        {suppliers.map((s) => (
                          <tr key={s.id}>
                            <td className="p-3.5 font-medium">{s.company_name}</td>
                            <td className="p-3.5">{s.country}</td>
                            <td className="p-3.5">
                              <span
                                className={
                                  s.integration_type === 'authorized_manual_csv'
                                    ? 'text-emerald-700 font-semibold'
                                    : 'text-amber-700 font-medium'
                                }
                              >
                                {s.integration_type === 'authorized_manual_csv'
                                  ? 'Authorized Manual CSV'
                                  : `Pending Verification (${s.status})`}
                              </span>
                            </td>
                            <td className="p-3.5 text-right tabular-nums">{s.reliability_score}%</td>
                            <td className="p-3.5 text-right tabular-nums">{s.avg_lead_days} days</td>
                            <td className="p-3.5 text-[#242424]/70">{s.payment_terms}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Supplier Purchase Orders & Settlement Tracking */}
                  <div className="bg-white border border-black/10 p-6 space-y-4">
                    <h3 className="font-display text-lg font-semibold">Supplier Purchase Orders & Fulfillment</h3>
                    <form onSubmit={createSupplierPo} className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
                      <select
                        value={poSupplierId}
                        onChange={(e) => setPoSupplierId(Number(e.target.value))}
                        className="border border-black/15 px-3 py-2 bg-white"
                      >
                        {suppliers.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.company_name}
                          </option>
                        ))}
                      </select>
                      <input
                        required
                        value={poItemsSummary}
                        onChange={(e) => setPoItemsSummary(e.target.value)}
                        placeholder="PO Items Summary (e.g. 12x Silk Stoles)"
                        className="border border-black/15 px-3 py-2 md:col-span-2"
                      />
                      <div className="flex gap-2">
                        <input
                          required
                          type="number"
                          value={poCostPkr}
                          onChange={(e) => setPoCostPkr(e.target.value)}
                          placeholder="Cost PKR"
                          className="w-28 border border-black/15 px-3 py-2 tabular-nums"
                        />
                        <button type="submit" className="flex-1 bg-[#D6AD55] text-[#101010] font-semibold px-3 py-2">
                          Issue PO
                        </button>
                      </div>
                    </form>
                    <div className="divide-y divide-black/10 text-xs">
                      {supplierOrders.map((po) => (
                        <div key={po.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <span className="font-mono-tabular font-semibold">{po.po_code}</span>
                            <span className="mx-2 text-[#9E7823] font-medium">{po.company_name}</span>
                            <span className="text-[#242424]/80">{po.items_summary}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono-tabular font-semibold mr-2">
                              {formatMoney(po.total_cost_pkr, currency, settings)}
                            </span>
                            <select
                              value={po.payment_status}
                              onChange={(e) => updateSupplierPo(po.id, e.target.value, po.fulfillment_status)}
                              className="border border-black/15 px-2 py-1 bg-white"
                            >
                              <option value="Pending">Pay: Pending</option>
                              <option value="Paid">Pay: Paid</option>
                            </select>
                            <select
                              value={po.fulfillment_status}
                              onChange={(e) => updateSupplierPo(po.id, po.payment_status, e.target.value)}
                              className="border border-black/15 px-2 py-1 bg-white"
                            >
                              <option value="Requested">Requested</option>
                              <option value="In Transit">In Transit</option>
                              <option value="Received">Received</option>
                            </select>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {section === 'marketplace' && (
                <div className="space-y-6">
                  <div className="bg-white border border-black/10 p-6 space-y-4">
                    <h3 className="font-display text-lg font-semibold">Seller Applications & Commission Moderation</h3>
                    {sellers.length === 0 ? (
                      <p className="text-xs text-[#242424]/70">No marketplace sellers registered yet. Customers can apply under Account → Seller Marketplace.</p>
                    ) : (
                      <div className="divide-y divide-black/10 text-xs">
                        {sellers.map((sel) => (
                          <div key={sel.id} className="py-3 flex flex-wrap items-center justify-between gap-4">
                            <div>
                              <p className="font-semibold text-[#101010]">{sel.store_name}</p>
                              <p className="text-[#242424]/70">
                                {sel.owner_email} · {sel.country} · Commission {sel.commission_rate_pct}% · Status: {sel.status}
                              </p>
                            </div>
                            <div className="flex gap-2">
                              <button
                                onClick={() => moderateSeller(sel.id, 'Approved')}
                                className="px-3 py-1.5 bg-emerald-700 text-white"
                              >
                                Approve
                              </button>
                              <button
                                onClick={() => moderateSeller(sel.id, 'Suspended')}
                                className="px-3 py-1.5 border border-red-700 text-red-700"
                              >
                                Suspend
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="bg-white border border-black/10 p-6 space-y-4">
                    <h3 className="font-display text-lg font-semibold">Pending Seller Listings ({pendingProducts.length})</h3>
                    {pendingProducts.length === 0 ? (
                      <p className="text-xs text-[#242424]/70">All submitted products have been reviewed.</p>
                    ) : (
                      <div className="divide-y divide-black/10 text-xs">
                        {pendingProducts.map((p) => (
                          <div key={p.id} className="py-3 flex items-center justify-between gap-4">
                            <div>
                              <span className="font-mono-tabular font-semibold">{p.sku}</span>
                              <span className="ml-2 font-medium">{p.name}</span>
                              <span className="ml-2 text-[#242424]/70">PKR {p.selling_price_pkr.toLocaleString()}</span>
                            </div>
                            <div className="flex gap-2">
                              <button
                                onClick={() => adjustProduct(p.id, p.stock, p.selling_price_pkr, 'Active')}
                                className="px-3 py-1.5 bg-[#101010] text-white"
                              >
                                Publish to Storefront
                              </button>
                              <button
                                onClick={() => adjustProduct(p.id, p.stock, p.selling_price_pkr, 'Archived')}
                                className="px-3 py-1.5 border border-red-700 text-red-700"
                              >
                                Reject
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {section === 'coupons' && (
                <div className="space-y-6">
                  <form onSubmit={createCoupon} className="bg-white border border-black/10 p-6 grid grid-cols-1 md:grid-cols-5 gap-3 text-xs items-end">
                    <div>
                      <label className="block font-medium mb-1">Promo Code</label>
                      <input required value={cpCode} onChange={(e) => setCpCode(e.target.value)} placeholder="VIP20" className="w-full border border-black/15 px-3 py-2 font-mono-tabular uppercase" />
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Type</label>
                      <select value={cpType} onChange={(e) => setCpType(e.target.value as 'percent' | 'fixed_pkr')} className="w-full border border-black/15 px-3 py-2 bg-white">
                        <option value="percent">Percent (%)</option>
                        <option value="fixed_pkr">Fixed PKR</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Value</label>
                      <input required type="number" value={cpVal} onChange={(e) => setCpVal(e.target.value)} className="w-full border border-black/15 px-3 py-2 tabular-nums" />
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Min Order PKR</label>
                      <input required type="number" value={cpMin} onChange={(e) => setCpMin(e.target.value)} className="w-full border border-black/15 px-3 py-2 tabular-nums" />
                    </div>
                    <button type="submit" className="py-2.5 px-4 bg-[#101010] text-white font-medium hover:bg-[#242424]">
                      Save Coupon
                    </button>
                  </form>

                  <div className="bg-white border border-black/10 divide-y divide-black/10 text-xs">
                    {coupons.map((cp) => (
                      <div key={cp.code} className="p-4 flex items-center justify-between gap-4">
                        <div>
                          <span className="font-mono-tabular font-semibold text-sm text-[#101010]">{cp.code}</span>
                          <p className="text-[#242424]/70 mt-0.5">
                            {cp.discount_type === 'percent' ? `${cp.value}% off` : `PKR ${cp.value.toLocaleString()} off`} · Min order PKR {cp.min_order_pkr.toLocaleString()}
                          </p>
                        </div>
                        <button
                          onClick={() => toggleCoupon(cp.code, !cp.is_active)}
                          className={`px-3 py-1.5 border ${cp.is_active ? 'border-emerald-700 text-emerald-700' : 'border-black/20 text-[#242424]/60'}`}
                        >
                          {cp.is_active ? 'Active' : 'Disabled'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {section === 'support' && (
                <div className="space-y-6">
                  <div className="bg-white border border-black/10 p-6 space-y-4">
                    <h3 className="font-display text-lg font-semibold">Client Concierge Support Tickets ({tickets.length})</h3>
                    {tickets.length === 0 ? (
                      <p className="text-xs text-[#242424]/70">No client tickets submitted yet.</p>
                    ) : (
                      <div className="divide-y divide-black/10 text-xs">
                        {tickets.map((t) => (
                          <div key={t.id} className="py-4 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-[#101010]">
                                #{t.id} · {t.subject} <span className="font-normal text-[#242424]/70">({t.user_email})</span>
                              </span>
                              <span className="font-semibold text-[#9E7823]">{t.status}</span>
                            </div>
                            <p className="text-[#242424]">{t.message}</p>
                            {t.admin_reply && (
                              <p className="bg-[#F7F4ED] p-2 text-[#101010]">Reply: {t.admin_reply}</p>
                            )}
                            <div className="flex gap-2">
                              <input
                                value={ticketReplies[t.id] ?? t.admin_reply}
                                onChange={(e) => setTicketReplies({ ...ticketReplies, [t.id]: e.target.value })}
                                placeholder="Write concierge response..."
                                className="flex-1 border border-black/15 px-3 py-1.5"
                              />
                              <button onClick={() => replyTicket(t.id, 'Replied')} className="px-3 py-1.5 bg-[#101010] text-white">
                                Send Reply
                              </button>
                              <button onClick={() => replyTicket(t.id, 'Closed')} className="px-3 py-1.5 border border-black/20">
                                Close
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {user.role === 'super_admin' && (
                    <div className="bg-white border border-black/10 p-6 space-y-4">
                      <h3 className="font-display text-lg font-semibold">Executive & Staff Access Control</h3>
                      <form onSubmit={createStaff} className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
                        <input required value={staffName} onChange={(e) => setStaffName(e.target.value)} placeholder="Staff Full Name" className="border border-black/15 px-3 py-2" />
                        <input required type="email" value={staffEmail} onChange={(e) => setStaffEmail(e.target.value)} placeholder="Staff Email" className="border border-black/15 px-3 py-2" />
                        <input required type="password" minLength={8} value={staffPass} onChange={(e) => setStaffPass(e.target.value)} placeholder="Password (min 8 chars)" className="border border-black/15 px-3 py-2" />
                        <button type="submit" className="px-4 py-2 bg-[#D6AD55] text-[#101010] font-semibold">
                          Create Staff Account
                        </button>
                      </form>
                      <div className="divide-y divide-black/10 text-xs">
                        {staff.map((st) => (
                          <div key={st.id} className="py-2.5 flex items-center justify-between">
                            <div>
                              <span className="font-semibold">{st.full_name}</span> ({st.email}) ·{' '}
                              <span className="text-[#9E7823]">{st.owner_slot ? `Super Admin (${st.owner_slot})` : st.role}</span>
                            </div>
                            {st.role === 'staff' && (
                              <button
                                onClick={() => toggleStaff(st.id, !st.is_active)}
                                className={`px-3 py-1 border ${st.is_active ? 'border-emerald-700 text-emerald-700' : 'border-red-700 text-red-700'}`}
                              >
                                {st.is_active ? 'Active' : 'Suspended'}
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {section === 'governance' && (
                <div className="bg-white border border-black/10 p-6 space-y-4">
                  <div>
                    <h3 className="font-display text-lg font-semibold">Dual-Owner Critical Action Queue</h3>
                    <p className="text-xs text-[#242424]/75 mt-1">
                      High-value refunds (&gt; PKR 50,000) and Maintenance Mode changes require sign-off from the second Super Admin account.
                    </p>
                  </div>
                  {approvals.length === 0 ? (
                    <p className="text-xs text-[#242424]/70">No pending or historical dual-owner approvals.</p>
                  ) : (
                    <div className="divide-y divide-black/10 text-xs">
                      {approvals.map((ap) => (
                        <div key={ap.id} className="py-3.5 flex flex-wrap items-center justify-between gap-4">
                          <div>
                            <p className="font-semibold text-[#101010]">{ap.description}</p>
                            <p className="text-[#242424]/70 mt-0.5">
                              Requested by {ap.requested_by_email} · Status: {ap.status}
                              {ap.approved_by_email ? ` · Reviewed by ${ap.approved_by_email}` : ''}
                            </p>
                          </div>
                          {ap.status === 'Pending Dual Approval' && (
                            <div className="flex gap-2">
                              <button
                                onClick={() => decideApproval(ap.id, 'Approved')}
                                className="px-3 py-1.5 bg-emerald-700 text-white inline-flex items-center gap-1"
                              >
                                <Check className="w-3.5 h-3.5" /> Approve
                              </button>
                              <button
                                onClick={() => decideApproval(ap.id, 'Rejected')}
                                className="px-3 py-1.5 border border-red-700 text-red-700"
                              >
                                Reject
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {section === 'design' && (
                <div className="space-y-6 max-w-4xl">
                  <form onSubmit={saveDesignSettings} className="bg-white border border-black/10 p-6 space-y-5">
                    <h3 className="font-display text-lg font-semibold flex items-center gap-2">
                      <Globe className="w-4 h-4 text-[#D6AD55]" /> Storefront Copy, Banners & International Controls
                    </h3>

                    <div className="space-y-3 text-xs">
                      <div className="flex items-center justify-between gap-4 border-b border-black/10 pb-3">
                        <label className="font-medium text-[#101010]">Announcement Bar Text</label>
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={settings.announcement_visible}
                            onChange={(e) => setSettings({ ...settings, announcement_visible: e.target.checked })}
                            className="accent-[#101010]"
                          />
                          <span>Show Announcement Bar</span>
                        </label>
                      </div>
                      <div>
                        <input
                          value={settings.announcement_text}
                          onChange={(e) => setSettings({ ...settings, announcement_text: e.target.value })}
                          className="w-full border border-black/15 px-3 py-2"
                        />
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div>
                          <label className="block font-medium mb-1">Hero Kicker</label>
                          <input
                            value={settings.hero_kicker}
                            onChange={(e) => setSettings({ ...settings, hero_kicker: e.target.value })}
                            className="w-full border border-black/15 px-3 py-2"
                          />
                        </div>
                        <div>
                          <label className="block font-medium mb-1">Hero CTA Button Label</label>
                          <input
                            value={settings.hero_cta_label}
                            onChange={(e) => setSettings({ ...settings, hero_cta_label: e.target.value })}
                            className="w-full border border-black/15 px-3 py-2"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block font-medium mb-1">Hero Headline</label>
                        <input
                          value={settings.hero_headline}
                          onChange={(e) => setSettings({ ...settings, hero_headline: e.target.value })}
                          className="w-full border border-black/15 px-3 py-2"
                        />
                      </div>
                      <div>
                        <label className="block font-medium mb-1">Hero Subheadline</label>
                        <textarea
                          rows={2}
                          value={settings.hero_subheadline}
                          onChange={(e) => setSettings({ ...settings, hero_subheadline: e.target.value })}
                          className="w-full border border-black/15 p-3"
                        />
                      </div>
                      <div>
                        <label className="block font-medium mb-1">Hero Banner Image URL</label>
                        <input
                          value={settings.hero_image_url || '/src/assets/images/hero_avenzo_editorial_1795877455509.jpg'}
                          onChange={(e) => setSettings({ ...settings, hero_image_url: e.target.value })}
                          placeholder="/src/assets/images/... or https://..."
                          className="w-full border border-black/15 px-3 py-2 font-mono-tabular"
                        />
                      </div>
                      <div>
                        <label className="block font-medium mb-2">Homepage Sections Visibility</label>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 bg-[#F7F4ED] p-3 border border-black/10">
                          {(
                            [
                              ['featured_categories', 'Featured Categories'],
                              ['new_arrivals', 'New Arrivals'],
                              ['best_sellers', 'Best Sellers'],
                              ['trending', 'Trending Products'],
                              ['deals', 'Deals & Offers'],
                              ['brands', 'Premium Brands'],
                              ['recently_viewed', 'Recently Viewed'],
                              ['recommendations', 'Curated For You'],
                              ['benefits', 'Customer Benefits'],
                              ['reviews', 'Customer Reviews'],
                              ['gallery', 'Social Gallery'],
                            ] as const
                          ).map(([key, label]) => {
                            const active = settings.homepage_sections?.[key] !== false;
                            return (
                              <label key={key} className="inline-flex items-center gap-2 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={active}
                                  onChange={(e) =>
                                    setSettings({
                                      ...settings,
                                      homepage_sections: {
                                        featured_categories: settings.homepage_sections?.featured_categories ?? true,
                                        new_arrivals: settings.homepage_sections?.new_arrivals ?? true,
                                        best_sellers: settings.homepage_sections?.best_sellers ?? true,
                                        trending: settings.homepage_sections?.trending ?? true,
                                        deals: settings.homepage_sections?.deals ?? true,
                                        brands: settings.homepage_sections?.brands ?? true,
                                        recently_viewed: settings.homepage_sections?.recently_viewed ?? true,
                                        recommendations: settings.homepage_sections?.recommendations ?? true,
                                        benefits: settings.homepage_sections?.benefits ?? true,
                                        reviews: settings.homepage_sections?.reviews ?? true,
                                        gallery: settings.homepage_sections?.gallery ?? true,
                                        [key]: e.target.checked,
                                      },
                                    })
                                  }
                                  className="accent-[#101010]"
                                />
                                <span>{label}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                      <div className="border border-black/10 bg-[#F7F4ED] p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <label className="block font-semibold text-[#101010]">
                              Daily Rotating Storefront Styles (20 Curated Themes)
                            </label>
                            <p className="text-[11px] text-[#242424]/75 mt-0.5">
                              Changes the customer homepage automatically every 24 hours across 20 luxury themes. Admin Dashboard remains Black, Gold & White.
                            </p>
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => setSettings({ ...settings, homepage_theme_mode: 'auto_daily' })}
                              className={`px-3 py-1.5 border font-medium ${
                                (settings.homepage_theme_mode || 'auto_daily') === 'auto_daily'
                                  ? 'bg-[#101010] text-white border-[#101010]'
                                  : 'bg-white text-[#242424] border-black/15'
                              }`}
                            >
                              Auto Rotate Daily
                            </button>
                            <button
                              type="button"
                              onClick={() => setSettings({ ...settings, homepage_theme_mode: 'manual' })}
                              className={`px-3 py-1.5 border font-medium ${
                                settings.homepage_theme_mode === 'manual'
                                  ? 'bg-[#D6AD55] text-[#101010] border-[#D6AD55] font-semibold'
                                  : 'bg-white text-[#242424] border-black/15'
                              }`}
                            >
                              Pin Single Style
                            </button>
                          </div>
                        </div>

                        <p className="text-[11px] font-medium text-[#9E7823]">
                          Today&apos;s Scheduled Style (Day {getDailyThemeIndex() + 1} of 20): {HOMEPAGE_THEMES[getDailyThemeIndex()].name}
                        </p>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-64 overflow-y-auto pr-1">
                          {HOMEPAGE_THEMES.map((theme) => {
                            const isToday = theme.index === getDailyThemeIndex();
                            const isSelected =
                              settings.homepage_theme_mode === 'manual'
                                ? (settings.homepage_theme_index ?? 0) === theme.index
                                : isToday;
                            return (
                              <button
                                key={theme.id}
                                type="button"
                                onClick={() =>
                                  setSettings({
                                    ...settings,
                                    homepage_theme_mode: 'manual',
                                    homepage_theme_index: theme.index,
                                  })
                                }
                                className={`p-2.5 text-left border transition-colors bg-white ${
                                  isSelected ? 'border-[#101010] ring-1 ring-[#D6AD55]' : 'border-black/10 hover:border-black/30'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1 mb-1.5">
                                  <span className="font-mono-tabular text-[10px] font-semibold text-[#9E7823]">
                                    #{theme.index + 1} {isToday ? '· Today' : ''}
                                  </span>
                                  <span className="flex items-center gap-1">
                                    <span className="w-2.5 h-2.5 border border-black/20" style={{ backgroundColor: theme.swatchPrimary }} />
                                    <span className="w-2.5 h-2.5 border border-black/20" style={{ backgroundColor: theme.swatchSurface }} />
                                    <span className="w-2.5 h-2.5 border border-black/20" style={{ backgroundColor: theme.swatchAccent }} />
                                  </span>
                                </div>
                                <p className="text-[11px] font-semibold text-[#101010] truncate">{theme.name}</p>
                                <p className="text-[10px] text-[#242424]/65 truncate">{theme.heroLayout} · {theme.isDark ? 'Dark' : 'Light'}</p>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div>
                          <label className="block font-medium mb-1">Pakistan Standard Delivery Fee (PKR)</label>
                          <input
                            type="number"
                            min={0}
                            value={settings.pk_standard_delivery_pkr ?? 650}
                            onChange={(e) =>
                              setSettings({ ...settings, pk_standard_delivery_pkr: Math.max(0, Number(e.target.value)) })
                            }
                            className="w-full border border-black/15 px-3 py-2 tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block font-medium mb-1">PK Free Shipping Threshold (PKR)</label>
                          <input
                            type="number"
                            min={0}
                            value={settings.pk_free_shipping_threshold_pkr ?? 25000}
                            onChange={(e) =>
                              setSettings({ ...settings, pk_free_shipping_threshold_pkr: Math.max(0, Number(e.target.value)) })
                            }
                            className="w-full border border-black/15 px-3 py-2 tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block font-medium mb-1">Monthly Operating Expense Baseline (PKR)</label>
                          <input
                            type="number"
                            value={settings.monthly_operating_expense_pkr}
                            onChange={(e) =>
                              setSettings({ ...settings, monthly_operating_expense_pkr: Number(e.target.value) })
                            }
                            className="w-full border border-black/15 px-3 py-2 tabular-nums"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block font-medium mb-2">Active Shipping Countries</label>
                        <div className="flex flex-wrap gap-2">
                          {COUNTRIES.map((c) => {
                            const enabled = settings.active_countries.includes(c.code);
                            return (
                              <button
                                key={c.code}
                                type="button"
                                onClick={() => {
                                  const next: CountryCode[] = enabled
                                    ? settings.active_countries.filter((x) => x !== c.code)
                                    : [...settings.active_countries, c.code];
                                  setSettings({ ...settings, active_countries: next });
                                }}
                                className={`px-3 py-1.5 border ${
                                  enabled ? 'bg-[#101010] text-white border-[#101010]' : 'border-black/15 text-[#242424]'
                                }`}
                              >
                                {c.name}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <label className="block font-medium mb-2">Enabled Storefront Languages (LTR & RTL)</label>
                        <div className="flex flex-wrap gap-2">
                          {LANGUAGES.map((lang) => {
                            const currentList = settings.enabled_languages?.length
                              ? settings.enabled_languages
                              : LANGUAGES.map((l) => l.code);
                            const enabled = currentList.includes(lang.code);
                            return (
                              <button
                                key={lang.code}
                                type="button"
                                onClick={() => {
                                  const next: LanguageCode[] = enabled
                                    ? currentList.filter((x) => x !== lang.code)
                                    : [...currentList, lang.code];
                                  if (next.length > 0) setSettings({ ...settings, enabled_languages: next });
                                }}
                                className={`px-3 py-1.5 border ${
                                  enabled ? 'bg-[#101010] text-white border-[#101010]' : 'border-black/15 text-[#242424]'
                                }`}
                              >
                                {lang.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <label className="block font-medium mb-2">Currency Exchange Rates (from 1 PKR)</label>
                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                          {CURRENCIES.filter((c) => c !== 'PKR').map((code) => (
                            <div key={code}>
                              <label className="block text-[11px] text-[#242424]/65 mb-1">{code} Rate</label>
                              <input
                                type="number"
                                step="0.0001"
                                value={settings.currency_rates_from_pkr[code] ?? 0}
                                onChange={(e) =>
                                  setSettings({
                                    ...settings,
                                    currency_rates_from_pkr: {
                                      ...settings.currency_rates_from_pkr,
                                      [code]: Number(e.target.value),
                                    },
                                  })
                                }
                                className="w-full border border-black/15 px-2.5 py-1.5 font-mono-tabular"
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-black/10 text-xs">
                      <div>
                        <p className="font-semibold text-[#101010]">
                          Storefront Maintenance Mode: {settings.maintenance_mode ? 'ENABLED' : 'OFF (Live)'}
                        </p>
                        <p className="text-[#242424]/70">
                          Toggling Maintenance Mode requires second Super Admin approval in Dual-Owner Approvals.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await safeAdminFetch('/api/admin/settings', {
                            method: 'PUT',
                            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                            body: JSON.stringify({ maintenance_mode: !settings.maintenance_mode }),
                          });
                          setNotice('Maintenance Mode change queued for second Super Admin approval.');
                          loadOverview();
                        }}
                        className="px-4 py-2 border border-black/20 font-medium hover:border-[#101010]"
                      >
                        Request {settings.maintenance_mode ? 'Disable' : 'Enable'} Maintenance
                      </button>
                    </div>

                    <button type="submit" className="px-6 py-2.5 bg-[#D6AD55] text-[#101010] text-xs font-semibold">
                      Save Storefront Configuration
                    </button>
                  </form>

                  {/* Payment & Courier Merchant Readiness Matrix */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="bg-white border border-black/10 p-6 space-y-3 text-xs">
                      <h4 className="font-display text-base font-semibold">Payment Gateways Readiness</h4>
                      {settings.payment_gateways.map((gw) => (
                        <div key={gw.id} className="flex items-center justify-between border-b border-black/10 pb-2">
                          <div>
                            <p className="font-medium">{gw.name}</p>
                            <p className="text-[#242424]/60">{gw.region}</p>
                          </div>
                          <span className={gw.mode === 'Active Manual' ? 'text-emerald-700 font-semibold' : 'text-amber-700'}>
                            {gw.mode}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="bg-white border border-black/10 p-6 space-y-3 text-xs">
                      <h4 className="font-display text-base font-semibold">Courier Partner Readiness</h4>
                      {settings.courier_partners.map((cp) => (
                        <div key={cp.id} className="flex items-center justify-between border-b border-black/10 pb-2">
                          <div>
                            <p className="font-medium">{cp.name}</p>
                            <p className="text-[#242424]/60">{cp.region}</p>
                          </div>
                          <span className={cp.mode === 'Manual AWB' ? 'text-emerald-700 font-semibold' : 'text-amber-700'}>
                            {cp.mode}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {section === 'security' && (
                <div className="space-y-6">
                  <div className="bg-white border border-black/10 p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="font-display text-lg font-semibold">Encrypted Backups & Database Integrity Verification</h3>
                        <p className="text-xs text-[#242424]/70">
                          Download an AES-256-GCM encrypted backup bundle or verify live SQLite integrity before restore.
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => downloadProtected('/api/admin/backup/encrypted', 'avenzo_luxe_backup.enc.json')}
                          className="px-4 py-2 bg-[#101010] text-white text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#242424]"
                        >
                          <Lock className="w-3.5 h-3.5 text-[#D6AD55]" /> Download AES-256 Backup
                        </button>
                        <button
                          type="button"
                          onClick={verifyBackupIntegrity}
                          className="px-4 py-2 border border-black/20 text-xs font-medium inline-flex items-center gap-1.5 hover:border-[#101010]"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" /> Run Restore & Integrity Test
                        </button>
                      </div>
                    </div>
                    {integrityResult && (
                      <div className="bg-[#F7F4ED] border border-emerald-700/30 p-3.5 text-xs space-y-1">
                        <p className="font-semibold text-emerald-800">
                          Integrity Check: {integrityResult.status} · Verified {integrityResult.checkedAt}
                        </p>
                        {integrityResult.counts && (
                          <p className="text-[#242424]/80 font-mono-tabular">
                            Users: {integrityResult.counts.users} · Products: {integrityResult.counts.products} · Orders:{' '}
                            {integrityResult.counts.orders} · Audit Logs: {integrityResult.counts.audit_logs}
                          </p>
                        )}
                      </div>
                    )}
                    {backupLogs.length === 0 ? (
                      <p className="text-xs text-[#242424]/70">Click "Backup Snapshot" or "Download AES-256 Backup" to log a backup snapshot.</p>
                    ) : (
                      <div className="divide-y divide-black/10 text-xs">
                        {backupLogs.map((b) => (
                          <div key={b.id} className="py-2.5 flex items-center justify-between">
                            <span>
                              {b.notes} · {b.record_count} records · By {b.triggered_by}
                            </span>
                            <span className="font-mono-tabular text-[#242424]/60">{b.created_at}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="bg-white border border-black/10 p-6">
                      <h3 className="font-display text-lg font-semibold mb-3">Security Audit Trail</h3>
                      <div className="space-y-2.5 max-h-96 overflow-y-auto text-xs">
                        {auditLogs.map((log) => (
                          <div key={log.id} className="border-b border-black/10 pb-2">
                            <p className="font-semibold text-[#101010]">
                              {log.action} · <span className="font-normal text-[#242424]/70">{log.actor_email}</span>
                            </p>
                            <p className="text-[#242424]/80">
                              {log.target} — {log.details}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="bg-white border border-black/10 p-6">
                      <h3 className="font-display text-lg font-semibold mb-3">AI Activity & Cost Governance</h3>
                      <div className="space-y-2.5 max-h-96 overflow-y-auto text-xs">
                        {aiLogs.length === 0 ? (
                          <p className="text-[#242424]/70">No AI assistant queries logged yet.</p>
                        ) : (
                          aiLogs.map((log) => (
                            <div key={log.id} className="border-b border-black/10 pb-2">
                              <p className="font-semibold text-[#101010]">
                                [{log.assistant_role.toUpperCase()}] {log.model_used} · {log.status}
                              </p>
                              <p className="text-[#242424]/80">
                                {log.user_email}: "{log.prompt_summary}"
                              </p>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </main>

      {editingProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 overflow-y-auto" role="dialog" aria-modal="true">
          <form onSubmit={saveEditedProduct} className="w-full max-w-xl bg-white border border-black/15 p-6 space-y-4 text-xs my-auto">
            <div className="flex items-center justify-between border-b border-black/10 pb-3">
              <h3 className="font-display text-lg font-semibold">Edit Piece · {editingProduct.sku}</h3>
              <button type="button" onClick={() => setEditingProduct(null)} className="p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label className="block font-medium mb-1">Original Code (Supplier SKU — Admin Only)</label>
                <input
                  value={editingProduct.supplier_sku || ''}
                  onChange={(e) => setEditingProduct({ ...editingProduct, supplier_sku: e.target.value.toUpperCase() })}
                  placeholder="Optional original supplier / Markaz code"
                  className="w-full border border-[#D6AD55]/60 bg-[#F7F4ED]/50 px-3 py-2 font-mono-tabular"
                />
              </div>
              <div className="col-span-2">
                <label className="block font-medium mb-1">Product Name</label>
                <input required value={editingProduct.name} onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })} className="w-full border border-black/15 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Brand</label>
                <input required value={editingProduct.brand} onChange={(e) => setEditingProduct({ ...editingProduct, brand: e.target.value })} className="w-full border border-black/15 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Badge</label>
                <select value={editingProduct.badge} onChange={(e) => setEditingProduct({ ...editingProduct, badge: e.target.value })} className="w-full border border-black/15 px-3 py-2 bg-white">
                  <option value="None">None</option>
                  <option value="New Arrival">New Arrival</option>
                  <option value="Best Seller">Best Seller</option>
                  <option value="Limited Edition">Limited Edition</option>
                  <option value="Exclusive">Exclusive</option>
                  <option value="Deal">Deal</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Selling Price (PKR)</label>
                <input required type="number" value={editingProduct.selling_price_pkr} onChange={(e) => setEditingProduct({ ...editingProduct, selling_price_pkr: Number(e.target.value) })} className="w-full border border-black/15 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Original Price (PKR)</label>
                <input required type="number" value={editingProduct.original_price_pkr} onChange={(e) => setEditingProduct({ ...editingProduct, original_price_pkr: Number(e.target.value) })} className="w-full border border-black/15 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Stock</label>
                <input required type="number" value={editingProduct.stock} onChange={(e) => setEditingProduct({ ...editingProduct, stock: Number(e.target.value) })} className="w-full border border-black/15 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Status</label>
                <select value={editingProduct.status} onChange={(e) => setEditingProduct({ ...editingProduct, status: e.target.value as Product['status'] })} className="w-full border border-black/15 px-3 py-2 bg-white">
                  <option value="Active">Active</option>
                  <option value="Draft">Draft</option>
                  <option value="Pending Approval">Pending Approval</option>
                  <option value="Out of Stock">Out of Stock</option>
                  <option value="Archived">Archived</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Sizes (comma-separated)</label>
                <input value={editSizesStr} onChange={(e) => setEditSizesStr(e.target.value)} className="w-full border border-black/15 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Colors (comma-separated)</label>
                <input value={editColorsStr} onChange={(e) => setEditColorsStr(e.target.value)} className="w-full border border-black/15 px-3 py-2" />
              </div>
              <div className="col-span-2">
                <label className="block font-medium mb-1">Primary Image URL</label>
                <input value={editingProduct.image_url} onChange={(e) => setEditingProduct({ ...editingProduct, image_url: e.target.value })} className="w-full border border-black/15 px-3 py-2" />
              </div>
              <div className="col-span-2">
                <label className="block font-medium mb-1">Multiple Product Images (one URL per line or comma-separated)</label>
                <textarea
                  rows={3}
                  value={editGalleryStr}
                  onChange={(e) => setEditGalleryStr(e.target.value)}
                  placeholder="https://.../photo1.jpg&#10;https://.../photo2.jpg"
                  className="w-full border border-black/15 p-2.5 font-mono-tabular"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Return & Exchange Policy</label>
                <input
                  value={editingProduct.return_info}
                  onChange={(e) => setEditingProduct({ ...editingProduct, return_info: e.target.value })}
                  className="w-full border border-black/15 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Delivery Information</label>
                <input
                  value={editingProduct.delivery_info}
                  onChange={(e) => setEditingProduct({ ...editingProduct, delivery_info: e.target.value })}
                  className="w-full border border-black/15 px-3 py-2"
                />
              </div>
              <div className="col-span-2">
                <label className="block font-medium mb-1">Product Video URL</label>
                <input value={editingProduct.video_url} onChange={(e) => setEditingProduct({ ...editingProduct, video_url: e.target.value })} className="w-full border border-black/15 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Affiliate Partner Name (optional)</label>
                <input
                  value={editingProduct.affiliate_partner || ''}
                  onChange={(e) => setEditingProduct({ ...editingProduct, affiliate_partner: e.target.value })}
                  placeholder="Daraz, Markaz, Amazon..."
                  className="w-full border border-black/15 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Affiliate / Partner URL (optional)</label>
                <input
                  value={editingProduct.affiliate_url || ''}
                  onChange={(e) => setEditingProduct({ ...editingProduct, affiliate_url: e.target.value })}
                  placeholder="https://..."
                  className="w-full border border-black/15 px-3 py-2"
                />
              </div>
              <div className="col-span-2">
                <label className="block font-medium mb-1">Variant Price & Stock JSON (optional)</label>
                <textarea
                  rows={3}
                  value={editVariantsJson}
                  onChange={(e) => setEditVariantsJson(e.target.value)}
                  placeholder='[{"size":"35ml","color":"Reserve","price_delta_pkr":-12000,"stock":12}]'
                  className="w-full border border-black/15 p-2.5 font-mono-tabular"
                />
              </div>
              <div className="col-span-2">
                <label className="block font-medium mb-1">Editorial Description</label>
                <textarea rows={3} value={editingProduct.description} onChange={(e) => setEditingProduct({ ...editingProduct, description: e.target.value })} className="w-full border border-black/15 p-3" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingProduct(null)} className="px-4 py-2 border border-black/20">Cancel</button>
              <button type="submit" disabled={savingEdit} className="px-5 py-2 bg-[#101010] text-white font-semibold disabled:opacity-50">
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
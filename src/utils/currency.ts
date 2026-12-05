import type { CountryCode, CurrencyCode, LanguageCode, SiteSettings } from '../shared/types';

export const COUNTRIES: Array<{ code: CountryCode; name: string; defaultCurrency: CurrencyCode }> = [
  { code: 'PK', name: 'Pakistan', defaultCurrency: 'PKR' },
  { code: 'AE', name: 'United Arab Emirates', defaultCurrency: 'AED' },
  { code: 'SA', name: 'Saudi Arabia', defaultCurrency: 'SAR' },
  { code: 'GB', name: 'United Kingdom', defaultCurrency: 'GBP' },
  { code: 'US', name: 'United States', defaultCurrency: 'USD' },
  { code: 'CA', name: 'Canada', defaultCurrency: 'USD' },
  { code: 'DE', name: 'Germany', defaultCurrency: 'EUR' },
  { code: 'FR', name: 'France', defaultCurrency: 'EUR' },
];

export const LANGUAGES: Array<{ code: LanguageCode; label: string; dir: 'ltr' | 'rtl' }> = [
  { code: 'en', label: 'English', dir: 'ltr' },
  { code: 'ur', label: 'اردو (Urdu)', dir: 'rtl' },
  { code: 'sd', label: 'سنڌي (Sindhi)', dir: 'rtl' },
  { code: 'ar', label: 'العربية (Arabic)', dir: 'rtl' },
  { code: 'fr', label: 'Français', dir: 'ltr' },
  { code: 'de', label: 'Deutsch', dir: 'ltr' },
  { code: 'es', label: 'Español', dir: 'ltr' },
  { code: 'zh', label: '中文 (Chinese)', dir: 'ltr' },
];

export const CURRENCIES: CurrencyCode[] = ['PKR', 'USD', 'GBP', 'AED', 'EUR', 'SAR'];

export function formatMoney(amountPkr: number, currency: CurrencyCode, settings: SiteSettings): string {
  const rate = settings.currency_rates_from_pkr[currency] ?? 1;
  const converted = amountPkr * rate;
  if (currency === 'PKR') {
    return `PKR ${Math.round(converted).toLocaleString('en-US')}`;
  }
  const symbolMap: Record<CurrencyCode, string> = {
    PKR: 'PKR ',
    USD: '$',
    GBP: '£',
    AED: 'AED ',
    EUR: '€',
    SAR: 'SAR ',
  };
  return `${symbolMap[currency]}${converted.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export const CATEGORY_TRANSLATIONS: Record<LanguageCode, Record<string, string>> = {
  en: {},
  ur: {
    watches: 'گھڑیاں',
    bags: 'بیگز',
    perfumes: 'پرفیومز',
    women: 'خواتین',
    men: 'مرد',
    shoes: 'جوتے',
    beauty: 'بیوٹی',
    electronics: 'الیکٹرانکس',
    'home-living': 'ہوم اور لیونگ',
    kids: 'بچے',
    sports: 'اسپورٹس',
    gifts: 'تحائف',
  },
  sd: {
    watches: 'گھڙيون',
    bags: 'بيگز',
    perfumes: 'خوشبوءِ',
    women: 'عورتن لاءِ',
    men: 'مردن لاءِ',
    shoes: 'جوتا',
    beauty: 'سونهن',
    electronics: 'اليڪٽرانڪس',
    'home-living': 'گھر ۽ رھائش',
    kids: 'ٻارڙا',
    sports: 'راند روند',
    gifts: 'تحفا',
  },
  ar: {
    watches: 'ساعات',
    bags: 'حقائب',
    perfumes: 'عطور',
    women: 'نساء',
    men: 'رجال',
    shoes: 'أحذية',
    beauty: 'تجميل',
    electronics: 'إلكترونيات',
    'home-living': 'المنزل والمعيشة',
    kids: 'أطفال',
    sports: 'رياضة',
    gifts: 'هدايا',
  },
  fr: {
    watches: 'Montres',
    bags: 'Sacs',
    perfumes: 'Parfums',
    women: 'Femmes',
    men: 'Hommes',
    shoes: 'Chaussures',
    beauty: 'Beauté',
    electronics: 'Électronique',
    'home-living': 'Maison',
    kids: 'Enfants',
    sports: 'Sport',
    gifts: 'Cadeaux',
  },
  de: {
    watches: 'Uhren',
    bags: 'Taschen',
    perfumes: 'Parfüms',
    women: 'Damen',
    men: 'Herren',
    shoes: 'Schuhe',
    beauty: 'Schönheit',
    electronics: 'Elektronik',
    'home-living': 'Wohnen',
    kids: 'Kinder',
    sports: 'Sport',
    gifts: 'Geschenke',
  },
  es: {
    watches: 'Relojes',
    bags: 'Bolsos',
    perfumes: 'Perfumes',
    women: 'Mujer',
    men: 'Hombre',
    shoes: 'Calzado',
    beauty: 'Belleza',
    electronics: 'Electrónica',
    'home-living': 'Hogar',
    kids: 'Niños',
    sports: 'Deportes',
    gifts: 'Regalos',
  },
  zh: {
    watches: '腕表',
    bags: '手袋',
    perfumes: '香水',
    women: '女士',
    men: '男士',
    shoes: '鞋履',
    beauty: '美妆',
    electronics: '电子产品',
    'home-living': '家居生活',
    kids: '童装',
    sports: '运动',
    gifts: '礼品',
  },
};

export function translateCategoryName(slug: string, fallbackName: string, language: LanguageCode): string {
  return CATEGORY_TRANSLATIONS[language]?.[slug] || fallbackName;
}

export const UI_COPY: Record<
  LanguageCode,
  {
    collections: string;
    newArrivals: string;
    bestSellers: string;
    deals: string;
    trackOrder: string;
    addToBag: string;
    shopNow: string;
    searchPlaceholder: string;
    allCategories: string;
    inStock: string;
    archiveTitle: string;
  }
> = {
  en: {
    collections: 'Collections',
    newArrivals: 'New Arrivals',
    bestSellers: 'Best Sellers',
    deals: 'Deals',
    trackOrder: 'Track Order',
    addToBag: 'Add to Bag',
    shopNow: 'Explore the Collection',
    searchPlaceholder: 'Search watches, leather bags, oud, couture...',
    allCategories: 'All Categories',
    inStock: 'In Stock',
    archiveTitle: 'The Maison Collection',
  },
  ur: {
    collections: 'مجموعے',
    newArrivals: 'نئی آمد',
    bestSellers: 'زیادہ فروخت',
    deals: 'خصوصی آفرز',
    trackOrder: 'آرڈر ٹریک کریں',
    addToBag: 'بیگ میں شامل کریں',
    shopNow: 'کلیکشن دیکھیں',
    searchPlaceholder: 'گھڑیاں، بیگز، عود یا ملبوسات تلاش کریں...',
    allCategories: 'تمام کیٹیگریز',
    inStock: 'دستیاب',
    archiveTitle: 'ایوینزو لکس کلیکشن',
  },
  sd: {
    collections: 'مجموعا',
    newArrivals: 'نئين آمد',
    bestSellers: 'وڌيڪ وڪرو',
    deals: 'خاص آڇون',
    trackOrder: 'آرڊر ٽريڪ ڪريو',
    addToBag: 'بيگ ۾ شامل ڪريو',
    shopNow: 'ڪليڪشن ڏسو',
    searchPlaceholder: 'گھڙيون، بيگز، خوشبو يا لباس ڳوليو...',
    allCategories: 'سڀئي قسم',
    inStock: 'دستياب',
    archiveTitle: 'ايونزو لڪس ڪليڪشن',
  },
  ar: {
    collections: 'المجموعات',
    newArrivals: 'وصل حديثاً',
    bestSellers: 'الأكثر مبيعاً',
    deals: 'العروض',
    trackOrder: 'تتبع الطلب',
    addToBag: 'أضف إلى الحقيبة',
    shopNow: 'استكشف المجموعة',
    searchPlaceholder: 'ابحث عن الساعات، الحقائب، العود...',
    allCategories: 'جميع الفئات',
    inStock: 'متوفر',
    archiveTitle: 'مجموعة الدار',
  },
  fr: {
    collections: 'Collections',
    newArrivals: 'Nouveautés',
    bestSellers: 'Meilleures ventes',
    deals: 'Offres',
    trackOrder: 'Suivi commande',
    addToBag: 'Ajouter au panier',
    shopNow: 'Découvrir la collection',
    searchPlaceholder: 'Rechercher montres, sacs, parfums...',
    allCategories: 'Toutes les catégories',
    inStock: 'En stock',
    archiveTitle: 'La Collection Maison',
  },
  de: {
    collections: 'Kollektionen',
    newArrivals: 'Neuheiten',
    bestSellers: 'Bestseller',
    deals: 'Angebote',
    trackOrder: 'Bestellung verfolgen',
    addToBag: 'In den Warenkorb',
    shopNow: 'Kollektion entdecken',
    searchPlaceholder: 'Uhren, Taschen, Parfüms suchen...',
    allCategories: 'Alle Kategorien',
    inStock: 'Auf Lager',
    archiveTitle: 'Die Maison Kollektion',
  },
  es: {
    collections: 'Colecciones',
    newArrivals: 'Novedades',
    bestSellers: 'Más vendidos',
    deals: 'Ofertas',
    trackOrder: 'Rastrear pedido',
    addToBag: 'Añadir a la bolsa',
    shopNow: 'Explorar colección',
    searchPlaceholder: 'Buscar relojes, bolsos, perfumes...',
    allCategories: 'Todas las categorías',
    inStock: 'Disponible',
    archiveTitle: 'Colección de la Maison',
  },
  zh: {
    collections: '精品系列',
    newArrivals: '新品上市',
    bestSellers: '热销榜单',
    deals: '尊享优惠',
    trackOrder: '订单追踪',
    addToBag: '加入购物袋',
    shopNow: '探索精品系列',
    searchPlaceholder: '搜索腕表、手袋、香水、高级时装...',
    allCategories: '全部分类',
    inStock: '有现货',
    archiveTitle: 'AVENZO LUXE 典藏系列',
  },
};

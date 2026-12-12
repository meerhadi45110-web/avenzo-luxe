import { useEffect, useMemo, useState } from 'react';
import {
  ClipboardList,
  Eye,
  Heart,
  MessageCircle,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { BrandMark } from './components/BrandMark';

const WHATSAPP_NUMBER = '923048344478'; // 0304 8344478
const ORDERS_STORAGE_KEY = 'avenzo_luxe_admin_orders_v1';

interface StoreProduct {
  id: number;
  sku: string;
  name: string;
  brand: string;
  category: string;
  price: number;
  originalPrice: number;
  image: string;
  description: string;
  sizes: string[];
  colors: string[];
  badge?: string;
  rating: number;
}

interface BagItem {
  product: StoreProduct;
  size: string;
  color: string;
  qty: number;
}

interface SavedOrderItem {
  name: string;
  sku: string;
  size: string;
  color: string;
  qty: number;
  price: number;
}

interface SavedStoreOrder {
  id: string;
  createdAt: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  items: SavedOrderItem[];
  totalPkr: number;
  status: 'Pending WhatsApp' | 'Confirmed' | 'Dispatched';
}

const CATEGORIES = [
  'All',
  'Watches',
  'Bags & Wallets',
  'Perfumes',
  'Men',
  'Women',
  'Shoes',
  'Beauty',
  'Electronics',
  'Home & Kitchen',
];

const PRODUCTS: StoreProduct[] = [
  {
    id: 1,
    sku: 'AVZ-WTC-101',
    name: 'Obsidian Royal Chronograph Watch',
    brand: 'Avenzo Horology',
    category: 'Watches',
    price: 3499,
    originalPrice: 4500,
    image: '/src/assets/images/product_chronograph_watch_1795877456897.jpg',
    description: 'Brushed dark steel chronograph watch with gold accents. Cash on Delivery across Pakistan.',
    sizes: ['40mm', '42mm'],
    colors: ['Black Gold', 'Matte Black'],
    badge: 'Best Seller',
    rating: 4.9,
  },
  {
    id: 2,
    sku: 'AVZ-BAG-102',
    name: 'Baellerry Vintage Leather Long Wallet & Clutch',
    brand: 'Avenzo Leather',
    category: 'Bags & Wallets',
    price: 1650,
    originalPrice: 2200,
    image: '/src/assets/images/product_atelier_bag_1795877457019.jpg',
    description: 'Multi-card slot PU leather long wallet and clutch with smooth zipper closure.',
    sizes: ['Standard'],
    colors: ['Vintage Brown', 'Obsidian Black'],
    badge: 'Trending',
    rating: 4.8,
  },
  {
    id: 3,
    sku: 'AVZ-PRF-103',
    name: 'Ameer Al Oud Long Lasting Perfume 100ml',
    brand: 'Avenzo Parfums',
    category: 'Perfumes',
    price: 1499,
    originalPrice: 1950,
    image: '/src/assets/images/product_royal_oud_parfum_1795877456772.jpg',
    description: 'Rich woody oud and warm amber fragrance with long-lasting projection.',
    sizes: ['100ml'],
    colors: ['Amber Gold'],
    badge: 'Hot Deal',
    rating: 4.9,
  },
  {
    id: 4,
    sku: 'AVZ-PRF-104',
    name: 'Janan Gold Edition Eau de Parfum 100ml',
    brand: 'Avenzo Parfums',
    category: 'Perfumes',
    price: 1699,
    originalPrice: 2200,
    image: '/src/assets/images/product_luxury_coffret_1795880260619.jpg',
    description: 'Fresh spicy and woody signature fragrance for daily and festive wear.',
    sizes: ['100ml'],
    colors: ['Gold Edition'],
    badge: 'Best Seller',
    rating: 4.8,
  },
  {
    id: 5,
    sku: 'AVZ-SHO-105',
    name: 'Black Camel Comfort Lace-Up Sneakers',
    brand: 'Avenzo Footwear',
    category: 'Shoes',
    price: 4250,
    originalPrice: 5200,
    image: '/src/assets/images/product_obsidian_footwear_1795877457871.jpg',
    description: 'Lightweight cushioned sole daily walking and casual sneakers.',
    sizes: ['40', '41', '42', '43', '44'],
    colors: ['Black', 'Grey', 'Skin'],
    badge: 'New Arrival',
    rating: 4.7,
  },
  {
    id: 6,
    sku: 'AVZ-BTY-106',
    name: 'Kiss Beauty Snail Radiance Face Serum',
    brand: 'Avenzo Beauty',
    category: 'Beauty',
    price: 1380,
    originalPrice: 1800,
    image: '/src/assets/images/product_gold_elixir_1795879474892.jpg',
    description: 'Hydrating snail mucin and botanical primer serum for glowing skin.',
    sizes: ['50ml'],
    colors: ['Clear Gold'],
    badge: 'Trending',
    rating: 4.7,
  },
  {
    id: 7,
    sku: 'AVZ-ELC-107',
    name: 'T9 Cordless Hair & Beard Trimmer Kit',
    brand: 'Avenzo Grooming',
    category: 'Electronics',
    price: 1350,
    originalPrice: 1850,
    image: '/src/assets/images/product_obsidian_audio_1795879473962.jpg',
    description: 'USB rechargeable precision metal T-blade trimmer with guide combs.',
    sizes: ['Standard'],
    colors: ['Black Gold'],
    badge: 'Hot Deal',
    rating: 4.8,
  },
  {
    id: 8,
    sku: 'AVZ-MEN-108',
    name: 'Men Cotton Fleece Winter Hoodie',
    brand: 'Avenzo Apparel',
    category: 'Men',
    price: 1799,
    originalPrice: 2400,
    image: '/src/assets/images/product_mens_overcoat_1795880259922.jpg',
    description: 'Soft brushed cotton fleece pullover hoodie for winter.',
    sizes: ['M', 'L', 'XL'],
    colors: ['Jet Black', 'Charcoal'],
    badge: 'New Arrival',
    rating: 4.8,
  },
  {
    id: 9,
    sku: 'AVZ-WMN-109',
    name: 'Embroidered Festive Shirt & Trouser Suit',
    brand: 'Avenzo Couture',
    category: 'Women',
    price: 3250,
    originalPrice: 4100,
    image: '/src/assets/images/product_silk_couture_1795877458507.jpg',
    description: 'Neckline thread-embroidered suit crafted for formal and seasonal wear.',
    sizes: ['S', 'M', 'L'],
    colors: ['Midnight Black', 'Champagne'],
    badge: 'Best Seller',
    rating: 4.9,
  },
  {
    id: 10,
    sku: 'AVZ-HOM-110',
    name: '2L Stainless Steel Fast-Boil Electric Kettle',
    brand: 'Avenzo Home',
    category: 'Home & Kitchen',
    price: 2299,
    originalPrice: 2950,
    image: '/src/assets/images/product_travertine_candle_1795879474811.jpg',
    description: '2-liter stainless steel electric kettle with auto shut-off safety.',
    sizes: ['2 Liter'],
    colors: ['Steel Black'],
    badge: 'Hot Deal',
    rating: 4.7,
  },
];

function formatPKR(amount: number): string {
  return `PKR ${amount.toLocaleString('en-PK')}`;
}

function buildOrderWhatsAppUrl(order: SavedStoreOrder): string {
  const itemLines = order.items.map(
    (it, i) =>
      `${i + 1}. ${it.name} (${it.sku}) — ${it.size} / ${it.color} x${it.qty} = ${formatPKR(it.price * it.qty)}`
  );
  const text = [
    `Assalam-o-Alaikum AVENZO LUXE! Order ID: ${order.id}`,
    '',
    ...itemLines,
    '',
    `Total (Cash on Delivery): ${formatPKR(order.totalPkr)}`,
    `Name: ${order.customerName || 'Not provided'}`,
    `Phone: ${order.customerPhone || 'Not provided'}`,
    `Address & City: ${order.customerAddress || 'Not provided'}`,
  ].join('\n');
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;
}

export default function App() {
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortBy, setSortBy] = useState<'featured' | 'price_asc' | 'price_desc'>('featured');
  const [wishlistIds, setWishlistIds] = useState<number[]>([]);
  const [bag, setBag] = useState<BagItem[]>([]);
  const [bagOpen, setBagOpen] = useState(false);
  const [adminOrdersOpen, setAdminOrdersOpen] = useState(false);

  const [orders, setOrders] = useState<SavedStoreOrder[]>(() => {
    try {
      const raw = localStorage.getItem(ORDERS_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as SavedStoreOrder[]) : [];
    } catch {
      return [];
    }
  });

  const [activeProduct, setActiveProduct] = useState<StoreProduct | null>(null);
  const [selectedSize, setSelectedSize] = useState<string>('');
  const [selectedColor, setSelectedColor] = useState<string>('');

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [orderNotice, setOrderNotice] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(orders));
    } catch {
      // Ignore storage quota error
    }
  }, [orders]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = PRODUCTS.filter((p) => {
      if (selectedCategory !== 'All' && p.category !== selectedCategory) return false;
      if (q && !`${p.name} ${p.brand} ${p.category} ${p.sku}`.toLowerCase().includes(q)) return false;
      return true;
    });
    if (sortBy === 'price_asc') return [...list].sort((a, b) => a.price - b.price);
    if (sortBy === 'price_desc') return [...list].sort((a, b) => b.price - a.price);
    return list;
  }, [selectedCategory, searchQuery, sortBy]);

  function openQuickView(product: StoreProduct) {
    setActiveProduct(product);
    setSelectedSize(product.sizes[0] || 'Standard');
    setSelectedColor(product.colors[0] || 'Default');
  }

  function addToBag(product: StoreProduct, size?: string, color?: string) {
    const s = size || product.sizes[0] || 'Standard';
    const c = color || product.colors[0] || 'Default';
    setBag((prev) => {
      const idx = prev.findIndex((it) => it.product.id === product.id && it.size === s && it.color === c);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: next[idx].qty + 1 };
        return next;
      }
      return [...prev, { product, size: s, color: c, qty: 1 }];
    });
    setOrderNotice('');
    setBagOpen(true);
  }

  function updateQty(index: number, delta: number) {
    setBag((prev) =>
      prev
        .map((it, i) => (i === index ? { ...it, qty: it.qty + delta } : it))
        .filter((it) => it.qty > 0)
    );
  }

  function toggleWishlist(id: number) {
    setWishlistIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function saveAndSendOrder(
    orderItems: SavedOrderItem[],
    details?: { name?: string; phone?: string; address?: string }
  ) {
    const totalPkr = orderItems.reduce((sum, it) => sum + it.price * it.qty, 0);
    const newOrder: SavedStoreOrder = {
      id: `ORD-${Date.now().toString().slice(-6)}`,
      createdAt: new Date().toLocaleString('en-PK'),
      customerName: (details?.name ?? customerName).trim() || 'WhatsApp Customer',
      customerPhone: (details?.phone ?? customerPhone).trim() || 'Via WhatsApp',
      customerAddress: (details?.address ?? customerAddress).trim() || 'Details on WhatsApp',
      items: orderItems,
      totalPkr,
      status: 'Pending WhatsApp',
    };

    setOrders((prev) => [newOrder, ...prev]);

    fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newOrder),
    }).catch(() => {});

    const waUrl = buildOrderWhatsAppUrl(newOrder);
    window.open(waUrl, '_blank', 'noopener,noreferrer');

    setOrderNotice(`Order ${newOrder.id} Admin Store mein save ho gaya aur WhatsApp open ho raha hai.`);
    setBag([]);
  }

  function handleBagCheckoutSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (bag.length === 0) return;
    const mapped: SavedOrderItem[] = bag.map((it) => ({
      name: it.product.name,
      sku: it.product.sku,
      size: it.size,
      color: it.color,
      qty: it.qty,
      price: it.product.price,
    }));
    saveAndSendOrder(mapped);
  }

  function updateOrderStatus(orderId: string, status: SavedStoreOrder['status']) {
    setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status } : o)));
  }

  function deleteOrder(orderId: string) {
    setOrders((prev) => prev.filter((o) => o.id !== orderId));
  }

  const totalBagItems = bag.reduce((sum, it) => sum + it.qty, 0);
  const totalBagAmount = bag.reduce((sum, it) => sum + it.product.price * it.qty, 0);

  return (
    <div id="top" className="min-h-screen flex flex-col bg-[#F7F4ED] text-[#101010]">
      {/* Top Announcement Bar */}
      <div className="bg-[#101010] text-white text-[11px] px-4 py-2 text-center border-b border-white/10">
        Cash on Delivery Across Pakistan · Orders Save in Admin Store & Go to WhatsApp:{' '}
        <a
          href={`https://wa.me/${WHATSAPP_NUMBER}`}
          target="_blank"
          rel="noreferrer"
          className="text-[#D6AD55] font-semibold underline"
        >
          0304 8344478
        </a>
      </div>

      {/* Header */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-black/10">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-3">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setSelectedCategory('All');
              setSearchQuery('');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="shrink-0"
          >
            <BrandMark />
          </a>

          <div className="hidden md:flex items-center flex-1 max-w-md relative">
            <Search className="w-4 h-4 text-[#242424]/50 absolute left-3" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search watches, perfumes, wallets, shoes..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-[#F7F4ED] border border-black/10 focus:outline-none focus:border-[#101010]"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setAdminOrdersOpen(true)}
              className="h-9 px-3 border border-black/15 text-xs font-medium inline-flex items-center gap-1.5 hover:border-[#101010]"
            >
              <ClipboardList className="w-3.5 h-3.5 text-[#9E7823]" />
              <span>Admin Store ({orders.length})</span>
            </button>

            <button
              onClick={() => setBagOpen(true)}
              className="h-9 px-4 bg-[#101010] text-white text-xs font-medium inline-flex items-center gap-2 hover:bg-[#242424]"
            >
              <ShoppingBag className="w-3.5 h-3.5 text-[#D6AD55]" />
              <span>Bag ({totalBagItems})</span>
            </button>
          </div>
        </div>

        {/* Category Strip */}
        <div className="border-t border-black/10 bg-[#F7F4ED]">
          <div className="max-w-[1320px] mx-auto px-4 sm:px-8 h-10 flex items-center gap-2 overflow-x-auto text-xs">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1 whitespace-nowrap transition-colors ${
                  selectedCategory === cat
                    ? 'bg-[#101010] text-white font-medium'
                    : 'text-[#242424] hover:text-[#101010]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* Hero Banner */}
      <section className="bg-[#101010] text-white border-b border-black/15">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-8 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 space-y-4">
            <p className="text-[11px] uppercase tracking-[0.24em] text-[#D6AD55]">
              AVENZO LUXE · WhatsApp + Admin Store
            </p>
            <h1 className="font-display text-3xl sm:text-5xl font-semibold leading-tight">
              Beyond Luxury. Beyond Style.
            </h1>
            <p className="text-xs sm:text-sm text-white/75 leading-relaxed max-w-lg">
              Markaz reselling collection in PKR with Cash on Delivery — har order aapke WhatsApp (0304 8344478) par bhi jata hai aur Admin Store mein bhi save hota hai.
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                onClick={() => document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' })}
                className="px-6 py-3 bg-[#D6AD55] text-[#101010] text-xs font-semibold uppercase tracking-wider hover:bg-[#C29940]"
              >
                Shop Collection
              </button>
              <button
                onClick={() => setAdminOrdersOpen(true)}
                className="px-5 py-3 border border-white/25 text-white text-xs font-medium inline-flex items-center gap-2 hover:bg-white/10"
              >
                <ClipboardList className="w-4 h-4 text-[#D6AD55]" /> View Saved Orders ({orders.length})
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="aspect-[16/10] overflow-hidden border border-[#D6AD55]/30 bg-[#1B1B1B]">
              <img
                src="/src/assets/images/hero_avenzo_editorial_1795877455509.jpg"
                alt="AVENZO LUXE Collection"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Catalog Section */}
      <main id="catalog" className="max-w-[1320px] mx-auto w-full px-4 sm:px-8 py-12 flex-1">
        {orderNotice && (
          <div className="mb-6 bg-white border border-[#D6AD55] px-4 py-3 text-xs flex items-center justify-between gap-3">
            <span className="font-medium text-[#101010]">{orderNotice}</span>
            <button
              onClick={() => setAdminOrdersOpen(true)}
              className="px-3 py-1 bg-[#101010] text-white text-[11px] font-semibold"
            >
              Open Admin Store
            </button>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-black/10 pb-5">
          <div>
            <p className="text-[11px] uppercase tracking-[0.2em] text-[#9E7823] font-semibold">
              Cash on Delivery · Nationwide
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold mt-1">
              {selectedCategory === 'All' ? 'All Featured Products' : selectedCategory}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <div className="relative md:hidden">
              <Search className="w-3.5 h-3.5 text-[#242424]/50 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search products..."
                className="pl-8 pr-3 py-2 bg-white border border-black/15 w-44 focus:outline-none"
              />
            </div>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="px-3 py-2 bg-white border border-black/15 focus:outline-none"
            >
              <option value="featured">Featured Order</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
            </select>
          </div>
        </div>

        <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredProducts.map((product) => {
            const liked = wishlistIds.includes(product.id);
            return (
              <article
                key={product.id}
                className="bg-white border border-black/10 flex flex-col justify-between group hover:border-[#D6AD55] transition-colors"
              >
                <div>
                  <div
                    onClick={() => openQuickView(product)}
                    className="relative aspect-[4/3] bg-[#EFECE3] overflow-hidden cursor-pointer"
                  >
                    <img
                      src={product.image}
                      alt={product.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    {product.badge && (
                      <span className="absolute top-3 left-3 px-2.5 py-1 bg-[#101010] text-[#D6AD55] text-[10px] font-semibold uppercase tracking-wider">
                        {product.badge}
                      </span>
                    )}
                  </div>

                  <div className="p-4">
                    <div className="flex items-center justify-between text-[11px] text-[#242424]/65">
                      <span>{product.category}</span>
                      <span className="inline-flex items-center gap-1 text-[#9E7823] font-medium">
                        <Star className="w-3 h-3 fill-[#D6AD55] text-[#D6AD55]" /> {product.rating}
                      </span>
                    </div>

                    <h3
                      onClick={() => openQuickView(product)}
                      className="font-semibold text-base mt-1 cursor-pointer hover:text-[#9E7823] line-clamp-1"
                    >
                      {product.name}
                    </h3>

                    <p className="text-xs text-[#242424]/70 mt-1 line-clamp-2">{product.description}</p>

                    <div className="mt-3 flex items-baseline gap-2">
                      <span className="text-sm font-bold text-[#101010]">{formatPKR(product.price)}</span>
                      {product.originalPrice > product.price && (
                        <span className="text-xs text-[#242424]/45 line-through">
                          {formatPKR(product.originalPrice)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="px-4 pb-4 pt-2 border-t border-black/10 space-y-2">
                  <button
                    type="button"
                    onClick={() =>
                      saveAndSendOrder([
                        {
                          name: product.name,
                          sku: product.sku,
                          size: product.sizes[0] || 'Standard',
                          color: product.colors[0] || 'Default',
                          qty: 1,
                          price: product.price,
                        },
                      ])
                    }
                    className="w-full py-2.5 px-3 bg-[#101010] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#242424]"
                  >
                    <MessageCircle className="w-3.5 h-3.5 text-[#D6AD55]" />
                    Order on WhatsApp & Save
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => addToBag(product)}
                      className="flex-1 py-2 border border-black/15 text-xs font-medium hover:border-[#101010]"
                    >
                      Add to Bag
                    </button>
                    <button
                      onClick={() => openQuickView(product)}
                      aria-label="Details"
                      className="p-2 border border-black/15 hover:border-[#101010]"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => toggleWishlist(product.id)}
                      aria-label="Wishlist"
                      className="p-2 border border-black/15 hover:border-[#101010]"
                    >
                      <Heart className={`w-4 h-4 ${liked ? 'fill-[#D6AD55] text-[#D6AD55]' : ''}`} />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </main>

      {/* Trust Strip */}
      <section className="bg-[#101010] text-white border-t border-white/10">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-8 py-10 grid grid-cols-1 sm:grid-cols-3 gap-6 text-xs">
          <div className="flex items-start gap-3">
            <Truck className="w-5 h-5 text-[#D6AD55] shrink-0 mt-0.5" />
            <div>
              <h4 className="font-semibold text-sm">Cash on Delivery Across Pakistan</h4>
              <p className="text-white/70 mt-1">Parcel receive karne par payment karein (2–4 working days delivery).</p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <MessageCircle className="w-5 h-5 text-[#D6AD55] shrink-0 mt-0.5" />
            <div>
              <h4 className="font-semibold text-sm">WhatsApp + Admin Store Record</h4>
              <p className="text-white/70 mt-1">Har order 0304 8344478 par bhi jata hai aur Admin Store mein bhi save rehta hai.</p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-[#D6AD55] shrink-0 mt-0.5" />
            <div>
              <h4 className="font-semibold text-sm">Quality Checked Dispatch</h4>
              <p className="text-white/70 mt-1">Har item dispatch se pehle check kar ke secure packing mein bheja jata hai.</p>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-white border-t border-black/10 text-xs text-[#242424]/75">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-8 py-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <BrandMark />
            <span>© 2026 AVENZO LUXE · Pakistan</span>
          </div>
          <div className="flex items-center gap-4">
            <button
              onClick={() => setAdminOrdersOpen(true)}
              className="underline font-semibold text-[#101010]"
            >
              Admin Store Orders ({orders.length})
            </button>
            <a
              href={`https://wa.me/${WHATSAPP_NUMBER}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 font-semibold text-[#101010] underline"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#9E7823]" /> 0304 8344478
            </a>
          </div>
        </div>
      </footer>

      {/* Floating WhatsApp Button */}
      <a
        href={`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(
          'Assalam-o-Alaikum AVENZO LUXE, mujhe order place karna hai.'
        )}`}
        target="_blank"
        rel="noreferrer"
        className="fixed bottom-5 right-5 z-40 px-4 py-3 bg-[#101010] text-white border border-[#D6AD55] shadow-xl inline-flex items-center gap-2 text-xs font-semibold hover:bg-[#242424]"
      >
        <MessageCircle className="w-4 h-4 text-[#D6AD55]" />
        <span>WhatsApp</span>
      </a>

      {/* Quick View Modal */}
      {activeProduct && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => setActiveProduct(null)}
        >
          <div
            className="bg-white max-w-2xl w-full border border-black/10 grid grid-cols-1 sm:grid-cols-2 overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="aspect-square bg-[#EFECE3]">
              <img src={activeProduct.image} alt={activeProduct.name} className="w-full h-full object-cover" />
            </div>
            <div className="p-6 flex flex-col justify-between space-y-4">
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[11px] uppercase tracking-wider text-[#9E7823] font-semibold">
                    {activeProduct.category} · {activeProduct.sku}
                  </span>
                  <button onClick={() => setActiveProduct(null)} className="p-1">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <h3 className="font-display text-xl font-semibold">{activeProduct.name}</h3>
                <div className="flex items-baseline gap-2">
                  <span className="text-base font-bold">{formatPKR(activeProduct.price)}</span>
                  {activeProduct.originalPrice > activeProduct.price && (
                    <span className="text-xs text-[#242424]/45 line-through">
                      {formatPKR(activeProduct.originalPrice)}
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#242424]/75 leading-relaxed">{activeProduct.description}</p>

                <div>
                  <label className="block text-[11px] font-semibold mb-1">Size</label>
                  <div className="flex flex-wrap gap-1.5">
                    {activeProduct.sizes.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setSelectedSize(s)}
                        className={`px-2.5 py-1 text-xs border ${
                          selectedSize === s ? 'bg-[#101010] text-white border-[#101010]' : 'border-black/20'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold mb-1">Color</label>
                  <div className="flex flex-wrap gap-1.5">
                    {activeProduct.colors.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setSelectedColor(c)}
                        className={`px-2.5 py-1 text-xs border ${
                          selectedColor === c ? 'bg-[#101010] text-white border-[#101010]' : 'border-black/20'
                        }`}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    saveAndSendOrder([
                      {
                        name: activeProduct.name,
                        sku: activeProduct.sku,
                        size: selectedSize || activeProduct.sizes[0] || 'Standard',
                        color: selectedColor || activeProduct.colors[0] || 'Default',
                        qty: 1,
                        price: activeProduct.price,
                      },
                    ]);
                    setActiveProduct(null);
                  }}
                  className="w-full py-2.5 bg-[#101010] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#242424]"
                >
                  <MessageCircle className="w-4 h-4 text-[#D6AD55]" /> Order Now on WhatsApp & Save
                </button>
                <button
                  onClick={() => {
                    addToBag(activeProduct, selectedSize, selectedColor);
                    setActiveProduct(null);
                  }}
                  className="w-full py-2.5 border border-black/15 text-xs font-medium hover:border-[#101010]"
                >
                  Add to Bag
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bag & Checkout Drawer */}
      {bagOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex justify-end" onClick={() => setBagOpen(false)}>
          <form
            onSubmit={handleBagCheckoutSubmit}
            className="w-full max-w-md bg-white h-full flex flex-col p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-black/10 pb-4">
              <h2 className="font-display text-xl font-semibold">Your Order Bag ({totalBagItems})</h2>
              <button type="button" onClick={() => setBagOpen(false)} className="p-1.5">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto py-4 space-y-4">
              {bag.length === 0 ? (
                <p className="text-xs text-[#242424]/70">
                  {orderNotice || 'Abhi bag khaali hai. Koi product add karein.'}
                </p>
              ) : (
                <>
                  {bag.map((item, idx) => (
                    <div key={`${item.product.id}-${item.size}-${item.color}`} className="flex gap-3 border-b border-black/10 pb-3 text-xs">
                      <img src={item.product.image} alt={item.product.name} className="w-16 h-16 object-cover bg-[#EFECE3]" />
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold truncate">{item.product.name}</p>
                        <p className="text-[11px] text-[#242424]/65">
                          {item.size} · {item.color}
                        </p>
                        <p className="font-semibold mt-1">{formatPKR(item.product.price * item.qty)}</p>
                        <div className="mt-2 flex items-center gap-2">
                          <button type="button" onClick={() => updateQty(idx, -1)} className="px-2 py-0.5 border border-black/20">
                            -
                          </button>
                          <span>{item.qty}</span>
                          <button type="button" onClick={() => updateQty(idx, 1)} className="px-2 py-0.5 border border-black/20">
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}

                  <div className="pt-2 space-y-2.5 text-xs">
                    <p className="font-semibold uppercase tracking-wider text-[11px] text-[#9E7823]">
                      Customer Delivery Details (COD)
                    </p>
                    <input
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Aapka Poora Naam"
                      className="w-full px-3 py-2 border border-black/15 focus:outline-none"
                    />
                    <input
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="Mobile / WhatsApp Number (e.g. 0300-1234567)"
                      className="w-full px-3 py-2 border border-black/15 focus:outline-none"
                    />
                    <textarea
                      rows={2}
                      value={customerAddress}
                      onChange={(e) => setCustomerAddress(e.target.value)}
                      placeholder="Mukammal Ghar ka Pata aur Shehar (City)"
                      className="w-full px-3 py-2 border border-black/15 focus:outline-none"
                    />
                  </div>
                </>
              )}
            </div>

            {bag.length > 0 && (
              <div className="border-t border-black/10 pt-4 space-y-3 text-xs">
                <div className="flex items-center justify-between font-bold text-sm">
                  <span>Total (COD)</span>
                  <span>{formatPKR(totalBagAmount)}</span>
                </div>
                <button
                  type="submit"
                  className="w-full py-3 bg-[#101010] text-white font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#242424]"
                >
                  <MessageCircle className="w-4 h-4 text-[#D6AD55]" />
                  Save in Admin Store & Send WhatsApp
                </button>
              </div>
            )}
          </form>
        </div>
      )}

      {/* Admin Store Orders Drawer */}
      {adminOrdersOpen && (
        <div className="fixed inset-0 z-50 bg-black/65 flex justify-end" onClick={() => setAdminOrdersOpen(false)}>
          <div
            className="w-full max-w-lg bg-white h-full flex flex-col p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-black/10 pb-4">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-[#9E7823] font-semibold">AVENZO LUXE</p>
                <h2 className="font-display text-xl font-semibold">Admin Store Orders ({orders.length})</h2>
              </div>
              <button onClick={() => setAdminOrdersOpen(false)} className="p-1.5">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto py-4 space-y-3 text-xs">
              {orders.length === 0 ? (
                <p className="text-[#242424]/70">Abhi koi order save nahi hua. Jab koi order place karega to yahan aa jayega.</p>
              ) : (
                orders.map((ord) => (
                  <div key={ord.id} className="border border-black/10 bg-[#F7F4ED] p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#101010]">{ord.id}</span>
                      <span className="text-[11px] text-[#242424]/60">{ord.createdAt}</span>
                    </div>
                    <p className="font-semibold text-[#101010]">
                      {ord.customerName} · {ord.customerPhone}
                    </p>
                    <p className="text-[#242424]/75">{ord.customerAddress}</p>
                    <ul className="space-y-1 border-t border-black/10 pt-2">
                      {ord.items.map((it, idx) => (
                        <li key={idx} className="flex justify-between">
                          <span>
                            {it.name} ({it.size}, {it.color}) × {it.qty}
                          </span>
                          <span className="font-medium">{formatPKR(it.price * it.qty)}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="flex items-center justify-between border-t border-black/10 pt-2 font-bold">
                      <span>Total</span>
                      <span>{formatPKR(ord.totalPkr)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <select
                        value={ord.status}
                        onChange={(e) => updateOrderStatus(ord.id, e.target.value as SavedStoreOrder['status'])}
                        className="px-2 py-1 bg-white border border-black/15 text-[11px]"
                      >
                        <option value="Pending WhatsApp">Pending WhatsApp</option>
                        <option value="Confirmed">Confirmed</option>
                        <option value="Dispatched">Dispatched</option>
                      </select>

                      <div className="flex items-center gap-2">
                        <a
                          href={buildOrderWhatsAppUrl(ord)}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2.5 py-1 bg-[#101010] text-white text-[11px] font-medium"
                        >
                          WhatsApp
                        </a>
                        <button
                          onClick={() => deleteOrder(ord.id)}
                          aria-label="Delete order"
                          className="p-1.5 text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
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
    </div>
  );
}
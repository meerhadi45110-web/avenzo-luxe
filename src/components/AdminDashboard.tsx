import { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Check,
  Download,
  Package,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { CurrencyCode, Product, UserProfile } from '../shared/types';
import { formatMoney } from '../utils/currency';

interface AdminDashboardProps {
  user: UserProfile;
  authToken: string;
  currency: CurrencyCode;
  storefrontProducts: Product[];
  onSaveProduct: (product: Product) => void;
  onDeleteProduct: (productId: number) => void;
  onExitAdmin: () => void;
  onOpenAiHub: () => void;
  onSettingsUpdated: () => void | Promise<void>;
}

const DEFAULT_IMAGE =
  'https://images.unsplash.com/photo-1523293182086-7651a899d37f?auto=format&fit=crop&w=900&q=80';

function parseImageList(rawText: string, fallbackUrl?: string): string[] {
  const parts = rawText
    .split(/[\n,|;]+/)
    .map((url) => url.trim())
    .filter(Boolean);
  if (parts.length > 0) return parts;
  return [fallbackUrl || DEFAULT_IMAGE];
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function csvEscape(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function AdminDashboard({
  user,
  currency,
  storefrontProducts,
  onSaveProduct,
  onDeleteProduct,
  onExitAdmin,
  onOpenAiHub,
  onSettingsUpdated,
}: AdminDashboardProps) {
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  // Quick Add State
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('AVENZO LUXE');
  const [categorySlug, setCategorySlug] = useState('watches');
  const [originalSku, setOriginalSku] = useState('');
  const [costPkr, setCostPkr] = useState('3500');
  const [profitPkr, setProfitPkr] = useState('1000');
  const [stock, setStock] = useState('15');
  const [multiImagesText, setMultiImagesText] = useState('');

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [statusMessage, setStatusMessage] = useState('');

  // Product Edit State
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editBrand, setEditBrand] = useState('');
  const [editCategory, setEditCategory] = useState('watches');
  const [editOriginalSku, setEditOriginalSku] = useState('');
  const [editCostPkr, setEditCostPkr] = useState('0');
  const [editProfitPkr, setEditProfitPkr] = useState('0');
  const [editStock, setEditStock] = useState('0');
  const [editImagesText, setEditImagesText] = useState('');

  const addSellingPrice = Math.max(
    1,
    (Number(costPkr) || 0) + (Number(profitPkr) || 0)
  );
  const editSellingPrice = Math.max(
    1,
    (Number(editCostPkr) || 0) + (Number(editProfitPkr) || 0)
  );

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return storefrontProducts.filter((item) => {
      const matchesCategory =
        selectedCategory === 'all' || item.category_slug === selectedCategory;
      const itemWithMeta = item as Product & { original_sku?: string };
      const matchesSearch =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.brand.toLowerCase().includes(q) ||
        String(itemWithMeta.original_sku || '')
          .toLowerCase()
          .includes(q);
      return matchesCategory && matchesSearch;
    });
  }, [storefrontProducts, searchQuery, selectedCategory]);

  const totalInventoryValuePkr = useMemo(
    () =>
      storefrontProducts.reduce(
        (sum, item) =>
          sum + Number(item.selling_price_pkr || 0) * Number(item.stock || 0),
        0
      ),
    [storefrontProducts]
  );

  function buildProductObject(params: {
    id: number;
    sku: string;
    originalSku?: string;
    name: string;
    brand?: string;
    categorySlug?: string;
    costPkr?: number;
    profitPkr?: number;
    sellingPricePkr?: number;
    stock?: number;
    imagesText?: string;
    fallbackImage?: string;
  }): Product {
    const cost = Math.max(0, Number(params.costPkr ?? 0) || 0);
    const profit = Math.max(0, Number(params.profitPkr ?? 0) || 0);
    const computedSale =
      typeof params.sellingPricePkr === 'number' && params.sellingPricePkr > 0
        ? params.sellingPricePkr
        : Math.max(1, cost + profit);
    const gallery = parseImageList(params.imagesText || '', params.fallbackImage);

    return {
      id: params.id,
      sku: params.sku,
      original_sku: (params.originalSku || '').trim(),
      name: params.name.trim(),
      brand: (params.brand || '').trim() || 'AVENZO LUXE',
      category_slug: params.categorySlug || 'watches',
      subcategory: 'Signature Edit',
      cost_price_pkr: cost,
      profit_pkr: profit,
      selling_price_pkr: computedSale,
      original_price_pkr: computedSale,
      image_url: gallery[0],
      images: gallery,
      description:
        'AVENZO LUXE curated item with Cash on Delivery across Pakistan.',
      sizes: ['Standard'],
      colors: ['Signature'],
      stock: Math.max(0, Number(params.stock ?? 10) || 0),
      weight_kg: 0.5,
      rating_avg: 5.0,
      rating_count: 1,
      badge: 'New Arrival',
      specs: {},
      delivery_info: 'Standard 2-4 day insured courier',
      return_info: '7-Day Easy Return & Exchange',
      created_at: new Date().toISOString(),
    } as unknown as Product;
  }

  function startEditing(product: Product) {
    const ext = product as Product & {
      original_sku?: string;
      cost_price_pkr?: number;
      profit_pkr?: number;
      images?: string[];
    };
    const currentSell = Number(product.selling_price_pkr ?? 0);
    const currentCost =
      typeof ext.cost_price_pkr === 'number'
        ? ext.cost_price_pkr
        : Math.max(0, currentSell - Number(ext.profit_pkr ?? 0));
    const currentProfit =
      typeof ext.profit_pkr === 'number'
        ? ext.profit_pkr
        : Math.max(0, currentSell - currentCost);

    const existingImages =
      Array.isArray(ext.images) && ext.images.length > 0
        ? ext.images
        : product.image_url
        ? [product.image_url]
        : [];

    setEditingId(product.id);
    setEditName(product.name);
    setEditBrand(product.brand || 'AVENZO LUXE');
    setEditCategory(product.category_slug || 'watches');
    setEditOriginalSku(ext.original_sku || '');
    setEditCostPkr(String(currentCost));
    setEditProfitPkr(String(currentProfit));
    setEditStock(String(product.stock ?? 0));
    setEditImagesText(existingImages.join('\n'));
  }

  function cancelEditing() {
    setEditingId(null);
  }

  function saveEditedProduct(original: Product) {
    const cleanName = editName.trim() || original.name;
    const nextCost = Math.max(0, Number(editCostPkr) || 0);
    const nextProfit = Math.max(0, Number(editProfitPkr) || 0);
    const nextSellingPrice = Math.max(1, nextCost + nextProfit);
    const nextStock = Math.max(0, Number(editStock) || 0);
    const nextImages = parseImageList(editImagesText, original.image_url);

    const updatedProduct = {
      ...original,
      name: cleanName,
      brand: editBrand.trim() || original.brand || 'AVENZO LUXE',
      category_slug: editCategory,
      original_sku: editOriginalSku.trim(),
      cost_price_pkr: nextCost,
      profit_pkr: nextProfit,
      selling_price_pkr: nextSellingPrice,
      original_price_pkr: Math.max(
        nextSellingPrice,
        Number(original.original_price_pkr || nextSellingPrice)
      ),
      stock: nextStock,
      image_url: nextImages[0],
      images: nextImages,
    } as unknown as Product;

    onSaveProduct(updatedProduct);
    setEditingId(null);
    setStatusMessage(
      `"${cleanName}" update ho gaya (${nextImages.length} images, Profit: PKR ${nextProfit}).`
    );
  }

  async function handleAddProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;

    const nextId =
      Math.max(1000, ...storefrontProducts.map((p) => Number(p.id) || 0)) + 1;

    const createdProduct = buildProductObject({
      id: nextId,
      sku: `AVENZOLUXE${String(nextId).padStart(4, '0')}`,
      originalSku,
      name,
      brand,
      categorySlug,
      costPkr: Number(costPkr) || 0,
      profitPkr: Number(profitPkr) || 0,
      stock: Number(stock) || 10,
      imagesText: multiImagesText,
      fallbackImage: DEFAULT_IMAGE,
    });

    onSaveProduct(createdProduct);
    setName('');
    setOriginalSku('');
    setMultiImagesText('');
    setStatusMessage(`"${createdProduct.name}" storefront mein add ho gaya.`);
    await onSettingsUpdated();
  }

  function handleStockAdjust(product: Product, delta: number) {
    const nextStock = Math.max(0, Number(product.stock || 0) + delta);
    onSaveProduct({
      ...product,
      stock: nextStock,
    });
    setStatusMessage(`${product.sku} ka stock update ho kar ${nextStock} ho gaya.`);
  }

  function handleDelete(product: Product) {
    if (editingId === product.id) setEditingId(null);
    onDeleteProduct(product.id);
    setStatusMessage(`"${product.name}" catalog se hata diya gaya.`);
  }

  function handleExportCsv() {
    const headers = [
      'id',
      'sku',
      'original_sku',
      'name',
      'brand',
      'category_slug',
      'cost_price_pkr',
      'profit_pkr',
      'selling_price_pkr',
      'stock',
      'images',
    ];

    const rows = storefrontProducts.map((item) => {
      const ext = item as Product & {
        original_sku?: string;
        cost_price_pkr?: number;
        profit_pkr?: number;
        images?: string[];
      };
      const sell = Number(item.selling_price_pkr || 0);
      const cost =
        typeof ext.cost_price_pkr === 'number'
          ? ext.cost_price_pkr
          : Math.max(0, sell - Number(ext.profit_pkr || 0));
      const profit =
        typeof ext.profit_pkr === 'number'
          ? ext.profit_pkr
          : Math.max(0, sell - cost);
      const imgs =
        Array.isArray(ext.images) && ext.images.length > 0
          ? ext.images.join(' | ')
          : item.image_url || '';

      return [
        csvEscape(item.id),
        csvEscape(item.sku),
        csvEscape(ext.original_sku || ''),
        csvEscape(item.name),
        csvEscape(item.brand),
        csvEscape(item.category_slug),
        csvEscape(cost),
        csvEscape(profit),
        csvEscape(sell),
        csvEscape(item.stock),
        csvEscape(imgs),
      ].join(',');
    });

    const csvContent = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'avenzo-luxe-products.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setStatusMessage(`${storefrontProducts.length} products CSV file mein export ho gaye.`);
  }

  async function handleImportCsv(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    const text = await file.text();
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length < 2) {
      setStatusMessage('CSV file mein header aur kam az kam 1 product row honi chahiye.');
      e.target.value = '';
      return;
    }

    const rawHeaders = splitCsvLine(lines[0]).map((h) =>
      h.toLowerCase().replace(/[^a-z0-9_]/g, '_')
    );

    let runningMaxId = Math.max(
      1000,
      ...storefrontProducts.map((p) => Number(p.id) || 0)
    );
    let importedCount = 0;

    for (let i = 1; i < lines.length; i += 1) {
      const cols = splitCsvLine(lines[i]);
      const row: Record<string, string> = {};
      rawHeaders.forEach((h, idx) => {
        row[h] = cols[idx] ?? '';
      });

      const prodName = (row.name || row.title || row.product_name || '').trim();
      if (!prodName) continue;

      runningMaxId += 1;
      const costVal = Number(row.cost_price_pkr || row.cost_price || row.cost || 0) || 0;
      const profitVal = Number(row.profit_pkr || row.profit || row.margin || 0) || 0;
      const explicitSell =
        Number(row.selling_price_pkr || row.price_pkr || row.price || 0) || 0;
      const finalSell =
        explicitSell > 0 ? explicitSell : Math.max(1, costVal + profitVal);
      const finalProfit =
        profitVal > 0 ? profitVal : Math.max(0, finalSell - costVal);

      const newProd = buildProductObject({
        id: runningMaxId,
        sku: (row.sku || '').trim() || `AVENZOLUXE${String(runningMaxId).padStart(4, '0')}`,
        originalSku: row.original_sku || row.supplier_sku || '',
        name: prodName,
        brand: row.brand || 'AVENZO LUXE',
        categorySlug: row.category_slug || row.category || 'watches',
        costPkr: costVal,
        profitPkr: finalProfit,
        sellingPricePkr: finalSell,
        stock: Number(row.stock || row.qty || 10) || 10,
        imagesText: row.images || row.image_url || row.image || '',
        fallbackImage: DEFAULT_IMAGE,
      });

      onSaveProduct(newProd);
      importedCount += 1;
    }

    e.target.value = '';
    setStatusMessage(
      importedCount > 0
        ? `${importedCount} products CSV se catalog mein import ho gaye.`
        : 'CSV mein koi valid product row nahi mili.'
    );
    if (importedCount > 0) {
      await onSettingsUpdated();
    }
  }

  return (
    <div className="min-h-screen bg-[#101010] text-white">
      <header className="border-b border-white/10 bg-[#161616] px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] uppercase tracking-[0.22em] text-[#D6AD55]">
            AVENZO LUXE · Executive Control
          </p>
          <h1 className="font-display text-2xl font-semibold mt-0.5">
            Admin Dashboard
          </h1>
          <p className="text-xs text-white/65">
            {user.full_name} ({user.email}) · Role: {user.role}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            ref={csvInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleImportCsv}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => csvInputRef.current?.click()}
            className="px-3.5 py-2 border border-[#D6AD55]/60 text-[#D6AD55] hover:bg-[#D6AD55]/10 inline-flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" /> Import CSV
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-2 border border-white/20 text-white hover:bg-white/10 inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
          <button
            type="button"
            onClick={onOpenAiHub}
            className="px-3.5 py-2 border border-[#D6AD55]/50 text-[#D6AD55] hover:bg-[#D6AD55]/10 inline-flex items-center gap-1.5"
          >
            <Sparkles className="w-3.5 h-3.5" /> AI Concierge
          </button>
          <button
            type="button"
            onClick={onExitAdmin}
            className="px-4 py-2 bg-[#D6AD55] text-[#101010] font-semibold hover:bg-[#C29940] inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Storefront Par Jayein
          </button>
        </div>
      </header>

      <main className="max-w-[1400px] mx-auto px-6 py-8 space-y-8">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div className="bg-[#181818] border border-white/10 p-5 space-y-1">
            <div className="flex items-center justify-between text-white/60">
              <span>Total Catalog Products</span>
              <Package className="w-4 h-4 text-[#D6AD55]" />
            </div>
            <p className="text-2xl font-semibold tabular-nums">
              {storefrontProducts.length}
            </p>
          </div>

          <div className="bg-[#181818] border border-white/10 p-5 space-y-1">
            <div className="flex items-center justify-between text-white/60">
              <span>In-Stock Items</span>
              <BarChart3 className="w-4 h-4 text-[#D6AD55]" />
            </div>
            <p className="text-2xl font-semibold tabular-nums">
              {storefrontProducts.filter((p) => Number(p.stock || 0) > 0).length}
            </p>
          </div>

          <div className="bg-[#181818] border border-white/10 p-5 space-y-1">
            <div className="flex items-center justify-between text-white/60">
              <span>Total Stock Value</span>
              <span className="text-[#D6AD55] font-semibold">{currency}</span>
            </div>
            <p className="text-2xl font-semibold tabular-nums text-[#D6AD55]">
              {formatMoney(totalInventoryValuePkr, currency, {
                currency_rates_from_pkr: { PKR: 1 },
              } as never)}
            </p>
          </div>
        </div>

        <form
          onSubmit={handleAddProduct}
          className="bg-[#181818] border border-white/10 p-6 space-y-4 text-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-semibold text-[#D6AD55]">
              Naya Product Add Karein
            </h2>
            {statusMessage && (
              <span className="text-emerald-400 font-medium">{statusMessage}</span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Product Name"
              className="lg:col-span-2 bg-[#101010] border border-white/15 px-3 py-2 text-white"
            />
            <input
              value={originalSku}
              onChange={(e) => setOriginalSku(e.target.value)}
              placeholder="Original / Supplier SKU"
              className="bg-[#101010] border border-white/15 px-3 py-2 text-white"
            />
            <input
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="Brand"
              className="bg-[#101010] border border-white/15 px-3 py-2 text-white"
            />
            <select
              value={categorySlug}
              onChange={(e) => setCategorySlug(e.target.value)}
              className="bg-[#101010] border border-white/15 px-3 py-2 text-white"
            >
              <option value="watches">Watches</option>
              <option value="bags">Bags</option>
              <option value="perfumes">Perfumes</option>
              <option value="women">Women</option>
              <option value="men">Men</option>
              <option value="shoes">Shoes</option>
              <option value="home-living">Home & Living</option>
              <option value="gifts">Gifts</option>
            </select>
            <input
              type="number"
              min={0}
              required
              value={stock}
              onChange={(e) => setStock(e.target.value)}
              placeholder="Stock"
              className="bg-[#101010] border border-white/15 px-3 py-2 text-white"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="number"
              min={0}
              required
              value={costPkr}
              onChange={(e) => setCostPkr(e.target.value)}
              placeholder="Base / Cost Price (PKR)"
              className="bg-[#101010] border border-white/15 px-3 py-2 text-white"
            />
            <input
              type="number"
              min={0}
              required
              value={profitPkr}
              onChange={(e) => setProfitPkr(e.target.value)}
              placeholder="Profit Margin (PKR)"
              className="bg-[#101010] border border-white/15 px-3 py-2 text-white"
            />
            <div className="bg-[#101010] border border-[#D6AD55]/40 px-3 py-2 flex items-center justify-between">
              <span className="text-white/65">Final Sale Price:</span>
              <span className="font-semibold text-[#D6AD55] tabular-nums">
                PKR {addSellingPrice.toLocaleString()}
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <textarea
              rows={2}
              value={multiImagesText}
              onChange={(e) => setMultiImagesText(e.target.value)}
              placeholder="Multi Images URLs (har nayi line ya comma ke baad ek image link likhein)"
              className="flex-1 bg-[#101010] border border-white/15 px-3 py-2 text-white"
            />
            <button
              type="submit"
              className="px-5 py-2.5 bg-[#D6AD55] text-[#101010] font-semibold hover:bg-[#C29940] inline-flex items-center justify-center gap-1.5 shrink-0"
            >
              <Plus className="w-4 h-4" /> Add Product
            </button>
          </div>
        </form>

        <div className="bg-[#181818] border border-white/10 text-xs">
          <div className="p-4 border-b border-white/10 flex flex-col sm:flex-row gap-3 justify-between">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-white/45 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by name, SKU, Original SKU, or brand..."
                className="w-full bg-[#101010] border border-white/15 pl-9 pr-3 py-2 text-white"
              />
            </div>

            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="bg-[#101010] border border-white/15 px-3 py-2 text-white"
            >
              <option value="all">All Categories</option>
              <option value="watches">Watches</option>
              <option value="bags">Bags</option>
              <option value="perfumes">Perfumes</option>
              <option value="women">Women</option>
              <option value="men">Men</option>
              <option value="shoes">Shoes</option>
              <option value="home-living">Home & Living</option>
              <option value="gifts">Gifts</option>
            </select>
          </div>

          <div className="px-5 py-3 border-b border-white/10 font-semibold text-[#D6AD55]">
            Catalog Items ({filteredProducts.length})
          </div>

          {filteredProducts.length === 0 ? (
            <p className="p-6 text-center text-white/60">
              Koi product match nahi hua.
            </p>
          ) : (
            <div className="max-h-[540px] overflow-y-auto divide-y divide-white/10">
              {filteredProducts.map((product) => {
                const isEditing = editingId === product.id;
                const ext = product as Product & {
                  original_sku?: string;
                  profit_pkr?: number;
                  images?: string[];
                };
                const imgCount =
                  Array.isArray(ext.images) && ext.images.length > 0
                    ? ext.images.length
                    : 1;

                return (
                  <div key={product.id} className="px-5 py-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={product.image_url}
                          alt={product.name}
                          className="w-11 h-11 object-cover border border-white/10 shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="font-semibold text-white truncate">
                            {product.name}
                          </p>
                          <p className="text-white/60 text-[11px]">
                            {product.sku}
                            {ext.original_sku ? ` · Orig SKU: ${ext.original_sku}` : ''} ·{' '}
                            {product.brand} · {product.category_slug} · {imgCount} img
                            {typeof ext.profit_pkr === 'number'
                              ? ` · Profit: PKR ${ext.profit_pkr}`
                              : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                        <div className="inline-flex items-center border border-white/15 bg-[#101010]">
                          <button
                            type="button"
                            onClick={() => handleStockAdjust(product, -1)}
                            className="px-2.5 py-1 hover:bg-white/10"
                            aria-label={`Decrease stock for ${product.name}`}
                          >
                            -
                          </button>
                          <span className="px-2.5 py-1 tabular-nums text-white/85">
                            Stock: {product.stock}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleStockAdjust(product, 1)}
                            className="px-2.5 py-1 hover:bg-white/10"
                            aria-label={`Increase stock for ${product.name}`}
                          >
                            +
                          </button>
                        </div>

                        <span className="font-semibold tabular-nums text-[#D6AD55]">
                          {formatMoney(product.selling_price_pkr, currency, {
                            currency_rates_from_pkr: { PKR: 1 },
                          } as never)}
                        </span>

                        <button
                          type="button"
                          onClick={() =>
                            isEditing ? cancelEditing() : startEditing(product)
                          }
                          className="px-2.5 py-1.5 border border-[#D6AD55]/50 text-[#D6AD55] hover:bg-[#D6AD55]/10 inline-flex items-center gap-1"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          {isEditing ? 'Close' : 'Edit'}
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDelete(product)}
                          aria-label={`Delete ${product.name}`}
                          className="p-2 border border-white/15 text-red-400 hover:bg-red-950/40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {isEditing && (
                      <div className="bg-[#121212] border border-[#D6AD55]/35 p-4 space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                          <input
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            placeholder="Product Name"
                            className="bg-[#101010] border border-white/15 px-3 py-1.5 text-white"
                          />
                          <input
                            value={editOriginalSku}
                            onChange={(e) => setEditOriginalSku(e.target.value)}
                            placeholder="Original / Supplier SKU"
                            className="bg-[#101010] border border-white/15 px-3 py-1.5 text-white"
                          />
                          <input
                            value={editBrand}
                            onChange={(e) => setEditBrand(e.target.value)}
                            placeholder="Brand"
                            className="bg-[#101010] border border-white/15 px-3 py-1.5 text-white"
                          />
                          <select
                            value={editCategory}
                            onChange={(e) => setEditCategory(e.target.value)}
                            className="bg-[#101010] border border-white/15 px-3 py-1.5 text-white"
                          >
                            <option value="watches">Watches</option>
                            <option value="bags">Bags</option>
                            <option value="perfumes">Perfumes</option>
                            <option value="women">Women</option>
                            <option value="men">Men</option>
                            <option value="shoes">Shoes</option>
                            <option value="home-living">Home & Living</option>
                            <option value="gifts">Gifts</option>
                          </select>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                          <input
                            type="number"
                            min={0}
                            value={editCostPkr}
                            onChange={(e) => setEditCostPkr(e.target.value)}
                            placeholder="Base / Cost Price (PKR)"
                            className="bg-[#101010] border border-white/15 px-3 py-1.5 text-white"
                          />
                          <input
                            type="number"
                            min={0}
                            value={editProfitPkr}
                            onChange={(e) => setEditProfitPkr(e.target.value)}
                            placeholder="Profit Margin (PKR)"
                            className="bg-[#101010] border border-white/15 px-3 py-1.5 text-white"
                          />
                          <input
                            type="number"
                            min={0}
                            value={editStock}
                            onChange={(e) => setEditStock(e.target.value)}
                            placeholder="Stock"
                            className="bg-[#101010] border border-white/15 px-3 py-1.5 text-white"
                          />
                          <div className="bg-[#101010] border border-[#D6AD55]/40 px-3 py-1.5 flex items-center justify-between">
                            <span className="text-white/65">Sale Price:</span>
                            <span className="font-semibold text-[#D6AD55] tabular-nums">
                              PKR {editSellingPrice.toLocaleString()}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-col sm:flex-row gap-2.5 items-start">
                          <textarea
                            rows={2}
                            value={editImagesText}
                            onChange={(e) => setEditImagesText(e.target.value)}
                            placeholder="Multi Images URLs (har nayi line ya comma ke baad ek image link)"
                            className="flex-1 w-full bg-[#101010] border border-white/15 px-3 py-1.5 text-white"
                          />
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => saveEditedProduct(product)}
                              className="px-3.5 py-1.5 bg-[#D6AD55] text-[#101010] font-semibold hover:bg-[#C29940] inline-flex items-center gap-1"
                            >
                              <Check className="w-3.5 h-3.5" /> Save
                            </button>
                            <button
                              type="button"
                              onClick={cancelEditing}
                              className="px-3 py-1.5 border border-white/15 text-white/80 hover:bg-white/10 inline-flex items-center gap-1"
                            >
                              <X className="w-3.5 h-3.5" /> Cancel
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

export default AdminDashboard;
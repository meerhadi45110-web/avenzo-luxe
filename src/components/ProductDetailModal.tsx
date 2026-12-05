import { useEffect, useMemo, useState } from 'react';
import { Bell, Check, Copy, Film, Heart, Scale, Share2, ShieldCheck, Star, Truck, X } from 'lucide-react';
import type { CurrencyCode, Product, ProductReview, SiteSettings } from '../shared/types';
import { formatMoney } from '../utils/currency';

interface ProductDetailModalProps {
  product: Product | null;
  allProducts?: Product[];
  currency: CurrencyCode;
  settings: SiteSettings;
  isWishlisted: boolean;
  isCompared: boolean;
  canSeeSupplierSku?: boolean;
  authToken: string | null;
  userEmail?: string;
  onClose: () => void;
  onSelectProduct?: (product: Product) => void;
  onAddToCart: (product: Product, size: string, color: string, giftWrap: boolean) => void;
  onToggleWishlist: (productId: number) => void;
  onToggleCompare: (product: Product) => void;
}

export function ProductDetailModal({
  product,
  allProducts = [],
  currency,
  settings,
  isWishlisted,
  isCompared,
  canSeeSupplierSku = false,
  authToken,
  userEmail = '',
  onClose,
  onSelectProduct,
  onAddToCart,
  onToggleWishlist,
  onToggleCompare,
}: ProductDetailModalProps) {
  const [selectedSize, setSelectedSize] = useState('');
  const [selectedColor, setSelectedColor] = useState('');
  const [activeImage, setActiveImage] = useState('');
  const [zoomed, setZoomed] = useState(false);
  const [activeTab, setActiveTab] = useState<'specs' | 'delivery' | 'reviews'>('specs');
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewMessage, setReviewMessage] = useState('');
  const [alertEmail, setAlertEmail] = useState(userEmail);
  const [alertMsg, setAlertMsg] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  void canSeeSupplierSku;

  useEffect(() => {
    if (!product) return;
    setSelectedSize(product.sizes[0] || 'Standard');
    setSelectedColor(product.colors[0] || 'Signature');
    setActiveImage(product.image_url);
    setZoomed(false);
    setActiveTab('specs');
    setReviewMessage('');
    setAlertMsg('');
    if (userEmail) setAlertEmail(userEmail);
    fetch(`/api/products/${product.id}/reviews`)
      .then((r) => r.json())
      .then((d) => setReviews(d.reviews || []))
      .catch(() => setReviews([]));
  }, [product, userEmail]);

  // Product Schema.org JSON-LD for rich search snippets
  useEffect(() => {
    const scriptId = 'avenzo-product-jsonld';
    let script = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (!product) {
      if (script) script.remove();
      return;
    }
    if (!script) {
      script = document.createElement('script');
      script.id = scriptId;
      script.type = 'application/ld+json';
      document.head.appendChild(script);
    }
    script.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: product.name,
      sku: product.sku,
      brand: { '@type': 'Brand', name: product.brand },
      description: product.description,
      image: [product.image_url, ...(product.gallery || [])],
      offers: {
        '@type': 'Offer',
        priceCurrency: 'PKR',
        price: product.selling_price_pkr,
        availability: product.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      },
      aggregateRating: {
        '@type': 'AggregateRating',
        ratingValue: product.rating_avg || 5,
        reviewCount: Math.max(1, product.rating_count || 1),
      },
    });
    return () => {
      document.getElementById(scriptId)?.remove();
    };
  }, [product]);

  const similarProducts = useMemo(() => {
    if (!product) return [];
    return allProducts
      .filter((p) => p.id !== product.id && (p.category_slug === product.category_slug || p.brand === product.brand))
      .slice(0, 3);
  }, [allProducts, product]);

  const frequentlyBought = useMemo(() => {
    if (!product) return [];
    const companions = allProducts.filter((p) => p.id !== product.id && p.stock > 0 && p.category_slug !== product.category_slug);
    return companions.slice(0, 2);
  }, [allProducts, product]);

  if (!product) return null;

  const galleryImages = product.gallery && product.gallery.length > 0 ? product.gallery : [product.image_url];
  const activeVariant =
    product.variants?.find((v) => v.size === selectedSize && v.color === selectedColor) || null;
  const effectivePricePkr = activeVariant
    ? Math.max(100, product.selling_price_pkr + Number(activeVariant.price_delta_pkr || 0))
    : product.selling_price_pkr;
  const effectiveStock = activeVariant ? Math.min(product.stock, activeVariant.stock) : product.stock;
  const discountPct =
    product.original_price_pkr > effectivePricePkr
      ? Math.round(((product.original_price_pkr - effectivePricePkr) / product.original_price_pkr) * 100)
      : 0;

  async function submitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!product) return;
    if (!authToken) {
      setReviewMessage('Please sign in to post a customer review.');
      return;
    }
    const res = await fetch(`/api/products/${product.id}/reviews`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ rating: reviewRating, comment: reviewComment }),
    });
    const data = await res.json();
    if (!res.ok) {
      setReviewMessage(data.error || 'Could not submit review.');
      return;
    }
    setReviews(data.reviews || []);
    setReviewComment('');
    setReviewMessage('Thank you. Your review has been published.');
  }

  async function subscribeAlert(alertType: 'price_drop' | 'back_in_stock') {
    if (!product) return;
    setAlertMsg('');
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    const res = await fetch(`/api/products/${product.id}/alert`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ email: alertEmail, alert_type: alertType, target_price_pkr: effectivePricePkr }),
    });
    const data = await res.json();
    setAlertMsg(data.message || data.error || 'Request submitted.');
  }

  const shareUrl = `${window.location.origin}/?sku=${encodeURIComponent(product.sku)}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={product.name}
    >
      <div className="relative w-full max-w-5xl bg-white border border-black/10 shadow-2xl overflow-hidden my-auto max-h-[94vh] overflow-y-auto">
        <button
          onClick={onClose}
          aria-label="Close product details"
          className="absolute right-4 top-4 z-10 w-10 h-10 flex items-center justify-center bg-white/90 border border-black/10 text-[#101010] hover:bg-[#101010] hover:text-white transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          {/* Left Studio Gallery */}
          <div className="lg:col-span-6 bg-[#F7F4ED] p-6 flex flex-col justify-between">
            <div>
              <div
                onClick={() => setZoomed((z) => !z)}
                className="relative aspect-[4/3] overflow-hidden bg-[#ECE7DC] cursor-zoom-in border border-black/5"
                title="Click to toggle studio zoom"
              >
                <img
                  src={activeImage || product.image_url}
                  alt={product.name}
                  referrerPolicy="no-referrer"
                  className={`w-full h-full object-cover transition-transform duration-300 ${
                    zoomed ? 'scale-150' : 'scale-100 hover:scale-105'
                  }`}
                />
              </div>

              {/* Multi-image gallery strip */}
              {galleryImages.length > 1 && (
                <div className="mt-3 flex items-center gap-2 overflow-x-auto">
                  {galleryImages.map((imgUrl, idx) => (
                    <button
                      key={`${imgUrl}-${idx}`}
                      onClick={() => setActiveImage(imgUrl)}
                      className={`w-16 h-12 overflow-hidden border shrink-0 ${
                        activeImage === imgUrl ? 'border-[#101010] ring-1 ring-[#D6AD55]' : 'border-black/10 opacity-70 hover:opacity-100'
                      }`}
                    >
                      <img src={imgUrl} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              )}

              {product.video_url && (
                <a
                  href={product.video_url}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-[#9E7823] hover:underline"
                >
                  <Film className="w-3.5 h-3.5" /> View Atelier Product Video
                </a>
              )}
            </div>

            <div className="mt-4 flex items-center justify-between text-xs text-[#242424]">
              <span>Click image to {zoomed ? 'reset' : 'zoom 1.5×'}</span>
              <span className="font-mono-tabular">SKU {product.sku}</span>
            </div>

            {/* Detail Tabs */}
            <div className="mt-5 border-t border-black/10 pt-4">
              <div className="flex items-center gap-6 border-b border-black/10 pb-2 text-xs font-medium">
                <button
                  onClick={() => setActiveTab('specs')}
                  className={`pb-2 -mb-[9px] transition-colors whitespace-nowrap ${
                    activeTab === 'specs' ? 'border-b-2 border-[#101010] text-[#101010]' : 'text-[#242424]/60 hover:text-[#101010]'
                  }`}
                >
                  Specifications
                </button>
                <button
                  onClick={() => setActiveTab('delivery')}
                  className={`pb-2 -mb-[9px] transition-colors whitespace-nowrap ${
                    activeTab === 'delivery' ? 'border-b-2 border-[#101010] text-[#101010]' : 'text-[#242424]/60 hover:text-[#101010]'
                  }`}
                >
                  Delivery & Returns
                </button>
                <button
                  onClick={() => setActiveTab('reviews')}
                  className={`pb-2 -mb-[9px] transition-colors whitespace-nowrap ${
                    activeTab === 'reviews' ? 'border-b-2 border-[#101010] text-[#101010]' : 'text-[#242424]/60 hover:text-[#101010]'
                  }`}
                >
                  Reviews ({reviews.length})
                </button>
              </div>

              {activeTab === 'specs' && (
                <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                  {Object.entries(product.specs).map(([k, v]) => (
                    <div key={k} className="border-b border-black/5 pb-1.5">
                      <dt className="text-[#242424]/60">{k}</dt>
                      <dd className="font-medium text-[#101010] mt-0.5">{v}</dd>
                    </div>
                  ))}
                  <div className="border-b border-black/5 pb-1.5">
                    <dt className="text-[#242424]/60">Weight</dt>
                    <dd className="font-medium text-[#101010] mt-0.5 tabular-nums">{product.weight_kg} kg</dd>
                  </div>
                </dl>
              )}

              {activeTab === 'delivery' && (
                <div className="mt-4 space-y-3 text-xs text-[#242424] leading-relaxed">
                  <div className="flex items-start gap-2.5">
                    <Truck className="w-4 h-4 text-[#D6AD55] shrink-0 mt-0.5" />
                    <p>{product.delivery_info}</p>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <ShieldCheck className="w-4 h-4 text-[#D6AD55] shrink-0 mt-0.5" />
                    <p>{product.return_info}</p>
                  </div>
                </div>
              )}

              {activeTab === 'reviews' && (
                <div className="mt-4 space-y-4 max-h-56 overflow-y-auto pr-1">
                  {reviews.length === 0 ? (
                    <p className="text-xs text-[#242424]/70">No customer reviews yet for this piece.</p>
                  ) : (
                    reviews.map((rev) => (
                      <div key={rev.id} className="border-b border-black/10 pb-3 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[#101010]">{rev.author_name}</span>
                          <span className="inline-flex items-center gap-1 text-[#D6AD55] tabular-nums">
                            <Star className="w-3.5 h-3.5 fill-[#D6AD55]" /> {rev.rating}.0
                          </span>
                        </div>
                        <p className="mt-1 text-[#242424] leading-relaxed">{rev.comment}</p>
                        {rev.verified_purchase ? (
                          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 mt-1">
                            <Check className="w-3 h-3" /> Verified Purchase
                          </span>
                        ) : null}
                      </div>
                    ))
                  )}

                  <form onSubmit={submitReview} className="pt-2 space-y-2 border-t border-black/10">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-medium text-[#101010]">Add your review</label>
                      <select
                        value={reviewRating}
                        onChange={(e) => setReviewRating(Number(e.target.value))}
                        className="border border-black/15 px-2 py-1 text-xs bg-white"
                      >
                        <option value={5}>5 Stars</option>
                        <option value={4}>4 Stars</option>
                        <option value={3}>3 Stars</option>
                        <option value={2}>2 Stars</option>
                        <option value={1}>1 Star</option>
                      </select>
                    </div>
                    <textarea
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      placeholder="Share your impression of craftsmanship and delivery..."
                      rows={2}
                      className="w-full border border-black/15 p-2 text-xs focus:outline-none focus:border-[#101010]"
                    />
                    <button
                      type="submit"
                      className="px-4 py-1.5 bg-[#101010] text-white text-xs font-medium hover:bg-[#242424] transition-colors"
                    >
                      Submit Review
                    </button>
                    {reviewMessage && <p className="text-[11px] text-[#242424]">{reviewMessage}</p>}
                  </form>
                </div>
              )}
            </div>
          </div>

          {/* Right Contiguous Purchase Module */}
          <div className="lg:col-span-6 p-8 flex flex-col justify-between bg-white">
            <div>
              <div className="flex items-center gap-2 text-xs text-[#242424]/70">
                <span className="font-medium tracking-wider uppercase">{product.brand}</span>
                <span aria-hidden="true">·</span>
                <span>{product.subcategory}</span>
                {product.badge !== 'None' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#9E7823] font-medium">{product.badge}</span>
                  </>
                )}
              </div>

              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#101010] mt-2 leading-tight">
                {product.name}
              </h2>

              <div className="mt-4 flex items-baseline gap-3">
                <span className="text-2xl font-semibold text-[#101010] tabular-nums">
                  {formatMoney(effectivePricePkr, currency, settings)}
                </span>
                {activeVariant && activeVariant.price_delta_pkr !== 0 && (
                  <span className="text-[11px] font-medium text-[#9E7823] tabular-nums">
                    ({activeVariant.price_delta_pkr > 0 ? '+' : ''}
                    {formatMoney(activeVariant.price_delta_pkr, currency, settings)} edition)
                  </span>
                )}
                {discountPct > 0 && (
                  <>
                    <span className="text-sm text-[#242424]/50 line-through tabular-nums">
                      {formatMoney(product.original_price_pkr, currency, settings)}
                    </span>
                    <span className="text-xs font-medium text-[#9E7823] tabular-nums">Save {discountPct}%</span>
                  </>
                )}
              </div>

              <p className="mt-4 text-sm text-[#242424] leading-relaxed">{product.description}</p>

              <div className="mt-6">
                <span className="block text-xs font-medium text-[#101010] mb-2">Size / Edition</span>
                <div className="flex flex-wrap gap-2">
                  {product.sizes.map((size) => (
                    <button
                      key={size}
                      onClick={() => setSelectedSize(size)}
                      className={`px-3.5 py-2 text-xs font-medium border transition-colors ${
                        selectedSize === size
                          ? 'border-[#101010] bg-[#101010] text-white'
                          : 'border-black/15 text-[#101010] hover:border-[#101010]'
                      }`}
                    >
                      {size}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-5">
                <span className="block text-xs font-medium text-[#101010] mb-2">Finish / Color</span>
                <div className="flex flex-wrap gap-2">
                  {product.colors.map((color) => (
                    <button
                      key={color}
                      onClick={() => setSelectedColor(color)}
                      className={`px-3.5 py-2 text-xs font-medium border transition-colors ${
                        selectedColor === color
                          ? 'border-[#101010] bg-[#F7F4ED] text-[#101010]'
                          : 'border-black/15 text-[#242424] hover:border-[#101010]'
                      }`}
                    >
                      {color}
                    </button>
                  ))}
                </div>
              </div>

              {/* Price-Drop & Back-in-Stock Alerts */}
              <div className="mt-5 p-3 bg-[#F7F4ED] border border-black/10 space-y-2 text-xs">
                <p className="font-semibold text-[#101010] flex items-center gap-1.5">
                  <Bell className="w-3.5 h-3.5 text-[#9E7823]" />
                  {effectiveStock <= 0 ? 'Notify Me When Back in Stock' : 'Price-Drop & Restock Alerts'}
                </p>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="email"
                    value={alertEmail}
                    onChange={(e) => setAlertEmail(e.target.value)}
                    placeholder="Your email for alerts"
                    className="flex-1 min-w-[160px] border border-black/15 px-2.5 py-1.5 bg-white text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => subscribeAlert(effectiveStock <= 0 ? 'back_in_stock' : 'price_drop')}
                    className="px-3 py-1.5 bg-[#101010] text-white text-[11px] font-medium hover:bg-[#242424]"
                  >
                    {effectiveStock <= 0 ? 'Restock Alert' : 'Price-Drop Alert'}
                  </button>
                </div>
                {alertMsg && <p className="text-[11px] text-emerald-700">{alertMsg}</p>}
              </div>
            </div>

            <div className="mt-6 pt-5 border-t border-black/10 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className={effectiveStock > 0 ? 'text-emerald-700 font-medium' : 'text-red-700 font-medium'}>
                  {effectiveStock > 5
                    ? `In Stock (${effectiveStock} ready for dispatch)`
                    : effectiveStock > 0
                    ? `Low Stock — Only ${effectiveStock} remaining`
                    : 'Selected Variant Out of Stock'}
                </span>
                <span className="text-[#242424]/70 tabular-nums">Rating {product.rating_avg} / 5.0</span>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  disabled={effectiveStock <= 0}
                  onClick={() => {
                    onAddToCart(product, selectedSize, selectedColor, false);
                    onClose();
                  }}
                  className="flex-1 py-3.5 px-6 bg-[#101010] text-white text-xs font-semibold tracking-wider uppercase hover:bg-[#242424] disabled:opacity-40 transition-colors"
                >
                  {effectiveStock > 0 ? 'Add to Shopping Bag' : 'Out of Stock'}
                </button>
                <button
                  onClick={() => onToggleWishlist(product.id)}
                  aria-label="Toggle wishlist"
                  className={`p-3.5 border transition-colors ${
                    isWishlisted ? 'border-[#D6AD55] bg-[#F7F4ED] text-[#9E7823]' : 'border-black/15 text-[#101010] hover:border-[#101010]'
                  }`}
                >
                  <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-[#D6AD55]' : ''}`} />
                </button>
                <button
                  onClick={() => onToggleCompare(product)}
                  aria-label="Toggle compare"
                  className={`p-3.5 border transition-colors ${
                    isCompared ? 'border-[#101010] bg-[#101010] text-white' : 'border-black/15 text-[#101010] hover:border-[#101010]'
                  }`}
                  title="Compare product"
                >
                  <Scale className="w-4 h-4" />
                </button>
              </div>

              {/* Social Sharing */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-[11px] text-[#242424]/75">
                <span className="inline-flex items-center gap-1">
                  <Share2 className="w-3 h-3" /> Share Piece:
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(shareUrl).then(() => {
                        setCopiedLink(true);
                        setTimeout(() => setCopiedLink(false), 2000);
                      });
                    }}
                    className="px-2.5 py-1 border border-black/15 hover:border-[#101010] inline-flex items-center gap-1 text-[#101010]"
                  >
                    <Copy className="w-3 h-3" /> {copiedLink ? 'Copied' : 'Copy Link'}
                  </button>
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(`Explore ${product.name} at AVENZO LUXE: ${shareUrl}`)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="px-2.5 py-1 border border-black/15 hover:border-[#101010] text-[#101010]"
                  >
                    WhatsApp
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Frequently Bought Together & Similar Pieces */}
        {(frequentlyBought.length > 0 || similarProducts.length > 0) && (
          <div className="border-t border-black/10 bg-[#F7F4ED] p-6 grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
            {frequentlyBought.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-semibold text-[#101010]">Frequently Bought Together</h3>
                  {effectiveStock > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        onAddToCart(product, selectedSize, selectedColor, false);
                        frequentlyBought.forEach((comp) =>
                          onAddToCart(comp, comp.sizes[0] || 'Standard', comp.colors[0] || 'Signature', false)
                        );
                        onClose();
                      }}
                      className="px-3 py-1 bg-[#D6AD55] text-[#101010] font-semibold hover:bg-[#C29940]"
                    >
                      Add Pairing Set
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {frequentlyBought.map((comp) => (
                    <button
                      key={comp.id}
                      type="button"
                      onClick={() => onSelectProduct?.(comp)}
                      className="bg-white border border-black/10 p-2.5 flex items-center gap-2.5 text-left hover:border-[#101010]"
                    >
                      <img src={comp.image_url} alt={comp.name} referrerPolicy="no-referrer" className="w-12 h-12 object-cover shrink-0" />
                      <div className="min-w-0">
                        <p className="font-semibold text-[#101010] truncate">{comp.name}</p>
                        <p className="text-[#9E7823] tabular-nums mt-0.5">{formatMoney(comp.selling_price_pkr, currency, settings)}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {similarProducts.length > 0 && (
              <div className="space-y-3">
                <h3 className="font-display text-base font-semibold text-[#101010]">Similar Curated Pieces</h3>
                <div className="grid grid-cols-3 gap-3">
                  {similarProducts.map((sim) => (
                    <button
                      key={sim.id}
                      type="button"
                      onClick={() => onSelectProduct?.(sim)}
                      className="bg-white border border-black/10 p-2 text-left hover:border-[#101010]"
                    >
                      <img src={sim.image_url} alt={sim.name} referrerPolicy="no-referrer" className="w-full h-14 object-cover mb-1.5" />
                      <p className="font-semibold text-[#101010] truncate">{sim.name}</p>
                      <p className="text-[11px] text-[#242424]/70 tabular-nums">{formatMoney(sim.selling_price_pkr, currency, settings)}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
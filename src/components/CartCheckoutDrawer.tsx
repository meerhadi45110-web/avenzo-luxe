import { useEffect, useState } from 'react';
import {
  Bookmark,
  CheckCircle2,
  ExternalLink,
  Lock,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import type { CartItem, CountryCode, CurrencyCode, Order, SiteSettings, UserProfile } from '../shared/types';
import { formatMoney } from '../utils/currency';

const WHATSAPP_NUMBER = '923048344478'; // 0304 8344478

interface CartCheckoutDrawerProps {
  open: boolean;
  items: CartItem[];
  savedForLater?: CartItem[];
  currency: CurrencyCode;
  country: CountryCode;
  settings: SiteSettings;
  user: UserProfile | null;
  authToken: string | null;
  onClose: () => void;
  onUpdateQty: (index: number, delta: number) => void;
  onRemoveItem: (index: number) => void;
  onSaveForLater?: (index: number) => void;
  onMoveToBag?: (index: number) => void;
  onRemoveSaved?: (index: number) => void;
  onClearCart: () => void;
  onOrderCreated: (order: Order) => void;
}

export function CartCheckoutDrawer({
  open,
  items,
  savedForLater = [],
  currency,
  settings,
  user,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onSaveForLater,
  onMoveToBag,
  onRemoveSaved,
  onClearCart,
  onOrderCreated,
}: CartCheckoutDrawerProps) {
  const [step, setStep] = useState<'bag' | 'checkout' | 'receipt'>('bag');

  const [customerName, setCustomerName] = useState(user?.full_name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState(user?.mobile || '');
  const destCountry: CountryCode = 'PK';
  const [city, setCity] = useState('Lahore');
  const [address, setAddress] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [cartReminderConsent, setCartReminderConsent] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('Cash on Delivery');
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);
  const [whatsappUrl, setWhatsappUrl] = useState('');

  useEffect(() => {
    if (user) {
      setCustomerName((prev) => prev || user.full_name || '');
      setEmail((prev) => prev || user.email || '');
      setPhone((prev) => prev || user.mobile || '');
    }
  }, [user]);

  const getItemUnitPricePkr = (it: CartItem) => {
    const v = it.product.variants?.find(
      (variant) => variant.size === it.selectedSize && variant.color === it.selectedColor
    );
    return v
      ? Math.max(100, it.product.selling_price_pkr + Number(v.price_delta_pkr || 0))
      : it.product.selling_price_pkr;
  };

  const subtotalPkr = items.reduce((sum, it) => sum + getItemUnitPricePkr(it) * it.quantity, 0);
  const totalWeightKg = items.reduce((sum, it) => sum + (it.product.weight_kg || 0.5) * it.quantity, 0);
  const netAfterDiscount = subtotalPkr;

  if (!open) return null;

  const markazDeliveryFeePkr = Number(settings.pk_standard_delivery_pkr ?? 125);
  const deliveryFeePkr = items.length === 0 ? 0 : Math.max(0, markazDeliveryFeePkr);
  const taxPkr = 0;
  const finalTotalPkr = netAfterDiscount + deliveryFeePkr + taxPkr;

  const paymentOptions = ['Cash on Delivery'];

  function buildWhatsAppOrderMessage(params: {
    orderCode: string;
    name: string;
    mobile: string;
    customerEmail: string;
    orderCity: string;
    streetAddress: string;
    zip: string;
    cartItems: CartItem[];
    subTotal: number;
    delivery: number;
    total: number;
    payMethod: string;
    reminderOptIn: boolean;
  }) {
    const itemLines = params.cartItems.map((it, idx) => {
      const unitPrice = getItemUnitPricePkr(it);
      const lineTotal = unitPrice * it.quantity;
      const details = [it.selectedSize, it.selectedColor, it.giftWrap ? 'Gift Box' : '']
        .filter(Boolean)
        .join(' · ');
      return `${idx + 1}. ${it.product.name} (${it.product.brand}) - ${details} x${it.quantity} = PKR ${lineTotal.toLocaleString()}`;
    });

    return [
      'Assalam-o-Alaikum AVENZO LUXE, new order request:',
      '',
      `Order Ref: ${params.orderCode}`,
      'Items:',
      ...itemLines,
      '',
      `Subtotal: PKR ${params.subTotal.toLocaleString()}`,
      `Delivery: ${params.delivery === 0 ? 'Free' : `PKR ${params.delivery.toLocaleString()}`}`,
      `Total Payable: PKR ${params.total.toLocaleString()}`,
      `Payment: ${params.payMethod}`,
      '',
      'Customer Details:',
      `Name: ${params.name}`,
      `Phone: ${params.mobile}`,
      ...(params.customerEmail ? [`Email: ${params.customerEmail}`] : []),
      `City: ${params.orderCity}, Pakistan`,
      `Address: ${params.streetAddress}${params.zip ? ` (${params.zip})` : ''}`,
      ...(params.reminderOptIn ? ['Notifications: Opted in for restock/bag alerts'] : []),
    ].join('\n');
  }

  function placeOrder(e: React.FormEvent) {
    e.preventDefault();
    setCheckoutError('');

    const finalName = (customerName || user?.full_name || '').trim();
    const finalPhone = (phone || user?.mobile || '').trim();
    const finalEmail = (email || user?.email || '').trim();
    const finalCity = city.trim();
    const finalAddress = address.trim();

    if (items.length === 0) {
      setCheckoutError('Your bag is empty.');
      return;
    }
    if (!finalName || !finalPhone || !finalCity || !finalAddress) {
      setCheckoutError('Please fill in your name, mobile number, city, and street address.');
      return;
    }

    setSubmitting(true);
    try {
      const orderCode = `AVZ-${Date.now().toString().slice(-6)}`;
      const message = buildWhatsAppOrderMessage({
        orderCode,
        name: finalName,
        mobile: finalPhone,
        customerEmail: finalEmail,
        orderCity: finalCity,
        streetAddress: finalAddress,
        zip: postalCode.trim(),
        cartItems: items,
        subTotal: subtotalPkr,
        delivery: deliveryFeePkr,
        total: finalTotalPkr,
        payMethod: paymentMethod,
        reminderOptIn: cartReminderConsent,
      });

      const waLink = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
      setWhatsappUrl(waLink);

      const localOrder = {
        id: Date.now(),
        order_code: orderCode,
        order_status: 'Pending',
        courier_name: 'Nationwide Courier (PK)',
        tracking_number: '',
        customer_name: finalName,
        email: finalEmail,
        phone: finalPhone,
        country: destCountry,
        city: finalCity,
        address: finalAddress,
        postal_code: postalCode.trim(),
        payment_method: paymentMethod,
        payment_status: 'Pending',
        risk_flag: 'Normal',
        estimated_delivery: '2-3 working days',
        total_pkr: finalTotalPkr,
        currency,
        created_at: new Date().toISOString(),
        items: items.map((it) => ({
          product_id: it.product.id,
          sku: it.product.sku || `AVZ-${it.product.id}`,
          image_url: it.product.image_url,
          name: it.product.name,
          brand: it.product.brand,
          quantity: it.quantity,
          unit_price_pkr: getItemUnitPricePkr(it),
          selectedSize: it.selectedSize,
          selectedColor: it.selectedColor,
          giftWrap: it.giftWrap,
        })),
      } as unknown as Order;

      setConfirmedOrder(localOrder);
      onOrderCreated(localOrder);
      onClearCart();
      setStep('receipt');
      window.open(waLink, '_blank', 'noopener,noreferrer');
    } catch {
      setCheckoutError('Could not open WhatsApp order link.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60" role="dialog" aria-modal="true" aria-label="Shopping Bag">
      <div className="w-full max-w-lg bg-white h-full flex flex-col shadow-2xl border-l border-black/10">
        <div className="px-6 py-5 border-b border-black/10 flex items-center justify-between bg-[#101010] text-white">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-4 h-4 text-[#D6AD55]" />
            <h2 className="font-display text-lg font-medium tracking-wide">
              {step === 'bag'
                ? `Shopping Bag (${items.reduce((a, b) => a + b.quantity, 0)})`
                : step === 'checkout'
                  ? 'WhatsApp Checkout'
                  : 'Order Ready on WhatsApp'}
            </h2>
          </div>
          <button
            onClick={() => {
              setStep('bag');
              onClose();
            }}
            aria-label="Close bag"
            className="w-9 h-9 flex items-center justify-center hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {step === 'bag' && (
            <>
              {items.length === 0 ? (
                <div className="py-16 text-center space-y-4">
                  <ShoppingBag className="w-10 h-10 mx-auto text-[#242424]/30" />
                  <p className="font-display text-xl text-[#101010]">Your AVENZO LUXE bag is empty.</p>
                  <p className="text-xs text-[#242424]/70">Explore curated watches, Italian leather bags, and extrait fragrances.</p>
                </div>
              ) : (
                <div className="space-y-5">
                  {items.map((item, idx) => (
                    <div
                      key={`${item.product.id}-${item.selectedSize}-${item.selectedColor}`}
                      className="flex gap-4 pb-5 border-b border-black/10"
                    >
                      <img
                        src={item.product.image_url}
                        alt={item.product.name}
                        referrerPolicy="no-referrer"
                        className="w-20 h-20 object-cover bg-[#F7F4ED] shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-[11px] uppercase tracking-wider text-[#242424]/60">{item.product.brand}</p>
                            <h3 className="text-sm font-semibold text-[#101010] truncate">{item.product.name}</h3>
                            <p className="text-xs text-[#242424]/70 mt-0.5">
                              {item.selectedSize} · {item.selectedColor}
                              {item.giftWrap ? ' · Gift Box' : ''}
                            </p>
                          </div>
                          <button
                            onClick={() => onRemoveItem(idx)}
                            aria-label="Remove item"
                            className="text-[#242424]/50 hover:text-red-700 p-1"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="mt-3 flex items-center justify-between gap-2">
                          <div className="inline-flex items-center border border-black/15">
                            <button
                              onClick={() => onUpdateQty(idx, -1)}
                              aria-label="Decrease quantity"
                              className="w-8 h-8 flex items-center justify-center hover:bg-[#F7F4ED]"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-8 text-center text-xs font-medium tabular-nums">{item.quantity}</span>
                            <button
                              onClick={() => onUpdateQty(idx, 1)}
                              aria-label="Increase quantity"
                              className="w-8 h-8 flex items-center justify-center hover:bg-[#F7F4ED]"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                          <div className="flex items-center gap-3">
                            {onSaveForLater && (
                              <button
                                type="button"
                                onClick={() => onSaveForLater(idx)}
                                className="text-[11px] text-[#9E7823] hover:underline inline-flex items-center gap-1"
                              >
                                <Bookmark className="w-3 h-3" /> Save for Later
                              </button>
                            )}
                            <span className="text-sm font-semibold text-[#101010] tabular-nums">
                              {formatMoney(getItemUnitPricePkr(item) * item.quantity, currency, settings)}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {savedForLater.length > 0 && (
                <div className="mt-8 pt-5 border-t border-black/10 space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#9E7823]">
                    Saved for Later ({savedForLater.length})
                  </p>
                  {savedForLater.map((sv, sIdx) => (
                    <div key={`${sv.product.id}-${sv.selectedSize}-${sIdx}`} className="flex items-center gap-3 p-2.5 bg-[#F7F4ED] text-xs">
                      <img
                        src={sv.product.image_url}
                        alt={sv.product.name}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 object-cover shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-[#101010] truncate">{sv.product.name}</p>
                        <p className="text-[#242424]/70 tabular-nums">{formatMoney(getItemUnitPricePkr(sv), currency, settings)}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {onMoveToBag && (
                          <button type="button" onClick={() => onMoveToBag(sIdx)} className="px-2.5 py-1 bg-[#101010] text-white">
                            Move to Bag
                          </button>
                        )}
                        {onRemoveSaved && (
                          <button type="button" onClick={() => onRemoveSaved(sIdx)} className="text-red-700 hover:underline">
                            Remove
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {step === 'checkout' && (
            <form id="avenzo-checkout-form" onSubmit={placeOrder} className="space-y-4">
              <div className="bg-[#F7F4ED] p-3 text-xs text-[#242424] flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#D6AD55] shrink-0" />
                <span>Direct WhatsApp Checkout · Order details open directly on WhatsApp (0304 8344478) with Cash on Delivery.</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#101010] mb-1">Full Name *</label>
                  <input
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Ayesha Malik"
                    className="w-full border border-black/15 px-3 py-2 text-xs focus:outline-none focus:border-[#101010]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#101010] mb-1">Mobile Number *</label>
                  <input
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+92 300 0000000"
                    className="w-full border border-black/15 px-3 py-2 text-xs focus:outline-none focus:border-[#101010]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#101010] mb-1">Email Address (Optional)</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="client@example.com"
                  className="w-full border border-black/15 px-3 py-2 text-xs focus:outline-none focus:border-[#101010]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#101010] mb-1">Destination Country *</label>
                  <select
                    value="PK"
                    onChange={() => {}}
                    className="w-full border border-black/15 px-3 py-2 text-xs bg-white focus:outline-none focus:border-[#101010]"
                  >
                    <option value="PK">Pakistan</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#101010] mb-1">City *</label>
                  <input
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full border border-black/15 px-3 py-2 text-xs focus:outline-none focus:border-[#101010]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#101010] mb-1">Street Address *</label>
                  <input
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="House / Suite, Street, Sector"
                    className="w-full border border-black/15 px-3 py-2 text-xs focus:outline-none focus:border-[#101010]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#101010] mb-1">Postal Code</label>
                  <input
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value)}
                    placeholder="54660"
                    className="w-full border border-black/15 px-3 py-2 text-xs focus:outline-none focus:border-[#101010]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#101010] mb-2 flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5 text-[#D6AD55]" /> Delivery Speed
                </label>
                <div className="grid grid-cols-1 gap-2 text-xs">
                  <button type="button" className="p-3 border text-left border-[#101010] bg-[#101010] text-white">
                    <span className="font-semibold block">Standard Delivery</span>
                    <span className="text-[11px] opacity-80">2-3 days across Pakistan</span>
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-xs font-medium text-[#101010]">Payment Method</label>
                </div>
                <div className="grid grid-cols-1 gap-2">
                  {paymentOptions.map((method) => (
                    <button
                      key={method}
                      type="button"
                      onClick={() => setPaymentMethod('Cash on Delivery')}
                      className="px-3 py-2.5 text-xs font-medium border text-left transition-colors border-[#101010] bg-[#101010] text-white"
                    >
                      {method}
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-[11px] text-[#242424]/70">
                  Cash on Delivery is active. Your order message will open directly in WhatsApp.
                </p>
              </div>

              <label className="flex items-start gap-2 text-[11px] text-[#242424] cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={cartReminderConsent}
                  onChange={(e) => setCartReminderConsent(e.target.checked)}
                  className="accent-[#101010] mt-0.5"
                />
                <span>Include restock & update preference in my WhatsApp order note.</span>
              </label>

              {checkoutError && <p className="text-xs text-red-700 font-medium">{checkoutError}</p>}
            </form>
          )}

          {step === 'receipt' && confirmedOrder && (
            <div className="py-6 space-y-5">
              <div className="flex items-center gap-3 text-emerald-700">
                <CheckCircle2 className="w-7 h-7 shrink-0" />
                <div>
                  <h3 className="font-display text-xl text-[#101010] font-semibold">
                    Order {confirmedOrder.order_code} Prepared
                  </h3>
                  <p className="text-xs text-[#242424]">
                    Sent via WhatsApp · WhatsApp 0304 8344478
                  </p>
                </div>
              </div>

              <div className="bg-[#F7F4ED] p-4 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#242424]/70">Recipient</span>
                  <span className="font-medium text-[#101010]">{confirmedOrder.customer_name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#242424]/70">Destination</span>
                  <span className="font-medium text-[#101010]">
                    {confirmedOrder.city}, {confirmedOrder.country}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#242424]/70">Payment Method</span>
                  <span className="font-medium text-[#101010]">
                    {confirmedOrder.payment_method} (Cash on Delivery)
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#242424]/70">Estimated Delivery</span>
                  <span className="font-mono-tabular font-medium text-[#101010]">{confirmedOrder.estimated_delivery}</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-black/10 font-semibold text-sm">
                  <span>Total Payable</span>
                  <span className="tabular-nums">{formatMoney(confirmedOrder.total_pkr, currency, settings)}</span>
                </div>
              </div>

              <p className="text-xs text-[#242424]/80 leading-relaxed">
                Your order summary has been formatted for WhatsApp (<span className="font-semibold text-[#101010]">0304 8344478</span>). If WhatsApp did not open automatically, click the button below.
              </p>

              {whatsappUrl && (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-3 bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 hover:bg-emerald-800"
                >
                  <ExternalLink className="w-4 h-4" /> Send Order on WhatsApp (0304 8344478)
                </a>
              )}
            </div>
          )}
        </div>

        {items.length > 0 && step !== 'receipt' && (
          <div className="p-6 border-t border-black/10 bg-[#F7F4ED] space-y-3">
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-[#242424]">
                <span>Subtotal ({totalWeightKg.toFixed(1)} kg)</span>
                <span className="tabular-nums">{formatMoney(subtotalPkr, currency, settings)}</span>
              </div>
              <div className="flex justify-between text-[#242424]">
                <span>Delivery Charges</span>
                <span className="tabular-nums">
                  {deliveryFeePkr === 0 ? 'Free' : formatMoney(deliveryFeePkr, currency, settings)}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-black/10 text-sm font-semibold text-[#101010]">
                <span>Total</span>
                <span className="tabular-nums">{formatMoney(finalTotalPkr, currency, settings)}</span>
              </div>
            </div>

            {step === 'bag' ? (
              <button
                onClick={() => setStep('checkout')}
                className="w-full py-3.5 bg-[#101010] text-white text-xs font-semibold tracking-wider uppercase hover:bg-[#242424] transition-colors"
              >
                Proceed to Checkout
              </button>
            ) : (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setStep('bag')}
                  className="px-4 py-3.5 border border-black/20 text-xs font-medium text-[#101010] hover:bg-white"
                >
                  Back
                </button>
                <button
                  type="submit"
                  form="avenzo-checkout-form"
                  disabled={submitting}
                  className="flex-1 py-3.5 bg-[#D6AD55] text-[#101010] text-xs font-semibold tracking-wider uppercase hover:bg-[#C29940] disabled:opacity-50 transition-colors"
                >
                  {submitting ? 'Opening WhatsApp...' : 'Confirm & Order on WhatsApp'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
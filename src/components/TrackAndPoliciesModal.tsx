import { useEffect, useState } from 'react';
import { PackageCheck, RotateCcw, Search, Smartphone, X } from 'lucide-react';
import type { CurrencyCode, Order, SiteSettings } from '../shared/types';
import { formatMoney } from '../utils/currency';

export type InfoPageKey =
  | 'track'
  | 'about'
  | 'contact'
  | 'help'
  | 'privacy'
  | 'terms'
  | 'returns'
  | 'shipping'
  | 'cookies'
  | 'mobile';

interface TrackAndPoliciesModalProps {
  activePage: InfoPageKey | null;
  initialOrderCode?: string;
  currency: CurrencyCode;
  settings: SiteSettings;
  onClose: () => void;
}

export function TrackAndPoliciesModal({
  activePage,
  initialOrderCode,
  currency,
  settings,
  onClose,
}: TrackAndPoliciesModalProps) {
  const [orderCode, setOrderCode] = useState(initialOrderCode || 'AVZ-2026-1042');
  const [trackedOrder, setTrackedOrder] = useState<Order | null>(null);
  const [trackError, setTrackError] = useState('');
  const [loadingTrack, setLoadingTrack] = useState(false);

  const [returnEmail, setReturnEmail] = useState('');
  const [returnType, setReturnType] = useState<'return' | 'exchange'>('return');
  const [returnReason, setReturnReason] = useState('');
  const [returnMsg, setReturnMsg] = useState('');
  const [cancelEmail, setCancelEmail] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [cancelMsg, setCancelMsg] = useState('');

  const [ticketEmail, setTicketEmail] = useState('');
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketMessage, setTicketMessage] = useState('');
  const [ticketStatus, setTicketStatus] = useState('');

  const [apiHealth, setApiHealth] = useState<{ ok: boolean; version: string; timestamp: string } | null>(null);
  const [livePolicies, setLivePolicies] = useState<{
    return_policy?: { title: string; window_days: number; parfum_window_days: number; summary: string; refund_sla: string };
    shipping_policy?: {
      title: string;
      pakistan_couriers: string[];
      international_couriers: string[];
      pakistan_free_threshold_pkr: number;
      pakistan_standard_fee_pkr: number;
      pakistan_express_surcharge_pkr: number;
      international_base_fee_pkr: number;
    };
    privacy_policy?: string;
    terms_and_conditions?: string;
  } | null>(null);

  useEffect(() => {
    if (activePage === 'mobile') {
      fetch('/api/health')
        .then((r) => r.json())
        .then((d) => setApiHealth(d))
        .catch(() => setApiHealth(null));
    }
    if (activePage === 'returns' || activePage === 'shipping' || activePage === 'privacy' || activePage === 'terms') {
      fetch('/api/policies')
        .then((r) => r.json())
        .then((d) => setLivePolicies(d))
        .catch(() => setLivePolicies(null));
    }
  }, [activePage]);

  if (!activePage) return null;

  async function lookupOrder(codeOverride?: string) {
    const target = (codeOverride || orderCode).trim().toUpperCase();
    if (!target) return;
    setOrderCode(target);
    setLoadingTrack(true);
    setTrackError('');
    setReturnMsg('');
    try {
      const res = await fetch(`/api/orders/track/${encodeURIComponent(target)}`);
      const data = await res.json();
      if (!res.ok) {
        setTrackedOrder(null);
        setTrackError(data.error || 'Order not found.');
      } else {
        setTrackedOrder(data.order);
      }
    } catch {
      setTrackError('Unable to reach order tracking service.');
    } finally {
      setLoadingTrack(false);
    }
  }

  async function submitReturn(e: React.FormEvent) {
    e.preventDefault();
    if (!trackedOrder) return;
    const res = await fetch(`/api/orders/${encodeURIComponent(trackedOrder.order_code)}/return-request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: returnEmail, reason: returnReason, request_type: returnType }),
    });
    const data = await res.json();
    if (!res.ok) {
      setReturnMsg(data.error || 'Could not log return request.');
      return;
    }
    setTrackedOrder(data.order);
    setReturnReason('');
    setReturnMsg(`${returnType === 'exchange' ? 'Exchange' : 'Return'} request logged for concierge inspection.`);
  }

  async function submitCancel(e: React.FormEvent) {
    e.preventDefault();
    if (!trackedOrder) return;
    setCancelMsg('');
    const res = await fetch(`/api/orders/${encodeURIComponent(trackedOrder.order_code)}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: cancelEmail, reason: cancelReason }),
    });
    const data = await res.json();
    if (!res.ok) {
      setCancelMsg(data.error || 'Could not cancel order.');
      return;
    }
    setTrackedOrder(data.order);
    setCancelReason('');
    setCancelMsg('Order cancelled and inventory restored.');
  }

  async function submitTicket(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/support/tickets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: ticketEmail, subject: ticketSubject, message: ticketMessage }),
    });
    const data = await res.json();
    if (!res.ok) {
      setTicketStatus(data.error || 'Could not submit inquiry.');
      return;
    }
    setTicketEmail('');
    setTicketSubject('');
    setTicketMessage('');
    setTicketStatus(data.message);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 overflow-y-auto" role="dialog" aria-modal="true">
      <div className="relative w-full max-w-3xl bg-white border border-black/10 shadow-2xl p-8 my-auto max-h-[90vh] overflow-y-auto">
        <button
          onClick={onClose}
          aria-label="Close dialog"
          className="absolute right-4 top-4 w-9 h-9 flex items-center justify-center border border-black/10 hover:bg-[#101010] hover:text-white transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        {activePage === 'track' && (
          <div className="space-y-6">
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-[#9E7823]">Courier & Dispatch Desk</p>
              <h2 className="font-display text-2xl font-semibold text-[#101010] mt-1">Track My Order</h2>
              <p className="text-xs text-[#242424] mt-1">
                Verify real-time dispatch milestones from our central database (TCS, Leopards, M&P, DHL Express).
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                value={orderCode}
                onChange={(e) => setOrderCode(e.target.value)}
                placeholder="Enter Order ID (e.g. AVZ-2026-1042)"
                className="flex-1 min-w-[200px] border border-black/15 px-3.5 py-2.5 text-xs font-mono-tabular focus:outline-none focus:border-[#101010]"
              />
              <button
                onClick={() => lookupOrder()}
                disabled={loadingTrack}
                className="px-5 py-2.5 bg-[#101010] text-white text-xs font-medium inline-flex items-center gap-2 hover:bg-[#242424]"
              >
                <Search className="w-3.5 h-3.5" />
                {loadingTrack ? 'Checking...' : 'Check Status'}
              </button>
            </div>

            <div className="flex items-center gap-3 text-xs text-[#242424]/70">
              <span>Sample references:</span>
              <button onClick={() => lookupOrder('AVZ-2026-1042')} className="underline hover:text-[#101010] font-mono-tabular">
                AVZ-2026-1042
              </button>
              <button onClick={() => lookupOrder('AVZ-2026-1043')} className="underline hover:text-[#101010] font-mono-tabular">
                AVZ-2026-1043
              </button>
            </div>

            {trackError && <p className="text-xs text-red-700 font-medium">{trackError}</p>}

            {trackedOrder && (
              <div className="border border-black/10 p-5 space-y-5 bg-[#F7F4ED]">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/10 pb-4">
                  <div>
                    <span className="font-mono-tabular text-sm font-semibold text-[#101010]">{trackedOrder.order_code}</span>
                    <p className="text-xs text-[#242424] mt-0.5">
                      {trackedOrder.city}, {trackedOrder.country} · {trackedOrder.courier_name}
                      {trackedOrder.tracking_number ? ` · AWB ${trackedOrder.tracking_number}` : ''}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[#9E7823]">{trackedOrder.order_status}</span>
                    <p className="text-xs text-[#242424] tabular-nums mt-0.5">
                      {formatMoney(trackedOrder.total_pkr, currency, settings)}
                    </p>
                  </div>
                </div>

                <div className="space-y-3">
                  {(trackedOrder.events || []).map((ev) => (
                    <div key={ev.id} className="flex items-start gap-3 text-xs">
                      <PackageCheck className="w-4 h-4 text-[#D6AD55] shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold text-[#101010]">
                          {ev.status} <span className="font-normal text-[#242424]/60">· {ev.created_at}</span>
                        </p>
                        <p className="text-[#242424]">{ev.note}</p>
                      </div>
                    </div>
                  ))}
                </div>

                {['New', 'Under Verification', 'Confirmed', 'On Hold'].includes(trackedOrder.order_status) && (
                  <form onSubmit={submitCancel} className="pt-4 border-t border-black/10 space-y-2">
                    <label className="block text-xs font-medium text-[#101010]">
                      Cancel Order Before Dispatch
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        required
                        type="email"
                        value={cancelEmail}
                        onChange={(e) => setCancelEmail(e.target.value)}
                        placeholder="Verify order email"
                        className="border border-black/15 px-3 py-2 text-xs bg-white"
                      />
                      <input
                        value={cancelReason}
                        onChange={(e) => setCancelReason(e.target.value)}
                        placeholder="Optional cancellation reason"
                        className="border border-black/15 px-3 py-2 text-xs bg-white"
                      />
                    </div>
                    <button type="submit" className="px-4 py-2 border border-red-700 text-red-700 text-xs font-medium hover:bg-red-50">
                      Cancel Order Now
                    </button>
                    {cancelMsg && <p className="text-xs text-[#101010]">{cancelMsg}</p>}
                  </form>
                )}

                <form onSubmit={submitReturn} className="pt-4 border-t border-black/10 space-y-2">
                  <label className="flex items-center gap-1.5 text-xs font-medium text-[#101010]">
                    <RotateCcw className="w-3.5 h-3.5 text-[#D6AD55]" /> Request Return or Exchange (14-Day Policy)
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      required
                      type="email"
                      value={returnEmail}
                      onChange={(e) => setReturnEmail(e.target.value)}
                      placeholder="Verify order email"
                      className="border border-black/15 px-3 py-2 text-xs bg-white"
                    />
                    <select
                      value={returnType}
                      onChange={(e) => setReturnType(e.target.value as 'return' | 'exchange')}
                      className="border border-black/15 px-3 py-2 text-xs bg-white"
                    >
                      <option value="return">Return for Refund</option>
                      <option value="exchange">Size / Edition Exchange</option>
                    </select>
                  </div>
                  <div className="flex gap-2">
                    <input
                      required
                      value={returnReason}
                      onChange={(e) => setReturnReason(e.target.value)}
                      placeholder="State reason (e.g. size exchange, seal unopened)"
                      className="flex-1 border border-black/15 px-3 py-2 text-xs bg-white"
                    />
                    <button type="submit" className="px-4 py-2 bg-[#101010] text-white text-xs font-medium hover:bg-[#242424]">
                      Submit
                    </button>
                  </div>
                  {returnMsg && <p className="text-xs text-emerald-700">{returnMsg}</p>}
                </form>
              </div>
            )}
          </div>
        )}

        {activePage === 'about' && (
          <div className="space-y-4 text-sm text-[#242424] leading-relaxed">
            <p className="text-xs uppercase tracking-[0.2em] text-[#9E7823]">The Maison</p>
            <h2 className="font-display text-2xl font-semibold text-[#101010]">About AVENZO LUXE</h2>
            <p>
              Founded to connect discerning collectors in Pakistan and worldwide with enduring craftsmanship, AVENZO LUXE curates Swiss automatic horology, Tuscan leatherwork, aged oud parfumerie, and architectural tailoring under one unified digital flagship.
            </p>
            <p>
              Every piece is sourced strictly from vetted ateliers and authorized partners, delivered in black-and-gold lacquer packaging with transparent courier verification.
            </p>
          </div>
        )}

        {activePage === 'contact' && (
          <div className="space-y-5">
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-[#9E7823]">Client Advisory</p>
              <h2 className="font-display text-2xl font-semibold text-[#101010] mt-1">Contact Concierge</h2>
              <p className="text-xs text-[#242424] mt-1">
                Lahore Flagship Desk · Dubai Liaison · International Support: concierge@avenzoluxe.com
              </p>
            </div>
            <form onSubmit={submitTicket} className="space-y-3">
              <input
                required
                type="email"
                value={ticketEmail}
                onChange={(e) => setTicketEmail(e.target.value)}
                placeholder="Your Email"
                className="w-full border border-black/15 px-3 py-2 text-xs"
              />
              <input
                required
                value={ticketSubject}
                onChange={(e) => setTicketSubject(e.target.value)}
                placeholder="Subject (e.g. Sizing advice, Corporate gifting, Order inquiry)"
                className="w-full border border-black/15 px-3 py-2 text-xs"
              />
              <textarea
                required
                rows={4}
                value={ticketMessage}
                onChange={(e) => setTicketMessage(e.target.value)}
                placeholder="How may our client advisory assist you?"
                className="w-full border border-black/15 p-3 text-xs"
              />
              <button type="submit" className="px-6 py-2.5 bg-[#101010] text-white text-xs font-medium hover:bg-[#242424]">
                Send Message
              </button>
              {ticketStatus && <p className="text-xs text-emerald-700">{ticketStatus}</p>}
            </form>
          </div>
        )}

        {activePage === 'help' && (
          <div className="space-y-4 text-xs text-[#242424] leading-relaxed">
            <h2 className="font-display text-2xl font-semibold text-[#101010]">Help Center & FAQ</h2>
            <div className="border-b border-black/10 pb-3">
              <h3 className="font-semibold text-[#101010]">Are all timepieces and fragrances authentic?</h3>
              <p className="mt-1">Yes. Every item is sourced through documented atelier agreements with serialized verification and batch provenance.</p>
            </div>
            <div className="border-b border-black/10 pb-3">
              <h3 className="font-semibold text-[#101010]">Which Pakistan payment methods are available?</h3>
              <p className="mt-1">Cash on Delivery (up to PKR 150,000), Bank IBFT Transfer, Debit/Credit Cards, Easypaisa, and JazzCash via approved merchant channels.</p>
            </div>
            <div>
              <h3 className="font-semibold text-[#101010]">Do international orders include customs duties?</h3>
              <p className="mt-1">International orders ship via DHL Express Worldwide. Destination import taxes or customs duties are assessed by local customs authorities upon arrival.</p>
            </div>
          </div>
        )}

        {(activePage === 'privacy' || activePage === 'terms' || activePage === 'returns' || activePage === 'shipping' || activePage === 'cookies') && (
          <div className="space-y-4 text-xs text-[#242424] leading-relaxed">
            <h2 className="font-display text-2xl font-semibold text-[#101010]">
              {activePage === 'privacy'
                ? 'Privacy & Data Protection Policy'
                : activePage === 'terms'
                ? 'Terms & Conditions'
                : activePage === 'returns'
                ? 'Return & Refund Policy'
                : activePage === 'cookies'
                ? 'Cookie & Consent Policy'
                : 'Domestic & International Shipping Policy'}
            </h2>
            {activePage === 'privacy' && (
              <p>
                {livePolicies?.privacy_policy ||
                  'AVENZO LUXE hashes all account passwords using salted scrypt cryptography, transmits sessions over HTTPS Bearer tokens, never stores raw payment card numbers, and honors immediate account deactivation or data deletion requests from your account security settings.'}
              </p>
            )}
            {activePage === 'terms' && (
              <p>
                {livePolicies?.terms_and_conditions ||
                  'All orders are subject to real-time inventory verification. Critical price adjustments and high-value refunds undergo dual-owner administrative review. Product availability and currency rates reflect live central backend configuration.'}
              </p>
            )}
            {activePage === 'returns' && (
              <div className="space-y-3">
                <p>
                  {livePolicies?.return_policy?.summary ||
                    'Unworn items with original security tags, dust bags, and unbroken fragrance cellophane seals may be returned or exchanged within 14 days of delivery (7 days for sealed parfums).'}
                </p>
                <div className="bg-[#F7F4ED] border border-black/10 p-3.5 space-y-1 text-[11px]">
                  <p>
                    <span className="font-semibold text-[#101010]">Standard Return Window:</span>{' '}
                    {livePolicies?.return_policy?.window_days ?? 14} days from delivery ({livePolicies?.return_policy?.parfum_window_days ?? 7} days for sealed parfums)
                  </p>
                  <p>
                    <span className="font-semibold text-[#101010]">Refund Processing SLA:</span>{' '}
                    {livePolicies?.return_policy?.refund_sla || '3-5 business days after warehouse quality inspection.'}
                  </p>
                </div>
              </div>
            )}
            {activePage === 'cookies' && (
              <p>
                We distinguish strictly necessary session preferences from optional analytics preferences. You can adjust consent at any time via the Cookie Consent control.
              </p>
            )}
            {activePage === 'shipping' && (
              <div className="space-y-3">
                <p>
                  Pakistan orders ship via {(livePolicies?.shipping_policy?.pakistan_couriers || ['TCS Priority', 'Leopards', 'M&P Logistics']).join(', ')} with complimentary insured shipping above PKR{' '}
                  {(livePolicies?.shipping_policy?.pakistan_free_threshold_pkr ?? 25000).toLocaleString()} (PKR{' '}
                  {livePolicies?.shipping_policy?.pakistan_standard_fee_pkr ?? 650} flat below threshold). International shipments dispatch via{' '}
                  {(livePolicies?.shipping_policy?.international_couriers || ['DHL Express Worldwide']).join(', ')} at PKR{' '}
                  {(livePolicies?.shipping_policy?.international_base_fee_pkr ?? 6500).toLocaleString()} base rate.
                </p>
              </div>
            )}
          </div>
        )}

        {activePage === 'mobile' && (
          <div className="space-y-4 text-xs text-[#242424] leading-relaxed">
            <div className="flex items-center gap-2.5 text-[#101010]">
              <Smartphone className="w-5 h-5 text-[#D6AD55]" />
              <h2 className="font-display text-2xl font-semibold">Android, iOS & Shared Backend API Blueprint</h2>
            </div>
            <p>
              Native Android (Kotlin) and iOS (Swift) applications connect directly to this running Express REST API so accounts, inventory, orders, and AI assistants stay synchronized in real time.
            </p>
            <div className="bg-[#F7F4ED] p-4 space-y-2 font-mono-tabular text-[11px]">
              <p className="font-semibold text-[#101010]">
                API Status: {apiHealth?.ok ? `Connected (${apiHealth.version})` : 'Checking...'}
              </p>
              <p>GET  /api/storefront/bootstrap — Catalog, categories & currency rates</p>
              <p>POST /api/auth/login — Bearer session authentication</p>
              <p>POST /api/orders — Transactional checkout & stock deduction</p>
              <p>GET  /api/orders/track/:code — Courier milestone tracking</p>
              <p>POST /api/ai/assist — Six specialized Gemini AI assistants</p>
              <p>GET  /sitemap.xml · /robots.txt — Search indexing endpoints</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

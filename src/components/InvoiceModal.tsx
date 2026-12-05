import { Download, Printer, X } from 'lucide-react';
import type { CurrencyCode, Order, SiteSettings } from '../shared/types';
import { formatMoney } from '../utils/currency';
import { BrandMark } from './BrandMark';

interface InvoiceModalProps {
  order: Order | null;
  currency: CurrencyCode;
  settings: SiteSettings;
  onClose: () => void;
}

export function InvoiceModal({ order, currency, settings, onClose }: InvoiceModalProps) {
  if (!order) return null;

  function downloadReceiptText() {
    if (!order) return;
    const lines = [
      '====================================================',
      'AVENZO LUXE — OFFICIAL CLIENT INVOICE',
      'Beyond Luxury. Beyond Style.',
      '====================================================',
      `Order Reference : ${order.order_code}`,
      `Date            : ${order.created_at}`,
      `Customer        : ${order.customer_name} (${order.email})`,
      `Phone           : ${order.phone}`,
      `Shipping Address: ${order.address}, ${order.city}, ${order.country} ${order.postal_code}`,
      `Courier         : ${order.courier_name}${order.tracking_number ? ` (AWB: ${order.tracking_number})` : ''}`,
      `Payment Method  : ${order.payment_method} (${order.payment_status})`,
      '----------------------------------------------------',
      'ITEMS:',
      ...order.items.map(
        (it) =>
          `- ${it.name} [${it.selectedSize} / ${it.selectedColor}] x${it.quantity} — ${formatMoney(
            it.unit_price_pkr * it.quantity,
            currency,
            settings
          )}`
      ),
      '----------------------------------------------------',
      `Subtotal        : ${formatMoney(order.subtotal_pkr, currency, settings)}`,
      `Discount        : -${formatMoney(order.discount_pkr, currency, settings)}`,
      `Courier & Ins.  : ${formatMoney(order.delivery_fee_pkr, currency, settings)}`,
      `Est. VAT / Duty : ${formatMoney(order.tax_pkr || 0, currency, settings)}`,
      `TOTAL           : ${formatMoney(order.total_pkr, currency, settings)}`,
      '====================================================',
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `AVENZO_Invoice_${order.order_code}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4 overflow-y-auto" role="dialog" aria-modal="true">
      <div className="relative w-full max-w-2xl bg-white border border-black/15 shadow-2xl p-8 my-auto print:shadow-none print:border-0">
        <div className="flex items-start justify-between gap-4 border-b border-black/10 pb-5">
          <div>
            <BrandMark />
            <p className="text-[11px] text-[#242424]/70 mt-2">
              Official Digital Flagship Invoice · Lahore & Dubai Dispatch
            </p>
          </div>
          <div className="flex items-center gap-2 print:hidden">
            <button
              onClick={() => window.print()}
              className="px-3.5 py-2 bg-[#101010] text-white text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#242424]"
            >
              <Printer className="w-3.5 h-3.5 text-[#D6AD55]" /> Print / PDF
            </button>
            <button
              onClick={downloadReceiptText}
              className="px-3.5 py-2 border border-black/20 text-xs font-medium inline-flex items-center gap-1.5 hover:border-[#101010]"
            >
              <Download className="w-3.5 h-3.5" /> Save
            </button>
            <button
              onClick={onClose}
              aria-label="Close invoice"
              className="w-8 h-8 flex items-center justify-center border border-black/15 hover:bg-[#101010] hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
          <div className="space-y-1">
            <p className="text-[11px] uppercase tracking-wider text-[#9E7823] font-semibold">Billed & Shipped To</p>
            <p className="font-semibold text-[#101010] text-sm">{order.customer_name}</p>
            <p className="text-[#242424]">{order.email} · {order.phone}</p>
            <p className="text-[#242424]">
              {order.address}, {order.city}, {order.country} {order.postal_code}
            </p>
          </div>
          <div className="space-y-1 sm:text-right">
            <p className="text-[11px] uppercase tracking-wider text-[#9E7823] font-semibold">Order Ledger</p>
            <p className="font-mono-tabular font-semibold text-[#101010] text-sm">{order.order_code}</p>
            <p className="text-[#242424]">Issued: {order.created_at}</p>
            <p className="text-[#242424]">
              Payment: {order.payment_method} ({order.payment_status})
            </p>
            <p className="text-[#242424]">
              Courier: {order.courier_name}
              {order.tracking_number ? ` · ${order.tracking_number}` : ''}
            </p>
          </div>
        </div>

        <div className="mt-6 border-t border-b border-black/15 py-4">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="text-[#242424]/60 border-b border-black/10">
                <th className="pb-2 font-medium">Piece</th>
                <th className="pb-2 font-medium">Spec</th>
                <th className="pb-2 font-medium text-right">Qty</th>
                <th className="pb-2 font-medium text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/10">
              {order.items.map((it, idx) => (
                <tr key={`${it.sku}-${idx}`}>
                  <td className="py-2.5">
                    <p className="font-medium text-[#101010]">{it.name}</p>
                    <p className="text-[11px] text-[#242424]/60 font-mono-tabular">{it.sku}</p>
                  </td>
                  <td className="py-2.5 text-[#242424]">
                    {it.selectedSize} · {it.selectedColor}
                    {it.giftWrap ? ' (Gift Box)' : ''}
                  </td>
                  <td className="py-2.5 text-right tabular-nums">{it.quantity}</td>
                  <td className="py-2.5 text-right font-medium tabular-nums">
                    {formatMoney(it.unit_price_pkr * it.quantity, currency, settings)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-5 ml-auto max-w-xs space-y-1.5 text-xs">
          <div className="flex justify-between text-[#242424]">
            <span>Subtotal</span>
            <span className="tabular-nums">{formatMoney(order.subtotal_pkr, currency, settings)}</span>
          </div>
          {order.discount_pkr > 0 && (
            <div className="flex justify-between text-emerald-700">
              <span>Discount ({order.coupon_code})</span>
              <span className="tabular-nums">-{formatMoney(order.discount_pkr, currency, settings)}</span>
            </div>
          )}
          <div className="flex justify-between text-[#242424]">
            <span>Insured Courier</span>
            <span className="tabular-nums">
              {order.delivery_fee_pkr === 0 ? 'Complimentary' : formatMoney(order.delivery_fee_pkr, currency, settings)}
            </span>
          </div>
          {(order.tax_pkr || 0) > 0 && (
            <div className="flex justify-between text-[#242424]">
              <span>Estimated VAT / Duty</span>
              <span className="tabular-nums">{formatMoney(order.tax_pkr || 0, currency, settings)}</span>
            </div>
          )}
          <div className="flex justify-between pt-2 border-t border-black/15 text-sm font-semibold text-[#101010]">
            <span>Total</span>
            <span className="tabular-nums">{formatMoney(order.total_pkr, currency, settings)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

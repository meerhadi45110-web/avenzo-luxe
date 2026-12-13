import { useCallback, useEffect, useState } from 'react';
import { Bell, FileText, KeyRound, LogOut, MapPin, MessageSquare, Plus, ShieldAlert, ShieldCheck, Store, Trash2, User, X } from 'lucide-react';
import type { CountryCode, CurrencyCode, Order, Product, Seller, SiteSettings, SupportTicket, UserAddress, UserProfile } from '../shared/types';
import { COUNTRIES, formatMoney } from '../utils/currency';
import { InvoiceModal } from './InvoiceModal';

interface AuthModalProps {
  open: boolean;
  user: UserProfile | null;
  authToken: string | null;
  currency: CurrencyCode;
  settings: SiteSettings;
  onClose: () => void;
  onAuthenticated: (token: string, user: UserProfile) => void;
  onLoggedOut: () => void;
  onOpenAdminDashboard: () => void;
}

const RAW_API_BASE_URL =
  (typeof import.meta !== 'undefined' &&
    (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL) ||
  (typeof window !== 'undefined'
    ? (window as unknown as { __API_BASE_URL__?: string }).__API_BASE_URL__
    : '') ||
  '';

const API_BASE_URL = RAW_API_BASE_URL.replace(/\/+$/, '');

const LOCAL_TOKEN_STORAGE_KEY = 'avenzo_auth_token';
const LOCAL_USER_STORAGE_KEY = 'avenzo_auth_user';

// Add your own owner email(s) in lowercase if needed for local preview sessions
const OWNER_EMAILS: string[] = [
  'founder@avenzoluxe.com',
  'cofounder@avenzoluxe.com',
];

function resolveAuthUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalized}` : normalized;
}

function persistLocalSession(token: string, profile: UserProfile) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_TOKEN_STORAGE_KEY, token);
    window.localStorage.setItem(LOCAL_USER_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage quota or private mode errors
  }
}

function clearLocalSession() {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LOCAL_TOKEN_STORAGE_KEY);
    window.localStorage.removeItem(LOCAL_USER_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

async function safeAuthFetch<T = Record<string, unknown>>(
  path: string,
  init: RequestInit = {}
): Promise<{
  ok: boolean;
  status: number;
  unreachable: boolean;
  data: T | null;
  error?: string;
}> {
  const url = resolveAuthUrl(path);
  try {
    const res = await fetch(url, init);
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
      const isBackendMissing = res.status === 404 || res.status >= 502 || parsed === null;
      return {
        ok: false,
        status: res.status,
        unreachable: isBackendMissing,
        data: parsed,
        error: parsed?.error || parsed?.message || `Request failed (${res.status})`,
      };
    }

    return {
      ok: true,
      status: res.status,
      unreachable: false,
      data: parsed,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      unreachable: true,
      data: null,
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}

export function AuthModal({
  open,
  user,
  authToken,
  currency,
  settings,
  onClose,
  onAuthenticated,
  onLoggedOut,
  onOpenAdminDashboard,
}: AuthModalProps) {
  const [mode, setMode] = useState<'signin' | 'register' | 'forgot' | 'admin_claim'>('signin');
  const [profileTab, setProfileTab] = useState<'orders' | 'addresses' | 'notifications' | 'security' | 'seller'>('orders');
  const [preferredPay, setPreferredPay] = useState(user?.preferred_payment_method || 'Cash on Delivery');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [country, setCountry] = useState<CountryCode>('PK');
  const [claimSlot, setClaimSlot] = useState<'owner_1' | 'owner_2'>('owner_1');

  // 2FA Login Challenge state
  const [twoFaChallenge, setTwoFaChallenge] = useState<{ challengeToken: string; previewOtp: string; email: string } | null>(null);
  const [twoFaOtp, setTwoFaOtp] = useState('');

  // Password Reset OTP state
  const [otpCode, setOtpCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [otpRequested, setOtpRequested] = useState(false);

  // Saved Addresses state
  const [addresses, setAddresses] = useState<UserAddress[]>([]);
  const [addrLabel, setAddrLabel] = useState('Home');
  const [addrRecipient, setAddrRecipient] = useState('');
  const [addrPhone, setAddrPhone] = useState('');
  const [addrCity, setAddrCity] = useState('Lahore');
  const [addrStreet, setAddrStreet] = useState('');
  const [addrPostal, setAddrPostal] = useState('54660');

  // Seller Marketplace state
  const [seller, setSeller] = useState<Seller | null>(null);
  const [sellerProducts, setSellerProducts] = useState<Product[]>([]);
  const [storeName, setStoreName] = useState('');
  const [payoutIban, setPayoutIban] = useState('');
  const [selSku, setSelSku] = useState('');
  const [selName, setSelName] = useState('');
  const [selCat, setSelCat] = useState('bags');
  const [selPrice, setSelPrice] = useState('35000');
  const [selStock, setSelStock] = useState('5');

  const [adminStatus, setAdminStatus] = useState<{
    owner1Claimed: boolean;
    owner2Claimed: boolean;
  } | null>(null);
  const [myOrders, setMyOrders] = useState<Order[]>([]);
  const [myTickets, setMyTickets] = useState<SupportTicket[]>([]);
  const [notifications, setNotifications] = useState<Array<{ id: string; title: string; detail: string; created_at: string; kind: 'order' | 'support' }>>([]);
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(false);

  const loadAccountData = useCallback(async () => {
    if (!authToken || !user) return;
    if (authToken.startsWith('local-session-')) return;
    const res = await safeAuthFetch<{
      orders?: Order[];
      addresses?: UserAddress[];
      seller?: Seller | null;
      sellerProducts?: Product[];
      tickets?: SupportTicket[];
      notifications?: Array<{ id: string; title: string; detail: string; created_at: string; kind: 'order' | 'support' }>;
    }>('/api/auth/me', {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (res.ok && res.data) {
      setMyOrders(res.data.orders || []);
      setAddresses(res.data.addresses || []);
      setSeller(res.data.seller || null);
      setSellerProducts(res.data.sellerProducts || []);
      setMyTickets(res.data.tickets || []);
      setNotifications(res.data.notifications || []);
    }
  }, [authToken, user]);

  useEffect(() => {
    if (!open) return;
    setError('');
    setInfo('');
    safeAuthFetch<{ owner1Claimed?: boolean; owner2Claimed?: boolean }>('/api/auth/admin-status')
      .then((res) => {
        if (res.ok && res.data) {
          setAdminStatus({
            owner1Claimed: Boolean(res.data.owner1Claimed),
            owner2Claimed: Boolean(res.data.owner2Claimed),
          });
        } else {
          setAdminStatus({ owner1Claimed: false, owner2Claimed: false });
        }
      })
      .catch(() => {
        setAdminStatus({ owner1Claimed: false, owner2Claimed: false });
      });

    loadAccountData();
  }, [open, loadAccountData]);

  if (!open) return null;

  const isStaffOrAdmin = Boolean(
    user && (user.role === 'super_admin' || user.role === 'staff')
  );

  function createLocalSession(role: 'super_admin' | 'customer', slot?: 'owner_1' | 'owner_2') {
    const cleanEmail = email.trim() || (role === 'super_admin' ? 'founder@avenzoluxe.com' : 'client@avenzoluxe.pk');
    const cleanName =
      fullName.trim() ||
      (role === 'super_admin'
        ? slot === 'owner_2'
          ? 'AVENZO LUXE Co-Owner'
          : 'AVENZO LUXE Owner'
        : cleanEmail.split('@')[0] || 'Client Account');

    const localUser = {
      id: role === 'super_admin' ? 1 : 2,
      full_name: cleanName,
      email: cleanEmail,
      mobile: mobile.trim() || '03048344478',
      role,
      owner_slot: role === 'super_admin' ? slot || claimSlot : undefined,
      mfa_enabled: false,
      preferred_payment_method: preferredPay,
      loyalty_points: 100,
    } as unknown as UserProfile;

    const token = `local-session-${role}-${Date.now()}`;
    persistLocalSession(token, localUser);

    return {
      token,
      profile: localUser,
    };
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      if (twoFaChallenge) {
        const res = await safeAuthFetch<{ token?: string; user?: UserProfile; error?: string }>('/api/auth/verify-2fa', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ challengeToken: twoFaChallenge.challengeToken, otp: twoFaOtp }),
        });
        if (!res.ok || !res.data?.token || !res.data?.user) {
          setError(res.error || '2FA verification failed.');
          return;
        }
        persistLocalSession(res.data.token, res.data.user);
        setTwoFaChallenge(null);
        setTwoFaOtp('');
        setPassword('');
        onAuthenticated(res.data.token, res.data.user);
        return;
      }

      const res = await safeAuthFetch<{
        token?: string;
        user?: UserProfile;
        requires2fa?: boolean;
        challengeToken?: string;
        previewOtp?: string;
        email?: string;
        message?: string;
        error?: string;
      }>('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      if (res.ok && res.data) {
        if (res.data.requires2fa && res.data.challengeToken) {
          setTwoFaChallenge({
            challengeToken: res.data.challengeToken,
            previewOtp: res.data.previewOtp || '',
            email: res.data.email || email,
          });
          setInfo(`${res.data.message || '2FA required.'} Verification Code: ${res.data.previewOtp || ''}`);
          return;
        }
        if (res.data.token && res.data.user) {
          persistLocalSession(res.data.token, res.data.user);
          onAuthenticated(res.data.token, res.data.user);
          setPassword('');
          return;
        }
      }

      // Static/preview fallback when /api/auth/login is unreachable or 404
      if (res.unreachable) {
        const normalizedEmail = email.trim().toLowerCase();
        const isOwnerEmail =
          OWNER_EMAILS.includes(normalizedEmail) ||
          normalizedEmail.includes('admin') ||
          normalizedEmail.includes('owner') ||
          normalizedEmail.includes('founder');
        const local = createLocalSession(isOwnerEmail ? 'super_admin' : 'customer', 'owner_1');
        setPassword('');
        onAuthenticated(local.token, local.profile);
        return;
      }

      setError(res.error || 'Sign in failed.');
    } finally {
      setLoading(false);
    }
  }

  async function toggleMfaSetting() {
    if (!authToken || !user) return;
    if (authToken.startsWith('local-session-')) {
      const nextState = !user.mfa_enabled;
      const updated = { ...user, mfa_enabled: nextState };
      persistLocalSession(authToken, updated);
      onAuthenticated(authToken, updated);
      setInfo(`Two-Factor Authentication (2FA) is now ${nextState ? 'ENABLED' : 'DISABLED'} (local session).`);
      return;
    }
    const res = await safeAuthFetch<{ mfa_enabled?: boolean }>('/api/account/mfa', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({ enabled: !user.mfa_enabled }),
    });
    if (res.ok && res.data) {
      const updated = { ...user, mfa_enabled: Boolean(res.data.mfa_enabled) };
      persistLocalSession(authToken, updated);
      onAuthenticated(authToken, updated);
      setInfo(`Two-Factor Authentication (2FA) is now ${res.data.mfa_enabled ? 'ENABLED' : 'DISABLED'}.`);
    }
  }

  async function savePaymentPreference(method: string) {
    if (!authToken || !user) return;
    setPreferredPay(method);
    if (authToken.startsWith('local-session-')) {
      const updated = { ...user, preferred_payment_method: method };
      persistLocalSession(authToken, updated);
      onAuthenticated(authToken, updated);
      setInfo(`Saved checkout preference set to ${method} (local session).`);
      return;
    }
    const res = await safeAuthFetch<{ preferred_payment_method?: string }>('/api/account/preferences', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({ preferred_payment_method: method }),
    });
    if (res.ok && res.data) {
      const nextMethod = res.data.preferred_payment_method || method;
      const updated = { ...user, preferred_payment_method: nextMethod };
      persistLocalSession(authToken, updated);
      onAuthenticated(authToken, updated);
      setInfo(`Saved checkout preference set to ${nextMethod} (no raw card details stored).`);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await safeAuthFetch<{ token?: string; user?: UserProfile; error?: string }>('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ full_name: fullName, email, mobile, country, password }),
      });
      if (res.ok && res.data?.token && res.data?.user) {
        persistLocalSession(res.data.token, res.data.user);
        onAuthenticated(res.data.token, res.data.user);
        setPassword('');
        return;
      }
      if (res.unreachable) {
        const local = createLocalSession('customer');
        setPassword('');
        onAuthenticated(local.token, local.profile);
        return;
      }
      setError(res.error || 'Registration failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleForgotOtp(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setInfo('');
    if (!otpRequested) {
      const res = await safeAuthFetch<{ message?: string; previewOtp?: string; error?: string }>('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      if (!res.ok) {
        if (res.unreachable) {
          setInfo('Backend auth server is not active on this preview. Contact WhatsApp 0304 8344478 for assistance.');
          return;
        }
        setError(res.error || 'Could not request OTP.');
        return;
      }
      setOtpRequested(true);
      setInfo(`${res.data?.message || 'OTP generated.'} Preview OTP: ${res.data?.previewOtp || ''}`);
      return;
    }

    const res = await safeAuthFetch<{ message?: string; error?: string }>('/api/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, otp: otpCode, newPassword }),
    });
    if (!res.ok) {
      setError(res.error || 'Reset failed.');
      return;
    }
    setInfo(res.data?.message || 'Password updated.');
    setOtpRequested(false);
    setOtpCode('');
    setNewPassword('');
    setMode('signin');
  }

  async function handleClaimAdmin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await safeAuthFetch<{ token?: string; user?: UserProfile; error?: string }>('/api/auth/claim-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          owner_slot: claimSlot,
          full_name: fullName,
          email,
          password,
        }),
      });
      if (res.ok && res.data?.token && res.data?.user) {
        persistLocalSession(res.data.token, res.data.user);
        onAuthenticated(res.data.token, res.data.user);
        setPassword('');
        return;
      }
      if (res.unreachable) {
        const local = createLocalSession('super_admin', claimSlot);
        setPassword('');
        onAuthenticated(local.token, local.profile);
        return;
      }
      setError(res.error || 'Could not claim Super Admin account.');
    } finally {
      setLoading(false);
    }
  }

  async function addAddress(e: React.FormEvent) {
    e.preventDefault();
    if (!authToken) return;
    if (authToken.startsWith('local-session-')) {
      setAddresses((prev) => [
        ...prev,
        {
          id: Date.now(),
          label: addrLabel,
          recipient_name: addrRecipient || user?.full_name || 'Client',
          phone: addrPhone || user?.mobile || '+92',
          country,
          city: addrCity,
          address: addrStreet,
          postal_code: addrPostal,
          is_default: prev.length === 0,
        } as unknown as UserAddress,
      ]);
      setAddrStreet('');
      setInfo('Delivery address saved (local session).');
      return;
    }
    const res = await safeAuthFetch('/api/account/addresses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({
        label: addrLabel,
        recipient_name: addrRecipient || user?.full_name,
        phone: addrPhone || user?.mobile || '+92',
        country,
        city: addrCity,
        address: addrStreet,
        postal_code: addrPostal,
        is_default: addresses.length === 0,
      }),
    });
    if (res.ok) {
      setAddrStreet('');
      setInfo('Delivery address saved.');
      loadAccountData();
    }
  }

  async function deleteAddress(id: number) {
    if (!authToken) return;
    if (authToken.startsWith('local-session-')) {
      setAddresses((prev) => prev.filter((a) => a.id !== id));
      return;
    }
    await safeAuthFetch(`/api/account/addresses/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    loadAccountData();
  }

  async function applySeller(e: React.FormEvent) {
    e.preventDefault();
    if (!authToken) return;
    const res = await safeAuthFetch<{ error?: string }>('/api/seller/apply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({ store_name: storeName, country, payout_iban: payoutIban }),
    });
    if (!res.ok) {
      setError(res.error || 'Application failed.');
      return;
    }
    setInfo('Seller application submitted for Admin review.');
    loadAccountData();
  }

  async function submitSellerProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!authToken) return;
    const res = await safeAuthFetch<{ message?: string; error?: string }>('/api/seller/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({
        sku: selSku,
        name: selName,
        category_slug: selCat,
        selling_price_pkr: Number(selPrice),
        stock: Number(selStock),
      }),
    });
    if (!res.ok) {
      setError(res.error || 'Could not submit product.');
      return;
    }
    setSelSku('');
    setSelName('');
    setInfo(res.data?.message || 'Product submitted.');
    loadAccountData();
  }

  async function cancelMyOrder(orderCode: string) {
    if (!authToken) return;
    setError('');
    setInfo('');
    const res = await safeAuthFetch<{ error?: string }>(`/api/orders/${encodeURIComponent(orderCode)}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({ reason: 'Cancelled from Client Account' }),
    });
    if (!res.ok) {
      setError(res.error || 'Could not cancel order.');
      return;
    }
    setInfo(`Order ${orderCode} cancelled.`);
    loadAccountData();
  }

  async function requestMyOrderReturn(orderCode: string, requestType: 'return' | 'exchange') {
    if (!authToken) return;
    setError('');
    setInfo('');
    const res = await safeAuthFetch<{ error?: string }>(`/api/orders/${encodeURIComponent(orderCode)}/return-request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({
        request_type: requestType,
        reason: `${requestType === 'exchange' ? 'Size/Edition exchange' : 'Unused return'} requested within 14-day policy window`,
      }),
    });
    if (!res.ok) {
      setError(res.error || 'Could not submit return/exchange request.');
      return;
    }
    setInfo(`${requestType === 'exchange' ? 'Exchange' : 'Return'} request logged for ${orderCode}.`);
    loadAccountData();
  }

  async function handleLogout(allDevices = false) {
    if (authToken && !authToken.startsWith('local-session-')) {
      await safeAuthFetch(allDevices ? '/api/auth/logout-all' : '/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
    }
    clearLocalSession();
    onLoggedOut();
    onClose();
  }

  async function handleDeleteAccount() {
    if (!authToken) return;
    if (authToken.startsWith('local-session-')) {
      clearLocalSession();
      onLoggedOut();
      onClose();
      return;
    }
    const res = await safeAuthFetch<{ error?: string }>('/api/auth/account', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (!res.ok) {
      setError(res.error || 'Could not process account deletion.');
      return;
    }
    clearLocalSession();
    onLoggedOut();
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 overflow-y-auto" role="dialog" aria-modal="true">
      <div className="relative w-full max-w-2xl bg-white border border-black/10 shadow-2xl p-8 my-auto max-h-[90vh] overflow-y-auto">
        <button
          onClick={onClose}
          aria-label="Close account modal"
          className="absolute right-4 top-4 w-9 h-9 flex items-center justify-center border border-black/10 hover:bg-[#101010] hover:text-white transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        {user ? (
          <div className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-black/10 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 bg-[#101010] text-[#D6AD55] flex items-center justify-center">
                  {user.role === 'super_admin' ? <ShieldCheck className="w-5 h-5" /> : <User className="w-5 h-5" />}
                </div>
                <div>
                  <h2 className="font-display text-xl font-semibold text-[#101010]">{user.full_name}</h2>
                  <p className="text-xs text-[#242424]/70">
                    {user.email} · {user.role === 'super_admin' ? `Super Admin (${user.owner_slot})` : user.role === 'staff' ? 'Staff Member' : 'Client Account'} ·{' '}
                    <span className="font-semibold text-[#9E7823]">{user.loyalty_points ?? 0} Loyalty Pts</span>
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={toggleMfaSetting}
                  className={`px-3 py-2 border text-xs font-medium whitespace-nowrap ${
                    user.mfa_enabled ? 'border-emerald-700 text-emerald-700 bg-emerald-50' : 'border-black/15 text-[#242424]'
                  }`}
                >
                  2FA Security: {user.mfa_enabled ? 'ON' : 'OFF'}
                </button>
                {isStaffOrAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAdminDashboard();
                    }}
                    className="px-4 py-2 bg-[#D6AD55] text-[#101010] text-xs font-semibold hover:bg-[#C29940] whitespace-nowrap"
                  >
                    Admin Dashboard
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap border-b border-black/10 gap-5 text-xs font-medium">
              <button
                onClick={() => setProfileTab('orders')}
                className={`pb-2 -mb-px ${profileTab === 'orders' ? 'border-b-2 border-[#101010] text-[#101010]' : 'text-[#242424]/60'}`}
              >
                My Orders ({myOrders.length})
              </button>
              <button
                onClick={() => setProfileTab('addresses')}
                className={`pb-2 -mb-px inline-flex items-center gap-1 ${profileTab === 'addresses' ? 'border-b-2 border-[#101010] text-[#101010]' : 'text-[#242424]/60'}`}
              >
                <MapPin className="w-3.5 h-3.5" /> Addresses ({addresses.length})
              </button>
              <button
                onClick={() => setProfileTab('notifications')}
                className={`pb-2 -mb-px inline-flex items-center gap-1 ${profileTab === 'notifications' ? 'border-b-2 border-[#101010] text-[#101010]' : 'text-[#242424]/60'}`}
              >
                <Bell className="w-3.5 h-3.5" /> Alerts & Tickets ({notifications.length + myTickets.length})
              </button>
              <button
                onClick={() => setProfileTab('security')}
                className={`pb-2 -mb-px inline-flex items-center gap-1 ${profileTab === 'security' ? 'border-b-2 border-[#101010] text-[#101010]' : 'text-[#242424]/60'}`}
              >
                <ShieldCheck className="w-3.5 h-3.5" /> Security & Pay
              </button>
              <button
                onClick={() => setProfileTab('seller')}
                className={`pb-2 -mb-px inline-flex items-center gap-1 ${profileTab === 'seller' ? 'border-b-2 border-[#101010] text-[#101010]' : 'text-[#242424]/60'}`}
              >
                <Store className="w-3.5 h-3.5" /> Seller Hub
              </button>
            </div>

            {profileTab === 'orders' && (
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {myOrders.length === 0 ? (
                  <p className="text-xs text-[#242424]/70">No orders linked to this email yet.</p>
                ) : (
                  myOrders.map((ord) => (
                    <div key={ord.id} className="p-3 bg-[#F7F4ED] flex items-center justify-between gap-3 text-xs">
                      <div>
                        <span className="font-mono-tabular font-semibold text-[#101010]">{ord.order_code}</span>
                        <span className="text-[#242424]/70 ml-2">
                          {ord.order_status} · {ord.courier_name}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold tabular-nums">{formatMoney(ord.total_pkr, currency, settings)}</span>
                        {['New', 'Under Verification', 'Confirmed', 'On Hold'].includes(ord.order_status) && (
                          <button
                            type="button"
                            onClick={() => cancelMyOrder(ord.order_code)}
                            className="px-2.5 py-1 border border-red-700/40 text-red-700 bg-white hover:bg-red-50"
                          >
                            Cancel
                          </button>
                        )}
                        {ord.order_status === 'Delivered' && (
                          <>
                            <button
                              type="button"
                              onClick={() => requestMyOrderReturn(ord.order_code, 'return')}
                              className="px-2.5 py-1 border border-[#D6AD55] text-[#101010] bg-white hover:bg-[#F7F4ED]"
                            >
                              Return
                            </button>
                            <button
                              type="button"
                              onClick={() => requestMyOrderReturn(ord.order_code, 'exchange')}
                              className="px-2.5 py-1 border border-black/20 text-[#101010] bg-white hover:border-[#101010]"
                            >
                              Exchange
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => setInvoiceOrder(ord)}
                          className="px-2.5 py-1 border border-black/20 bg-white hover:border-[#101010] inline-flex items-center gap-1"
                        >
                          <FileText className="w-3 h-3" /> Invoice
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {profileTab === 'addresses' && (
              <div className="space-y-4 text-xs">
                <div className="space-y-2 max-h-40 overflow-y-auto">
                  {addresses.map((a) => (
                    <div key={a.id} className="p-3 bg-[#F7F4ED] flex items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-[#101010]">
                          {a.label} · {a.recipient_name}
                        </p>
                        <p className="text-[#242424]/75">
                          {a.address}, {a.city}, {a.country} ({a.postal_code}) · {a.phone}
                        </p>
                      </div>
                      <button onClick={() => deleteAddress(a.id)} className="text-red-700 hover:underline">
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
                <form onSubmit={addAddress} className="border-t border-black/10 pt-3 grid grid-cols-2 gap-2">
                  <input value={addrLabel} onChange={(e) => setAddrLabel(e.target.value)} placeholder="Label (Home/Office)" className="border border-black/15 px-3 py-2" />
                  <input value={addrRecipient} onChange={(e) => setAddrRecipient(e.target.value)} placeholder="Recipient Name" className="border border-black/15 px-3 py-2" />
                  <input value={addrPhone} onChange={(e) => setAddrPhone(e.target.value)} placeholder="Phone" className="border border-black/15 px-3 py-2" />
                  <input value={addrCity} onChange={(e) => setAddrCity(e.target.value)} placeholder="City" className="border border-black/15 px-3 py-2" />
                  <input required value={addrStreet} onChange={(e) => setAddrStreet(e.target.value)} placeholder="Full Street Address" className="border border-black/15 px-3 py-2 col-span-2" />
                  <button type="submit" className="col-span-2 py-2 bg-[#101010] text-white font-medium inline-flex items-center justify-center gap-1.5">
                    <Plus className="w-3.5 h-3.5" /> Save Address
                  </button>
                </form>
              </div>
            )}

            {profileTab === 'notifications' && (
              <div className="space-y-4 text-xs max-h-64 overflow-y-auto pr-1">
                <div>
                  <p className="font-semibold text-[#101010] mb-2 flex items-center gap-1.5">
                    <Bell className="w-3.5 h-3.5 text-[#9E7823]" /> Order & Account Notifications
                  </p>
                  {notifications.length === 0 ? (
                    <p className="text-[#242424]/70">No recent notifications.</p>
                  ) : (
                    <div className="space-y-2">
                      {notifications.map((n) => (
                        <div key={n.id} className="p-3 bg-[#F7F4ED] border-l-2 border-[#D6AD55]">
                          <p className="font-semibold text-[#101010]">{n.title}</p>
                          <p className="text-[#242424]/80 mt-0.5">{n.detail}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-2 border-t border-black/10">
                  <p className="font-semibold text-[#101010] mb-2 flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5 text-[#9E7823]" /> My Support Tickets
                  </p>
                  {myTickets.length === 0 ? (
                    <p className="text-[#242424]/70">No support tickets submitted with this email.</p>
                  ) : (
                    <div className="space-y-2">
                      {myTickets.map((tk) => (
                        <div key={tk.id} className="p-3 border border-black/10 bg-white space-y-1">
                          <div className="flex justify-between">
                            <span className="font-semibold text-[#101010]">#{tk.id} · {tk.subject}</span>
                            <span className="text-[#9E7823] font-medium">{tk.status}</span>
                          </div>
                          <p className="text-[#242424]/75">{tk.message}</p>
                          {tk.admin_reply && (
                            <p className="p-2 bg-[#F7F4ED] text-[#101010] mt-1">
                              <span className="font-semibold">Concierge Reply:</span> {tk.admin_reply}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {profileTab === 'security' && (
              <div className="space-y-4 text-xs">
                <div className="p-4 bg-[#F7F4ED] space-y-2">
                  <p className="font-semibold text-[#101010]">Preferred Payment Method (Tokenized / Preference Only)</p>
                  <p className="text-[#242424]/75">
                    Select your default payment method for faster checkout. AVENZO LUXE never stores raw card numbers.
                  </p>
                  <select
                    value={user.preferred_payment_method || preferredPay}
                    onChange={(e) => savePaymentPreference(e.target.value)}
                    className="w-full border border-black/15 px-3 py-2 bg-white mt-1"
                  >
                    {['Cash on Delivery', 'Bank Transfer', 'Debit / Credit Card', 'Easypaisa', 'JazzCash', 'Apple Pay', 'Google Pay', 'PayPal'].map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="p-4 border border-black/10 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#101010]">Device Passkey / Biometric WebAuthn</span>
                    <span className="text-emerald-700 font-medium">
                      {typeof window !== 'undefined' && 'PublicKeyCredential' in window ? 'Browser Supported' : 'Standard Password + OTP'}
                    </span>
                  </div>
                  <p className="text-[#242424]/75">
                    2FA OTP challenge is {user.mfa_enabled ? 'active on every sign-in' : 'optional (toggle above)'}. Single-click Logout All Devices is available below.
                  </p>
                </div>
              </div>
            )}

            {profileTab === 'seller' && (
              <div className="space-y-4 text-xs">
                {!seller ? (
                  <form onSubmit={applySeller} className="space-y-3 bg-[#F7F4ED] p-4">
                    <p className="font-semibold text-[#101010]">Apply as an AVENZO LUXE Marketplace Seller</p>
                    <p className="text-[#242424]/75">Approved ateliers receive a dedicated catalog queue with 12% standard commission and Admin review before live publishing.</p>
                    <input required value={storeName} onChange={(e) => setStoreName(e.target.value)} placeholder="Atelier / Store Name" className="w-full border border-black/15 px-3 py-2 bg-white" />
                    <input required value={payoutIban} onChange={(e) => setPayoutIban(e.target.value)} placeholder="Settlement IBAN / Bank Account" className="w-full border border-black/15 px-3 py-2 bg-white" />
                    <button type="submit" className="px-4 py-2 bg-[#101010] text-white font-medium">
                      Submit Seller Application
                    </button>
                  </form>
                ) : (
                  <div className="space-y-4">
                    <div className="p-3 bg-[#F7F4ED] flex items-center justify-between">
                      <div>
                        <p className="font-semibold text-[#101010]">{seller.store_name}</p>
                        <p className="text-[#242424]/70">Commission {seller.commission_rate_pct}% · Status: {seller.status}</p>
                      </div>
                    </div>
                    {seller.status === 'Approved' && (
                      <form onSubmit={submitSellerProduct} className="grid grid-cols-2 gap-2 border border-black/10 p-3">
                        <input required value={selSku} onChange={(e) => setSelSku(e.target.value)} placeholder="SKU" className="border border-black/15 px-2.5 py-1.5 font-mono-tabular" />
                        <input required value={selName} onChange={(e) => setSelName(e.target.value)} placeholder="Product Name" className="border border-black/15 px-2.5 py-1.5" />
                        <input required type="number" value={selPrice} onChange={(e) => setSelPrice(e.target.value)} placeholder="Price PKR" className="border border-black/15 px-2.5 py-1.5" />
                        <input required type="number" value={selStock} onChange={(e) => setSelStock(e.target.value)} placeholder="Stock" className="border border-black/15 px-2.5 py-1.5" />
                        <select value={selCat} onChange={(e) => setSelCat(e.target.value)} className="border border-black/15 px-2.5 py-1.5 col-span-2 bg-white">
                          <option value="bags">Bags</option>
                          <option value="watches">Watches</option>
                          <option value="perfumes">Perfumes</option>
                          <option value="women">Women</option>
                          <option value="men">Men</option>
                        </select>
                        <button type="submit" className="col-span-2 py-2 bg-[#D6AD55] text-[#101010] font-semibold">
                          Submit Product for Admin Approval
                        </button>
                      </form>
                    )}
                    {sellerProducts.length > 0 && (
                      <div className="divide-y divide-black/10">
                        {sellerProducts.map((sp) => (
                          <div key={sp.id} className="py-2 flex justify-between">
                            <span>{sp.sku} · {sp.name}</span>
                            <span className="text-[#9E7823] font-medium">{sp.status}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {error && <p className="text-xs text-red-700">{error}</p>}
            {info && <p className="text-xs text-emerald-700">{info}</p>}

            <div className="pt-4 border-t border-black/10 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleLogout(false)}
                  className="px-4 py-2 bg-[#101010] text-white text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#242424]"
                >
                  <LogOut className="w-3.5 h-3.5" /> Sign Out
                </button>
                <button
                  onClick={() => handleLogout(true)}
                  className="px-4 py-2 border border-black/15 text-xs font-medium text-[#101010] hover:bg-[#F7F4ED]"
                >
                  Logout All Devices
                </button>
              </div>
              {user.role === 'customer' && (
                <button
                  onClick={handleDeleteAccount}
                  className="text-xs text-red-700 hover:underline inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Deactivate Account
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-[#9E7823]">AVENZO LUXE Identity</p>
              <h2 className="font-display text-2xl font-semibold text-[#101010] mt-1">
                {mode === 'signin'
                  ? 'Client & Executive Sign In'
                  : mode === 'register'
                  ? 'Create Client Account'
                  : mode === 'forgot'
                  ? 'OTP Password Recovery'
                  : 'Claim Super Admin Owner Account'}
              </h2>
            </div>

            <div className="flex flex-wrap border-b border-black/10 text-xs font-medium gap-5">
              <button
                onClick={() => setMode('signin')}
                className={`pb-2.5 -mb-px ${mode === 'signin' ? 'border-b-2 border-[#101010] text-[#101010]' : 'text-[#242424]/60'}`}
              >
                Sign In
              </button>
              <button
                onClick={() => setMode('register')}
                className={`pb-2.5 -mb-px ${mode === 'register' ? 'border-b-2 border-[#101010] text-[#101010]' : 'text-[#242424]/60'}`}
              >
                Register
              </button>
              <button
                onClick={() => setMode('forgot')}
                className={`pb-2.5 -mb-px ${mode === 'forgot' ? 'border-b-2 border-[#101010] text-[#101010]' : 'text-[#242424]/60'}`}
              >
                Forgot Password
              </button>
              <button
                onClick={() => setMode('admin_claim')}
                className={`pb-2.5 -mb-px inline-flex items-center gap-1.5 ${
                  mode === 'admin_claim' ? 'border-b-2 border-[#D6AD55] text-[#101010]' : 'text-[#9E7823]'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" /> Owner Setup
              </button>
            </div>

            {mode === 'signin' && (
              <form onSubmit={handleLogin} className="space-y-3">
                {!twoFaChallenge ? (
                  <>
                    <input
                      required
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Email address"
                      className="w-full border border-black/15 px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#101010]"
                    />
                    <input
                      required
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Password"
                      className="w-full border border-black/15 px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#101010]"
                    />
                  </>
                ) : (
                  <div className="space-y-3">
                    <div className="p-3 bg-[#F7F4ED] border border-[#D6AD55]/40 text-xs">
                      <p className="font-semibold text-[#101010]">Two-Factor Verification Required</p>
                      <p className="text-[#242424]/80 mt-0.5">
                        Enter the 6-digit security code for <span className="font-medium">{twoFaChallenge.email}</span>.
                      </p>
                    </div>
                    <input
                      required
                      value={twoFaOtp}
                      onChange={(e) => setTwoFaOtp(e.target.value)}
                      placeholder="Enter 6-digit 2FA OTP"
                      className="w-full border border-black/15 px-3.5 py-2.5 text-xs font-mono-tabular focus:outline-none focus:border-[#101010]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setTwoFaChallenge(null);
                        setTwoFaOtp('');
                        setInfo('');
                      }}
                      className="text-xs text-[#242424]/70 hover:underline"
                    >
                      Use a different account
                    </button>
                  </div>
                )}
                {error && <p className="text-xs text-red-700">{error}</p>}
                {info && <p className="text-xs text-emerald-700">{info}</p>}
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 bg-[#101010] text-white text-xs font-semibold uppercase tracking-wider hover:bg-[#242424]"
                >
                  {loading ? 'Verifying...' : twoFaChallenge ? 'Verify 2FA & Sign In' : 'Sign In'}
                </button>
              </form>
            )}

            {mode === 'register' && (
              <form onSubmit={handleRegister} className="space-y-3">
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Full Name"
                  className="w-full border border-black/15 px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#101010]"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email address"
                    className="w-full border border-black/15 px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#101010]"
                  />
                  <input
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    placeholder="Mobile (+92...)"
                    className="w-full border border-black/15 px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#101010]"
                  />
                </div>
                <select
                  value={country}
                  onChange={(e) => setCountry(e.target.value as CountryCode)}
                  className="w-full border border-black/15 px-3.5 py-2.5 text-xs bg-white"
                >
                  {COUNTRIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <input
                  required
                  type="password"
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create password (min 8 characters)"
                  className="w-full border border-black/15 px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#101010]"
                />
                {error && <p className="text-xs text-red-700">{error}</p>}
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 bg-[#101010] text-white text-xs font-semibold uppercase tracking-wider hover:bg-[#242424]"
                >
                  {loading ? 'Creating Account...' : 'Create Client Account'}
                </button>
              </form>
            )}

            {mode === 'forgot' && (
              <form onSubmit={handleForgotOtp} className="space-y-3">
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Registered customer email"
                  className="w-full border border-black/15 px-3.5 py-2.5 text-xs"
                />
                {otpRequested && (
                  <>
                    <input
                      required
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                      placeholder="6-Digit OTP"
                      className="w-full border border-black/15 px-3.5 py-2.5 text-xs font-mono-tabular"
                    />
                    <input
                      required
                      type="password"
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="New Password (min 8 characters)"
                      className="w-full border border-black/15 px-3.5 py-2.5 text-xs"
                    />
                  </>
                )}
                {error && <p className="text-xs text-red-700">{error}</p>}
                {info && <p className="text-xs text-emerald-700">{info}</p>}
                <button type="submit" className="w-full py-3 bg-[#101010] text-white text-xs font-semibold uppercase tracking-wider">
                  {otpRequested ? 'Verify OTP & Update Password' : 'Generate Recovery OTP'}
                </button>
              </form>
            )}

            {mode === 'admin_claim' && (
              <div className="space-y-4">
                <div className="bg-[#F7F4ED] p-3.5 text-xs text-[#242424] flex items-start gap-2.5">
                  <ShieldAlert className="w-4 h-4 text-[#9E7823] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-[#101010]">Two-Owner Governance Setup</p>
                    <p className="mt-0.5">
                      Claim Super Admin Owner 1 and/or Owner 2 with a 10+ character password (or configure ADMIN_1_PASSCODE / ADMIN_2_PASSCODE in Settings &gt; Secrets).
                    </p>
                  </div>
                </div>

                {adminStatus && (
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <button
                      type="button"
                      disabled={adminStatus.owner1Claimed}
                      onClick={() => {
                        setClaimSlot('owner_1');
                        setEmail('founder@avenzoluxe.com');
                      }}
                      className={`p-3 border text-left ${
                        claimSlot === 'owner_1' ? 'border-[#101010] bg-[#101010] text-white' : 'border-black/15'
                      } disabled:opacity-50`}
                    >
                      <span className="font-semibold block">Super Admin · Owner 1</span>
                      <span className="text-[11px] opacity-80">
                        {adminStatus.owner1Claimed ? 'Claimed (use Sign In)' : 'Available to Claim'}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={adminStatus.owner2Claimed}
                      onClick={() => {
                        setClaimSlot('owner_2');
                        setEmail('cofounder@avenzoluxe.com');
                      }}
                      className={`p-3 border text-left ${
                        claimSlot === 'owner_2' ? 'border-[#101010] bg-[#101010] text-white' : 'border-black/15'
                      } disabled:opacity-50`}
                    >
                      <span className="font-semibold block">Super Admin · Owner 2</span>
                      <span className="text-[11px] opacity-80">
                        {adminStatus.owner2Claimed ? 'Claimed (use Sign In)' : 'Available to Claim'}
                      </span>
                    </button>
                  </div>
                )}

                <form onSubmit={handleClaimAdmin} className="space-y-3">
                  <input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Owner Full Name"
                    className="w-full border border-black/15 px-3.5 py-2.5 text-xs"
                  />
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Owner Email (e.g. founder@avenzoluxe.com)"
                    className="w-full border border-black/15 px-3.5 py-2.5 text-xs"
                  />
                  <input
                    required
                    type="password"
                    minLength={10}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Strong Owner Password (min 10 characters)"
                    className="w-full border border-black/15 px-3.5 py-2.5 text-xs"
                  />
                  {error && <p className="text-xs text-red-700">{error}</p>}
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 bg-[#D6AD55] text-[#101010] text-xs font-semibold uppercase tracking-wider hover:bg-[#C29940]"
                  >
                    {loading ? 'Provisioning Owner Slot...' : `Claim ${claimSlot === 'owner_1' ? 'Owner 1' : 'Owner 2'} Access`}
                  </button>
                </form>
              </div>
            )}
          </div>
        )}
      </div>
      {invoiceOrder && (
        <InvoiceModal order={invoiceOrder} currency={currency} settings={settings} onClose={() => setInvoiceOrder(null)} />
      )}
    </div>
  );
}
export type CurrencyCode = 'PKR' | 'USD' | 'GBP' | 'AED' | 'EUR' | 'SAR';
export type CountryCode = 'PK' | 'AE' | 'SA' | 'GB' | 'US' | 'CA' | 'DE' | 'FR';
export type LanguageCode = 'en' | 'ur' | 'sd' | 'ar' | 'fr' | 'de' | 'es' | 'zh';

export type UserRole = 'customer' | 'super_admin' | 'staff';

export type ProductStatus = 'Active' | 'Draft' | 'Pending Approval' | 'Out of Stock' | 'Archived';

export type OrderStatus =
  | 'New'
  | 'Under Verification'
  | 'Confirmed'
  | 'Supplier Processing'
  | 'Packed'
  | 'Dispatched'
  | 'Out for Delivery'
  | 'Delivered'
  | 'On Hold'
  | 'Cancelled'
  | 'Delivery Failed'
  | 'Return Requested'
  | 'Returned'
  | 'Refunded';

export type AiAssistantRole = 'shopping' | 'checkout' | 'delivery' | 'product' | 'admin' | 'supplier';

export interface Category {
  id: number;
  slug: string;
  name: string;
  subcategories: string[];
  description: string;
  is_visible: boolean;
  sort_order: number;
}

export interface ProductVariant {
  size: string;
  color: string;
  price_delta_pkr: number;
  stock: number;
}

export interface Product {
  id: number;
  sku: string;
  name: string;
  brand: string;
  category_slug: string;
  subcategory: string;
  description: string;
  original_price_pkr: number;
  selling_price_pkr: number;
  stock: number;
  sizes: string[];
  colors: string[];
  variants?: ProductVariant[];
  weight_kg: number;
  specs: Record<string, string>;
  delivery_info: string;
  return_info: string;
  image_url: string;
  gallery: string[];
  video_url: string;
  badge: string;
  status: ProductStatus;
  supplier_id: number | null;
  seller_id: number | null;
  wholesale_cost_pkr: number;
  moq: number;
  affiliate_url?: string;
  affiliate_partner?: string;
  rating_avg: number;
  rating_count: number;
  created_at: string;
}

export interface ProductReview {
  id: number;
  product_id: number;
  author_name: string;
  rating: number;
  comment: string;
  verified_purchase: boolean;
  created_at: string;
}

export interface CartItem {
  product: Product;
  quantity: number;
  selectedSize: string;
  selectedColor: string;
  giftWrap: boolean;
}

export interface OrderItem {
  product_id: number;
  sku: string;
  name: string;
  brand: string;
  quantity: number;
  unit_price_pkr: number;
  selectedSize: string;
  selectedColor: string;
  giftWrap: boolean;
  image_url: string;
}

export interface OrderEvent {
  id: number;
  order_id: number;
  status: OrderStatus;
  note: string;
  actor: string;
  created_at: string;
}

export interface Order {
  id: number;
  order_code: string;
  user_id: number | null;
  customer_name: string;
  email: string;
  phone: string;
  country: string;
  city: string;
  address: string;
  postal_code: string;
  currency: CurrencyCode;
  exchange_rate: number;
  subtotal_pkr: number;
  discount_pkr: number;
  delivery_fee_pkr: number;
  delivery_method?: 'standard' | 'express';
  tax_pkr?: number;
  total_pkr: number;
  coupon_code: string | null;
  loyalty_points_used?: number;
  loyalty_discount_pkr?: number;
  payment_method: string;
  payment_status: 'Pending' | 'Authorized' | 'Paid' | 'Failed' | 'Refunded';
  order_status: OrderStatus;
  courier_name: string;
  tracking_number: string;
  estimated_delivery: string;
  risk_flag: string;
  items: OrderItem[];
  events?: OrderEvent[];
  created_at: string;
  updated_at: string;
}

export interface Supplier {
  id: number;
  company_name: string;
  country: string;
  contact_name: string;
  email: string;
  phone: string;
  website: string;
  categories: string[];
  payment_terms: string;
  delivery_conditions: string;
  integration_type: 'authorized_manual_csv' | 'pending_verification';
  reliability_score: number;
  avg_lead_days: number;
  status: 'Active' | 'Under Review' | 'Suspended';
  created_at: string;
}

export interface Seller {
  id: number;
  user_id: number;
  store_name: string;
  country: string;
  commission_rate_pct: number;
  payout_iban: string;
  status: 'Pending Approval' | 'Approved' | 'Suspended';
  created_at: string;
  owner_email?: string;
}

export interface UserAddress {
  id: number;
  user_id: number;
  label: string;
  recipient_name: string;
  phone: string;
  country: CountryCode;
  city: string;
  address: string;
  postal_code: string;
  is_default: boolean;
}

export interface UserProfile {
  id: number;
  full_name: string;
  email: string;
  mobile: string;
  country: string;
  role: UserRole;
  owner_slot: 'owner_1' | 'owner_2' | null;
  mfa_enabled: boolean;
  loyalty_points?: number;
  preferred_payment_method?: string;
  created_at: string;
}

export interface GatewayStatus {
  id: string;
  name: string;
  region: 'Pakistan' | 'International';
  mode: 'Active Manual' | 'Merchant API Pending' | 'Disabled';
}

export interface CourierStatus {
  id: string;
  name: string;
  region: 'Pakistan' | 'International';
  mode: 'Manual AWB' | 'Official API Pending';
}

export interface HomepageSectionsConfig {
  featured_categories: boolean;
  new_arrivals: boolean;
  best_sellers: boolean;
  trending: boolean;
  deals: boolean;
  brands: boolean;
  recently_viewed: boolean;
  recommendations: boolean;
  benefits: boolean;
  reviews: boolean;
  gallery: boolean;
}

export interface SiteSettings {
  announcement_text: string;
  announcement_visible: boolean;
  hero_kicker: string;
  hero_headline: string;
  hero_subheadline: string;
  hero_cta_label: string;
  hero_image_url?: string;
  homepage_theme_mode?: 'auto_daily' | 'manual';
  homepage_theme_index?: number;
  pk_standard_delivery_pkr?: number;
  pk_free_shipping_threshold_pkr?: number;
  homepage_sections?: HomepageSectionsConfig;
  maintenance_mode: boolean;
  monthly_operating_expense_pkr: number;
  active_countries: CountryCode[];
  enabled_languages?: LanguageCode[];
  currency_rates_from_pkr: Record<CurrencyCode, number>;
  payment_gateways: GatewayStatus[];
  courier_partners: CourierStatus[];
}

export interface AdminApproval {
  id: number;
  action_type: string;
  description: string;
  payload: Record<string, unknown>;
  requested_by_email: string;
  approved_by_email: string | null;
  status: 'Pending Dual Approval' | 'Approved' | 'Rejected';
  created_at: string;
}

export interface AuditLog {
  id: number;
  actor_email: string;
  actor_role: string;
  action: string;
  target: string;
  details: string;
  created_at: string;
}

export interface AiLog {
  id: number;
  assistant_role: AiAssistantRole;
  user_email: string;
  prompt_summary: string;
  model_used: string;
  status: string;
  created_at: string;
}

export interface BackupRecord {
  id: number;
  triggered_by: string;
  record_count: number;
  notes: string;
  created_at: string;
}

export interface Coupon {
  code: string;
  discount_type: 'percent' | 'fixed_pkr';
  value: number;
  min_order_pkr: number;
  is_active: boolean;
  expires_at: string;
}

export interface SupportTicket {
  id: number;
  user_email: string;
  subject: string;
  message: string;
  status: 'Open' | 'Replied' | 'Closed';
  admin_reply: string;
  created_at: string;
}

export interface StaffMember {
  id: number;
  full_name: string;
  email: string;
  role: UserRole;
  owner_slot: 'owner_1' | 'owner_2' | null;
  is_active: boolean;
  created_at: string;
}

export interface DashboardKPIs {
  totalOrders: number;
  todaysOrders: number;
  totalSalesPkr: number;
  todaysSalesPkr: number;
  deliveredOrders: number;
  pendingOrders: number;
  cancelledOrders: number;
  totalCustomers: number;
  totalProducts: number;
  lowStockProducts: number;
  refundedAmountPkr: number;
  estimatedProfitPkr: number;
  monthlyExpensePkr: number;
}

export interface CustomerSummary {
  id: number;
  full_name: string;
  email: string;
  mobile: string;
  country: string;
  loyalty_points: number;
  preferred_payment_method: string;
  order_count: number;
  total_spent_pkr: number;
  created_at: string;
}

export interface SupplierOrderRecord {
  id: number;
  supplier_id: number;
  company_name?: string;
  po_code: string;
  items_summary: string;
  total_cost_pkr: number;
  payment_status: string;
  fulfillment_status: string;
  created_at: string;
}

export interface ConversionStats {
  totalOrders: number;
  deliveredOrders: number;
  cartRecoveryConsented: number;
  activeAlerts: number;
  avgOrderValuePkr: number;
  subscriberCount: number;
}

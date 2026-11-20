export type Language = 'en' | 'ta';

export type OilUse = 'chekku_oils' | 'sprouted_mixes' | 'pantry';
export type ProductBadge = 'best_seller' | 'new' | 'offer' | 'few_left' | 'cold_pressed';
export type ProductStatus = 'live' | 'hidden' | 'draft';

export interface ProductVariant {
  id: string;
  productId: string;
  sku: string;
  sizeLabel: string; // e.g. "250 ml", "500 ml", "1 L", "5 L", "15 L tin"
  volumeMl: number;
  weightGrams: number;
  boxDimensionsCm: { l: number; w: number; h: number };
  mrpPaise: number;
  pricePaise: number;
  costPaise: number;
  barcode: string;
  onHand: number;
  reserved: number;
  minLevel: number;
  isActive: boolean;
}

export interface Product {
  id: string;
  slug: string;
  categorySlug: string;
  useType: OilUse;
  nameEn: string;
  nameTa: string;
  shortTagEn: string;
  shortTagTa: string;
  descriptionEn: string;
  descriptionTa: string;
  benefitsEn: string[];
  benefitsTa: string[];
  howToUseEn: string;
  howToUseTa: string;
  nutrition: { energyKcal: number; totalFatG: number; mufaG: number; pufaG: number; transFatG: number };
  storageEn: string;
  storageTa: string;
  shelfLifeDays: number;
  hsnCode: string;
  gstPercent: number;
  attributes: {
    bestForEn: string;
    bestForTa: string;
    strength: 1 | 2 | 3 | 4 | 5;
    purityBadgeEn: string;
    purityBadgeTa: string;
  };
  badges: ProductBadge[];
  images: string[];
  videoUrl?: string;
  status: ProductStatus;
  rating: number;
  reviewCount: number;
  salesLast30Days: number;
  seoTitle: string;
  seoDescription: string;
  variants: ProductVariant[];
}

export interface Batch {
  id: string;
  batchNumber: string;
  productId: string;
  productNameEn: string;
  variantId: string;
  sizeLabel: string;
  pressedOn: string; // YYYY-MM-DD
  bestBefore: string; // YYYY-MM-DD
  seedSource: string;
  qtyMade: number;
  qtyAvailable: number;
  labReportUrl: string;
  labSummary: {
    ffaPercent: string;
    peroxideValue: string;
    moisturePercent: string;
    adulterationTest: 'Passed — 0% Mineral/Argemone Oil';
    testedLab: string;
  };
  status: 'active' | 'near_expiry' | 'exhausted';
}

export interface StockMovement {
  id: string;
  variantId: string;
  sku: string;
  productName: string;
  batchNumber: string;
  type: 'in' | 'order' | 'cancel' | 'return' | 'damage' | 'adjust';
  qty: number; // positive or negative
  reason: string;
  orderId?: string;
  staffName: string;
  createdAt: string;
}

export interface StockReservation {
  id: string;
  cartToken: string;
  items: Array<{ variantId: string; batchId: string; qty: number }>;
  expiresAt: string;
  status: 'active' | 'converted' | 'released';
}

export type CustomerGroup = 'Regular' | 'Wholesale' | 'VIP' | 'Inactive';

export interface Address {
  id: string;
  customerId: string;
  name: string;
  phone: string;
  line1: string;
  line2?: string;
  landmark?: string;
  city: string;
  state: string;
  pincode: string;
  isDefault: boolean;
}

export interface Customer {
  id: string;
  uid?: string;
  photoURL?: string;
  name: string;
  phone: string; // E.164 +91XXXXXXXXXX
  email: string;
  language: Language;
  group: CustomerGroup;
  walletPaise: number;
  auraPoints: number;
  referralCode: string;
  referredBy?: string;
  totalOrders: number;
  totalSpentPaise: number;
  lastOrderDate?: string;
  failedCodCount: number;
  codAllowed: boolean;
  marketingConsent: boolean;
  consentAt?: string;
  blocked: boolean;
  notes: string;
  city: string;
  pincode: string;
  isSubscriber?: boolean;
  hasComplaint?: boolean;
  createdAt: string;
}

export type OrderStatus =
  | 'pending_payment'
  | 'cod_pending_otp'
  | 'confirmed'
  | 'packed'
  | 'shipped'
  | 'out_for_delivery'
  | 'delivered'
  | 'failed_delivery'
  | 'rto'
  | 'rto_received'
  | 'cancelled'
  | 'return_requested'
  | 'returned'
  | 'refunded';

export type PaymentStatus = 'none' | 'paid' | 'pending' | 'failed' | 'refunded' | 'cod_collected';
export type PaymentMethod = 'direct' | 'upi' | 'card' | 'netbanking' | 'wallet' | 'cod';
export type OrderSource = 'website' | 'whatsapp' | 'phone' | 'admin';

export interface OrderItem {
  id: string;
  productId: string;
  variantId: string;
  batchId: string;
  batchNumber: string;
  nameEn: string;
  nameTa: string;
  sizeLabel: string;
  image: string;
  qty: number;
  unitPricePaise: number;
  costPaise: number;
  hsnCode: string;
  gstPercent: number;
  taxPaise: number;
  isGift?: boolean;
}

export interface OrderEvent {
  id: string;
  type: string;
  message: string;
  actor: 'customer' | 'staff' | 'system' | 'courier';
  actorName: string;
  createdAt: string;
}

export interface PackingChecklist {
  rightItems: boolean;
  leakProofSeal: boolean;
  packingPhotoUrl: string;
  invoiceInside: boolean;
  completedBy?: string;
  completedAt?: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  invoiceNumber: string;
  customerId: string;
  uid?: string;
  customerName: string;
  customerEmail?: string;
  customerPhone: string;
  address: Address;
  isInsideMadurai?: boolean;
  delhiveryZone?: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  subtotalPaise: number;
  comboDiscountPaise: number;
  couponDiscountPaise: number;
  walletUsedPaise: number;
  pointsUsed: number;
  pointsDiscountPaise: number;
  shippingPaise: number;
  codFeePaise: number;
  taxableValuePaise: number;
  taxPaise: number;
  roundOffPaise: number;
  totalPaise: number;
  couponCode?: string;
  source: OrderSource;
  utmSource?: string;
  utmCampaign?: string;
  giftMessage?: string;
  notes: string;
  isFraudFlagged?: boolean;
  courierName?: string;
  awbNumber?: string;
  trackingUrl?: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  packingChecklist: PackingChecklist;
  items: OrderItem[];
  events: OrderEvent[];
  placedAt: string;
  updatedAt: string;
}

export interface CourierPartner {
  id: string;
  code: 'shiprocket' | 'delhivery' | 'dtdc' | 'indiapost' | 'local';
  name: string;
  isActive: boolean;
  priority: number;
  accountStatus: 'connected' | 'sandbox';
  pickupAddress: string;
  pickupPincode: string;
  walletBalancePaise: number;
  baseRatePaise: number;
  per500gPaise: number;
  avgDeliveryDays: number;
  failureRatePercent: number;
  damageRatePercent: number;
  avgCostPaise: number;
}

export interface ShippingRule {
  freeAbovePaise: number;
  flatLocalPaise: number;
  flatNationalPaise: number;
  codEnabled: boolean;
  codFeePaise: number;
  codMaxOrderPaise: number;
  codAllowedPincodePrefixes: string[];
  blockedPincodes: string[];
  selectionStrategy: 'priority' | 'cheapest' | 'fastest';
}

export interface Shipment {
  id: string;
  orderId: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  pincode: string;
  courierCode: string;
  courierName: string;
  awb: string;
  labelUrl: string;
  status: 'pickup_scheduled' | 'in_transit' | 'out_for_delivery' | 'delivered' | 'failed_delivery' | 'rto' | 'rto_received';
  weightGrams: number;
  boxSize: string;
  shippingCostPaise: number;
  codAmountPaise: number;
  attemptCount: number;
  failureReason?: string;
  pickupDate: string;
  lastUpdateAt: string;
  daysInTransit: number;
  rtoRestored?: boolean;
}

export interface CodRemittance {
  id: string;
  courierName: string;
  shipmentId: string;
  orderNumber: string;
  awb: string;
  amountPaise: number;
  expectedOn: string;
  receivedOn?: string;
  bankRef?: string;
  status: 'pending' | 'matched';
}

export interface ReturnClaim {
  id: string;
  orderId: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  type: 'leak' | 'damaged' | 'wrong_item' | 'not_delivered' | 'other';
  description: string;
  photos: string[];
  batchNumber?: string;
  status: 'open' | 'approved_replace' | 'approved_refund' | 'rejected' | 'more_photos';
  resolutionNote?: string;
  courierClaimStatus?: 'none' | 'raised' | 'settled';
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  orderNumber?: string;
  subject: string;
  status: 'open' | 'pending_customer' | 'resolved';
  assignedTo: string;
  messages: Array<{
    id: string;
    sender: 'customer' | 'staff';
    senderName: string;
    text: string;
    createdAt: string;
  }>;
  createdAt: string;
}

export interface Subscription {
  id: string;
  customerId: string;
  customerName: string;
  productId: string;
  variantId: string;
  productNameEn: string;
  sizeLabel: string;
  qty: number;
  frequencyDays: 15 | 30;
  discountPercent: number;
  nextRunAt: string;
  status: 'active' | 'paused' | 'cancelled';
  addressId: string;
  skipNext: boolean;
}

export interface Review {
  id: string;
  productId: string;
  customerName: string;
  city: string;
  rating: number;
  textEn: string;
  textTa?: string;
  photos: string[];
  isVoiceTamil?: boolean;
  voiceDurationSec?: number;
  verifiedPurchase: boolean;
  status: 'approved' | 'pending' | 'rejected';
  createdAt: string;
}

export interface Poll {
  id: string;
  questionEn: string;
  questionTa: string;
  options: Array<{
    id: string;
    productSlug: string;
    labelEn: string;
    labelTa: string;
    image: string;
    votes: number;
  }>;
  votedPhones: string[];
}

export interface HeroSlide {
  id: string;
  order: number;
  headlineEn: string;
  headlineTa: string;
  sublineEn: string;
  sublineTa: string;
  ctaTextEn: string;
  ctaTextTa: string;
  ctaLink: string;
  desktopImage: string;
  mobileImage: string;
  altTextEn: string;
  altTextTa: string;
  startDate: string;
  endDate: string;
  language: 'both' | 'en' | 'ta';
  abVariant: 'A' | 'B';
  views: number;
  clicks: number;
  ordersCount: number;
  isActive: boolean;
  status: 'published' | 'scheduled' | 'draft';
}

export interface AnnouncementItem {
  id: string;
  textEn: string;
  textTa: string;
  link: string;
  bgColor: string;
  countdownEnd?: string;
  isActive: boolean;
}

export interface PopupOffer {
  id: string;
  titleEn: string;
  titleTa: string;
  cheekyLineEn: string;
  cheekyLineTa: string;
  couponCode: string;
  trigger: 'delay_12s' | 'exit_intent' | 'scroll_50';
  showCount: number;
  signupCount: number;
  isActive: boolean;
}

export interface FlashSale {
  id: string;
  titleEn: string;
  titleTa: string;
  productIds: string[];
  discountPercent: number;
  startsAt: string;
  endsAt: string;
  stockLimit: number;
  soldCount: number;
  badgeTextEn: string;
  badgeTextTa: string;
  isActive: boolean;
  approvalStatus: 'approved' | 'pending_owner';
}

export interface Coupon {
  id: string;
  code: string;
  type: 'percent' | 'flat';
  value: number; // percent (e.g. 10) or paise (e.g. 10000 for Rs 100)
  minOrderPaise: number;
  maxDiscountPaise: number;
  usageLimit: number;
  usedCount: number;
  perCustomerLimit: number;
  customerGroup: 'All' | CustomerGroup;
  firstOrderOnly: boolean;
  stackable: boolean;
  startsAt: string;
  endsAt: string;
  revenuePaise: number;
  isActive: boolean;
  approvalStatus: 'approved' | 'pending_owner';
}

export interface ComboOffer {
  id: string;
  titleEn: string;
  titleTa: string;
  ruleTextEn: string;
  ruleTextTa: string;
  minQty: number;
  discountPercent: number;
  autoApply: boolean;
  isActive: boolean;
}

export interface FestivalCampaign {
  id: string;
  name: string;
  festival: 'Pongal' | 'Deepavali' | 'Aadi' | 'New Year';
  themeAccent: string;
  bannerHeadlineEn: string;
  bannerHeadlineTa: string;
  couponCode: string;
  startsAt: string;
  endsAt: string;
  isActive: boolean;
}

export interface OfferLandingPage {
  id: string;
  slug: string;
  headlineEn: string;
  headlineTa: string;
  productIds: string[];
  couponCode: string;
  visits: number;
  orders: number;
  isActive: boolean;
}

export interface MessageCampaign {
  id: string;
  name: string;
  channel: 'whatsapp' | 'sms' | 'email';
  segment: string;
  templateEn: string;
  templateTa: string;
  scheduledAt: string;
  sentCount: number;
  deliveredCount: number;
  openedCount: number;
  ordersCount: number;
  status: 'sent' | 'scheduled' | 'draft';
}

export interface AdSpendRecord {
  id: string;
  channel: 'Meta Ads' | 'Google Ads' | 'WhatsApp Broadcast' | 'Instagram Reels';
  utmCampaign: string;
  spendPaise: number;
  ordersCount: number;
  revenuePaise: number;
}

export interface PromotionVersion {
  id: string;
  tool: string;
  summary: string;
  changedBy: string;
  createdAt: string;
  snapshot: Partial<SiteConfig>;
}

export interface HomeSectionConfig {
  id: string;
  label: string;
  visible: boolean;
  order: number;
}

export interface SiteConfig {
  announcements: AnnouncementItem[];
  heroSlides: HeroSlide[];
  popups: PopupOffer[];
  flashSales: FlashSale[];
  coupons: Coupon[];
  combos: ComboOffer[];
  festivals: FestivalCampaign[];
  landingPages: OfferLandingPage[];
  messageCampaigns: MessageCampaign[];
  adSpends: AdSpendRecord[];
  homeSections: HomeSectionConfig[];
  maintenanceMode: boolean;
  maintenanceExpectedTime: string;
  version: number;
}

export type StaffRole =
  | 'Owner'
  | 'Manager'
  | 'Packing'
  | 'Marketing'
  | 'Support'
  | 'Accountant'
  | 'Content editor';

export interface StaffUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: StaffRole;
  isActive: boolean;
  twoFactorEnabled: boolean;
  lastLoginAt: string;
}

export interface AuditLogEntry {
  id: string;
  staffName: string;
  role: StaffRole;
  action: string;
  entity: string;
  entityId: string;
  before: string;
  after: string;
  ip: string;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  group: 'Orders' | 'Shipping' | 'Payments' | 'Stock' | 'Customers' | 'System';
  title: string;
  body: string;
  link: string;
  read: boolean;
  whatsappEnabled: boolean;
  createdAt: string;
}

export interface StoreSettings {
  businessName: string;
  legalName: string;
  gstin: string;
  fssaiNumber: string;
  grievanceOfficer: string;
  supportPhone: string;
  supportWhatsapp: string;
  supportEmail: string;
  address: string;
  invoicePrefix: string;
  minProfitMarginPercent: number;
  discountApprovalLimitPercent: number;
  refundApprovalLimitPaise: number;
  stockReservationMinutes: number;
  roundOffTotal: boolean;
  pointsPer10Rupees: number;
  pointValuePaise: number;
  dailySalesGoalPaise: number;
  razorpay?: RazorpayConfig;
  templates: Array<{
    key: string;
    label: string;
    en: string;
    ta: string;
  }>;
}

export interface RazorpayConfig {
  enabled: boolean;
  mode: 'test' | 'live';
  merchantName: string;
  upiIntentEnabled: boolean;
  autoCapture: boolean;
  connectedAt?: string;
  webhookPath: string;
}

export interface BlogPost {
  id: string;
  slug: string;
  categoryEn: string;
  categoryTa: string;
  titleEn: string;
  titleTa: string;
  excerptEn: string;
  excerptTa: string;
  contentEn: string[];
  contentTa: string[];
  image: string;
  readingMinutes: number;
  publishedAt: string;
  relatedProductSlug: string;
}

export interface CartLineInput {
  productId: string;
  variantId: string;
  qty: number;
  subscribeDays?: 15 | 30;
}

export interface PriceBreakdown {
  subtotalPaise: number;
  subscriptionDiscountPaise: number;
  comboDiscountPaise: number;
  couponDiscountPaise: number;
  walletUsedPaise: number;
  pointsUsed: number;
  pointsDiscountPaise: number;
  shippingPaise: number;
  codFeePaise: number;
  taxableValuePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  taxPaise: number;
  roundOffPaise: number;
  totalPaise: number;
  freeDeliveryRemainingPaise: number;
  isInsideMadurai?: boolean;
  delhiveryZoneLabel?: string;
  billableWeightGrams?: number;
  appliedComboLabel?: string;
  appliedCouponCode?: string;
  couponError?: string;
}

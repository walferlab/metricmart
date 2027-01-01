export type PaymentState =
  | "pending"
  | "processing"
  | "paid"
  | "failed"
  | "expired"
  | "refunded";

export type PaymentTransactionType = "product_purchase" | "wallet_deposit";

export type CashfreeMode = "sandbox" | "production";

export interface AppliedCouponInfo {
  code: string;
  discountPercent: number;
  label: string;
}

export interface ComputedCheckoutPricing {
  product: {
    id: string;
    seller_id: string;
    title: string;
    price: number;
    discount: number;
    pricing_type: "fixed" | "pay_what_you_want" | "free";
    suggested_price: number | null;
  };
  pricingType: "fixed" | "pay_what_you_want" | "free";
  minPrice: number;
  suggestedPrice: number | null;
  basePrice: number;
  productDiscountPct: number;
  priceAfterProductDiscount: number;
  couponApplied: AppliedCouponInfo | null;
  discountAmount: number;
  finalAmount: number;
}

export interface CashfreeCreateOrderResult {
  cfOrderId: string | null;
  orderId: string;
  paymentSessionId: string;
  orderStatus: string;
  orderExpiryTime: string | null;
  raw: Record<string, unknown>;
}

export interface CashfreeVerifiedOrderState {
  ok: boolean;
  status: PaymentState;
  saleId: string | null;
  alreadyFulfilled: boolean;
  cfOrderId?: string | null;
  cfPaymentId?: string | null;
  utr?: string | null;
  attemptFailed?: boolean;
  code?: string;
  error?: string;
  retryable?: boolean;
}

export interface VerifiedCashfreeWebhookEvent {
  eventType: string;
  eventTime: string | null;
  orderId: string;
  cfOrderId: string | null;
  cfPaymentId: string | null;
  paymentStatus: string | null;
  paymentAmount: number | null;
  orderAmount: number | null;
  currency: string | null;
  bankReference: string | null;
  paymentMessage: string | null;
  raw: Record<string, unknown>;
}

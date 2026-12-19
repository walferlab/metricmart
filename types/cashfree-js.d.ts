declare module "@cashfreepayments/cashfree-js" {
  export interface CashfreeCheckoutOptions {
    paymentSessionId: string;
    redirectTarget?: "_self" | "_blank" | "_modal" | "_top" | "_parent" | HTMLElement;
    returnUrl?: string;
  }

  export interface CashfreeCheckoutResult {
    error?: {
      message?: string;
      code?: string;
      type?: string;
    };
    redirect?: boolean;
    paymentDetails?: {
      paymentMessage?: string;
    };
  }

  export interface CashfreeJsInstance {
    checkout(options: CashfreeCheckoutOptions): Promise<CashfreeCheckoutResult | undefined>;
    version(): string;
  }

  export function load(options: {
    mode: "sandbox" | "production";
  }): Promise<CashfreeJsInstance | null>;
}

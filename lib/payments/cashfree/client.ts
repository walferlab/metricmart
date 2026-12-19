import { CFEnvironment, Cashfree } from "cashfree-pg";
import type { CashfreeMode } from "./types";

if (typeof window !== "undefined") {
  throw new Error("Cashfree server client must only be imported on the server");
}

export interface CashfreeConfig {
  clientId: string;
  clientSecret: string;
  mode: CashfreeMode;
  cfEnv: CFEnvironment;
  apiVersion: string;
}

export function getCashfreePublicMode(): CashfreeMode {
  const raw = (process.env.CASHFREE_ENVIRONMENT || "sandbox")
    .trim()
    .toLowerCase();
  if (raw === "production" || raw === "prod") {
    return "production";
  }
  if (raw === "sandbox" || raw === "test") {
    return "sandbox";
  }
  throw new Error(
    `Invalid CASHFREE_ENVIRONMENT value "${raw}". Expected "sandbox" or "production".`
  );
}

export function getCashfreeConfig(): CashfreeConfig {
  const clientId = process.env.CASHFREE_CLIENT_ID?.trim();
  const clientSecret = process.env.CASHFREE_CLIENT_SECRET?.trim();
  const apiVersion =
    process.env.CASHFREE_API_VERSION?.trim() || "2025-01-01";
  const mode = getCashfreePublicMode();

  if (!clientId || !clientSecret) {
    throw new Error(
      "Cashfree credentials (CASHFREE_CLIENT_ID and CASHFREE_CLIENT_SECRET) are not configured"
    );
  }

  return {
    clientId,
    clientSecret,
    mode,
    cfEnv:
      mode === "production" ? CFEnvironment.PRODUCTION : CFEnvironment.SANDBOX,
    apiVersion,
  };
}

export function createCashfreeClient(): {
  cashfree: Cashfree;
  config: CashfreeConfig;
} {
  const config = getCashfreeConfig();
  const cashfree = new Cashfree(
    config.cfEnv,
    config.clientId,
    config.clientSecret,
    undefined,
    undefined,
    undefined,
    false
  );
  cashfree.XApiVersion = config.apiVersion;
  return { cashfree, config };
}

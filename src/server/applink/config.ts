import "server-only";

/**
 * The only module that reads Applink settings from the environment.
 * Server-side only: never import from client code, never use a NEXT_PUBLIC_ prefix.
 * Read lazily so `next build` works without credentials.
 */

function required(name: string): string {
  const v = process.env[name]?.trim();
  if (!v) throw new Error(`[applink] Missing env ${name}. See .env.example.`);
  return v;
}

function optional(name: string): string | undefined {
  const v = process.env[name]?.trim();
  return v ? v.replace(/\/+$/, "") : undefined;
}

export function applinkCredentials() {
  return { applicationId: required("APPLINK_APP_ID"), password: required("APPLINK_PASSWORD") };
}

/** One URL per provisioned service. Unset = not enabled for this app. */
export const endpoints = {
  get otpRequest() {
    return optional("APPLINK_OTP_REQUEST_URL");
  },
  get otpVerify() {
    return optional("APPLINK_OTP_VERIFY_URL");
  },
  get subscriptionSend() {
    return optional("APPLINK_SUBSCRIPTION_SEND_URL");
  },
  get chargingInfo() {
    return optional("APPLINK_CHARGING_INFO_URL");
  },
  get smsSend() {
    return optional("APPLINK_SMS_SEND_URL");
  },
  /** CaaS step 1: reserves a charge and SMSes the subscriber a code. Unset = no tips. */
  get caasDebit() {
    return optional("APPLINK_CAAS_DEBIT_URL");
  },
  /** CaaS step 2: the code is checked and the money moves. */
  get caasVerify() {
    return optional("APPLINK_CAAS_VERIFY_URL");
  },
};

export type Endpoint = keyof typeof endpoints;

/** A development server whose codes come from our own mock (/api/dev/applink): nobody is texted or charged. Never true in production. */
export function otpIsMocked(): boolean {
  if (process.env.NODE_ENV !== "development" || !endpoints.otpRequest) return false;
  try {
    const u = new URL(endpoints.otpRequest);
    return ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname) && u.pathname.startsWith("/api/dev/applink/");
  } catch {
    return false;
  }
}

/** Password reset by SMS (D-021) needs its own switch: turning SMS on for offers must not turn it on. */
export const smsResetOn = () => Boolean(endpoints.smsSend) && process.env.BOIO_SMS_RESET?.trim() === "1";

export function requireEndpoint(name: Endpoint): string {
  const url = endpoints[name];
  if (!url) throw new Error(`[applink] ${name} is not configured. See .env.example.`);
  return url;
}

/** What the subscriber is agreeing to when they verify the OTP (shown before sending it). */
export function planDisclosure() {
  const amount = process.env.BOIO_SUB_CHARGE_BDT?.trim() || "0";
  const frequency = process.env.BOIO_SUB_FREQUENCY?.trim() || "monthly";
  return { amount, frequency, free: Number(amount) === 0 };
}

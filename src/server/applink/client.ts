import "server-only";
import { applinkCredentials, requireEndpoint } from "./config";
import { normalizeStatus } from "./status";

/**
 * Minimal Applink client (OTP, unregister, status lookup, SMS, CaaS).
 * Contract: dev.applink.com.bd docs / Applink-as-a-Skill `references/13-curl-reference.md`.
 * - Credentials travel in the JSON body; every value is a string.
 * - HTTP 200 is not success: decide from `statusCode`.
 */

const TIMEOUT_MS = 15_000;

export type ApplinkResponse = {
  statusCode: string;
  statusDetail: string;
  [k: string]: unknown;
};

export class ApplinkError extends Error {
  constructor(
    public code: string,
    public detail: string,
    public kind: "client" | "configuration" | "transient" | "unknown"
  ) {
    super(`Applink ${code}: ${detail}`);
  }
}

const kinds: Record<string, ApplinkError["kind"]> = {
  E1312: "client",
  E1850: "client",
  E1851: "client",
  E1855: "client",
  E1856: "client",
  E1301: "configuration",
  E1303: "configuration",
  E1309: "configuration",
  E1313: "configuration",
  E1326: "client",
  E1337: "unknown",
  E1601: "transient",
  E1602: "transient",
  E1603: "transient",
};

async function post(url: string, body: Record<string, string | string[]>): Promise<ApplinkResponse> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json;charset=utf-8" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    throw new ApplinkError("NETWORK", "Applink did not respond", "transient");
  }
  let json: Partial<ApplinkResponse>;
  try {
    json = await res.json();
  } catch {
    throw new ApplinkError(`HTTP${res.status}`, "Unreadable response", "transient");
  }
  return {
    ...json,
    statusCode: String(json.statusCode ?? ""),
    statusDetail: String(json.statusDetail ?? ""),
  };
}

function expect(res: ApplinkResponse, ok: string) {
  if (res.statusCode !== ok) {
    throw new ApplinkError(res.statusCode || "UNKNOWN", res.statusDetail, kinds[res.statusCode] ?? "unknown");
  }
}

/** One SMS to one subscriber. S1000 = accepted by Applink, not delivered. */
export async function sendSms(subscriberId: string, message: string) {
  const res = await post(requireEndpoint("smsSend"), {
    version: "1.0",
    ...applinkCredentials(),
    message,
    destinationAddresses: [subscriberId],
  });
  expect(res, "S1000");
  // A send can be accepted overall and still fail for the recipient.
  const each = Array.isArray(res.destinationResponses) ? res.destinationResponses : [];
  for (const d of each) expect({ statusCode: String(d?.statusCode ?? ""), statusDetail: String(d?.statusDetail ?? "") }, "S1000");
}

/** Applink's own record of one subscriber's status. Read-only: charges nothing. */
export async function lookupStatus(subscriberId: string) {
  const res = await post(requireEndpoint("chargingInfo"), { ...applinkCredentials(), subscriberIds: [subscriberId] });
  expect(res, "S1000");
  // Documented as destinationResponses; the live API answers subscriberInfo (seen 2026-11-30).
  const list = [res.subscriberInfo, res.destinationResponses].find(Array.isArray) as Record<string, unknown>[] | undefined;
  const mine = list?.find((x) => x?.subscriberId === subscriberId);
  if (!mine) throw new ApplinkError("NO_SUBSCRIBER", "Subscriber missing from response", "unknown");
  expect({ statusCode: String(mine.statusCode ?? ""), statusDetail: String(mine.statusDetail ?? "") }, "S1000");
  const status = normalizeStatus(String(mine.subscriptionStatus ?? ""));
  if (!status) throw new ApplinkError("NO_STATUS", "Missing subscriptionStatus", "unknown");
  return status;
}

/** `tel:8801XXXXXXXXX` — the form the OTP endpoints publish. */
export const toTel = (msisdn880: string) => `tel:${msisdn880}`;

export async function requestOtp(subscriberId: string) {
  const res = await post(requireEndpoint("otpRequest"), {
    ...applinkCredentials(),
    subscriberId,
  });
  expect(res, "S1000");
  const referenceNo = String(res.referenceNo ?? "");
  if (!referenceNo) throw new ApplinkError("NO_REF", "Missing referenceNo", "unknown");
  return { referenceNo };
}

export async function verifyOtp(referenceNo: string, otp: string) {
  const res = await post(requireEndpoint("otpVerify"), {
    ...applinkCredentials(),
    referenceNo,
    otp,
  });
  expect(res, "S1000");
  return {
    subscriberId: String(res.subscriberId ?? ""),
    subscriptionStatus: normalizeStatus(String(res.subscriptionStatus ?? "INITIAL")),
  };
}

/**
 * Opt the subscriber out. Returns the resulting state: S1000 only means "processed",
 * so the caller must check for UNREGISTERED. `subscriberId` is sent exactly as stored.
 */
export async function unregister(subscriberId: string) {
  const res = await post(requireEndpoint("subscriptionSend"), {
    ...applinkCredentials(),
    subscriberId,
    action: "0",
  });
  expect(res, "S1000");
  return normalizeStatus(String(res.subscriptionStatus ?? ""));
}

/**
 * CaaS step 1. P1003 means the code is on its way and nothing is charged. The caller persisted
 * externalTrxId before calling and never calls this twice for one charge (a retry is a new charge).
 * Amount and currency come from the server, never from the request.
 */
export async function caasDebit(subscriberId: string, externalTrxId: string, amountBdt: number) {
  const res = await post(requireEndpoint("caasDebit"), {
    ...applinkCredentials(),
    externalTrxId,
    amount: amountBdt.toFixed(2),
    paymentInstrumentName: "Mobile Account",
    subscriberId,
    Currency: "BDT",
  });
  expect(res, "P1003");
  const requestCorrelator = String(res.requestCorrelator ?? "");
  if (!requestCorrelator) throw new ApplinkError("NO_REF", "Missing requestCorrelator", "unknown");
  if (res.externalTrxId !== undefined && String(res.externalTrxId) !== externalTrxId) {
    throw new ApplinkError("TRX_MISMATCH", "externalTrxId echo differs", "unknown");
  }
  return { requestCorrelator, internalTrxId: String(res.internalTrxId ?? "") };
}

/**
 * CaaS step 2: the money moves here, and the charging notification settles it. referenceNo is
 * step 1's requestCorrelator. The response is logged nowhere (it may echo the code).
 */
export async function caasVerify(referenceNo: string, otp: string, sourceAddress: string) {
  const res = await post(requireEndpoint("caasVerify"), { ...applinkCredentials(), referenceNo, otp, sourceAddress });
  expect(res, "S1000");
  return { internalTrxId: String(res.internalTrxId ?? "") };
}

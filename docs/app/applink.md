# Applink: codes, subscription, SMS and charging

For anybody who touches phone sign-up, membership, SMS or payment. What may be charged and when: [decisions](../decisions.md) M2 to M6. Code: `src/server/applink/`, `src/server/auth/otp-flow.ts`, `src/server/billing/`, `src/server/offers.ts`.

Applink works on the Banglalink network: numbers that start with 014 or 019. Credentials go in the JSON body, so **every call is made by the server**, from an address Applink has on its list.
**HTTP 200 is not success:** the result is `statusCode`. All values in a request are strings.

| | State |
|---|---|
| Codes and subscription | live |
| Cancelling | built; tried on a stub, not yet on the real service |
| Tips (CaaS), offers (SMS) | built, tried on the mock only |
| USSD | not available |

Each service has its own URL in the environment (`.env.example`). **Unset means that the feature is off.** Password reset by SMS also needs `BOIO_SMS_RESET=1`; keep it off while the receiver pays for an SMS. Check what the server really has set.

## Signing up

```
phone number → the charge, "cancel anytime", consent saved
  → POST /api/auth/otp/request → Applink /otp/request → referenceNo (stays on the server)
code → POST /api/auth/otp/verify → Applink /otp/verify → subscriber id and subscription status
  → account and our own session cookie → name and password
Coming back: phone number and password, no Applink call.
```

- Consent comes before the code, because confirming the code starts the subscription.
- The browser gets an opaque, http-only cookie, never `referenceNo`. Codes and `referenceNo` are never logged.
- 3 codes a number and 10 an IP in 15 minutes; 5 tries a code; a code lives 5 minutes, checked by us too.
- E1850: wrong code. E1851 and E1855: expired. E1603: busy. Setup errors are logged, and the reader sees a general message.

## Subscription

**Notices** arrive at `/api/applink/subscription/notify`, and always get `S1000`. Live ones carry no password, so **a notice is only a hint**: we ask `getSubscriberChargingInfo` now and 60 seconds later and store that answer. Duplicates and older events are ignored. When the subscriber id matches nobody, everybody still subscribed is checked, at most once a minute.
After a code is accepted the status is `INITIAL CHARGING PENDING` for about half a minute, then charged. Somebody who leaves and joins again is charged again.

**Cancelling:** Settings → `POST /api/subscription/cancel` → `/subscription/send` with `action: "0"`. It counts when Applink confirms it.

## Charging (CaaS)

Tips of ৳2, ৳5 or ৳10 on an author's page:
`/caas/direct/debit` (P1003: a code is sent, nothing is charged) → `/caas/otp/verify` (the money moves) → **the charging notice is the final result**, matched by our secret `externalTrxId`. Its route must be reachable before any charge.
Trying again is a new charge with a new id.

## SMS

Only offers, only to readers who asked for them, ৳2 each, paid by the reader.

- Off at first, and apart from signing up. The price stands before the yes; consent is saved with time and price.
- Readers cannot text us, so turning it off is in Settings.
- Send to a list of subscriber ids. **Never `tel:all`:** it reaches people who did not agree.
- One part only, 70 Bangla characters, so the price stays ৳2. Staff send from `/staff/offers`.
- Few readers may pay for an offer: ask Applink whether the publisher can pay.

Ideas, not decided: a reminder of an event, a new book by a followed author; each with its own yes.

## Addresses to give Applink

Set once in its portal; they change only with the domain.

| Service | Address |
|---|---|
| Subscription notice | `https://<site>/api/applink/subscription/notify` |
| Charging notice | `https://<site>/api/applink/caas/charging-notification` |
| SMS receive | `https://<site>/api/applink/sms/receive`: asked for by the portal, not built, unused |

## Local mock

`/api/dev/applink/…` answers for codes, subscription, SMS and charging, by the published contract. It works only with `APPLINK_DEV_MOCK=1`, never in production. The code is **123456**.
`npm run smoke` and `npm run smoke:tips` run the journeys against it.

**To use the real service:** set `APPLINK_APP_ID` and `APPLINK_PASSWORD`, point the URLs at `https://api.applink.com.bd/…`, `APPLINK_DEV_MOCK=0`, and run from a listed address. `BOIO_SUB_CHARGE_BDT` must say what is set at Applink.

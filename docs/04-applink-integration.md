# Applink Integration

Applink runs on the **Banglalink** network (numbers starting 014 / 019). Every call is server-side only, with credentials in the JSON body. HTTP 200 is not success: the outcome comes from `statusCode`.

## Approval status
| Step | Status |
|---|---|
| SP account created + approval email | ✅ Done |
| App created + approval email | ✅ Done |
| App approved / credentials received | ✅ Done (live calls working) |
| OTP built against local mock | ✅ 2026-11-26 |
| Server with fixed IP deployed (65.0.242.101, D-014) | ✅ 2026-11-27 |
| OTP tested on real Applink | ✅ 2026-11-29 |
| Subscription notification on real Applink | ✅ 2026-11-30 |
| SMS, CaaS | Receive URLs set 2026-11-30 · ⬜ code |
| ~~USSD~~ | Not available for now |

## API roles
See **D-004** in [decisions](01-decisions.md) (Option A recommended: free membership via OTP + Subscription, revenue via CaaS), with SMS and USSD as changed by **D-022**.

## OTP: implemented
```
[Phone] → consent sheet (number, charge, cancel anytime)
   → POST /api/auth/otp/request → Applink /otp/request → referenceNo (kept server-side)
[Code]  → POST /api/auth/otp/verify  → Applink /otp/verify → subscriberId + subscriptionStatus
   → user created, own session cookie → [Name + password] → Home
Returning users: phone + password (no Applink call).
```

| Safeguard | How |
|---|---|
| Consent before OTP | Sheet shows number + charge; recorded with timestamp |
| Banglalink-only input | 014 / 019 validated server-side |
| SMS-bombing protection | 3 requests / number / 15 min, 10 / IP / 15 min |
| Brute force | 5 verify attempts per code, then a new code is required |
| Expiry | 5 min, enforced locally too |
| Secrets | `referenceNo` never sent to the browser (opaque httpOnly flow cookie); OTP/referenceNo never logged; credentials env-only |
| Error mapping | E1850 wrong code · E1851/E1855 expired · E1603 busy · config errors logged, generic message shown |

Code: `src/server/applink/` (config + client), `src/server/auth/otp-flow.ts`, `src/app/api/auth/*`.

## Subscription notification: implemented
`POST /api/applink/subscription/notify` (portal URL: `https://65-0-242-101.sslip.io/api/applink/subscription/notify`).
If `applicationId` + `password` match (constant time; payload never logged), updates the user's `subscriptionStatus` (duplicates and older events ignored; events with no user yet are held), always answers `S1000`. Live notifications carry `applicationId` but no password, so they are only a hint: Boi-O asks `getSubscriberChargingInfo` (`APPLINK_CHARGING_INFO_URL`, read-only) now and 60 s later, and stores that answer. If the subscriber ID matches nobody, everyone still subscribed is checked (at most once a minute). Live timing 2026-11-30: status is `INITIAL CHARGING PENDING` for about 30 s after the OTP is accepted, then charged; Boi-O also checks 60 s after joining. Rejoining 22 minutes after a charge was charged ৳1 again. Code: `src/app/api/applink/subscription/notify/route.ts`.

## Unsubscribe: implemented
Settings → Membership → `POST /api/subscription/cancel` → Applink `/subscription/send` (`action: "0"`). Needs `APPLINK_SUBSCRIPTION_SEND_URL`. Tested on a local stub; not yet on real Applink. See D-020.

## Local mock
`/api/dev/applink/otp/{request,verify}` and `/subscription/send` follow the published contract (string-only values, credential check, E1850/E1851/E1855). Enabled only with `APPLINK_DEV_MOCK=1`, never in production. Test code: **123456**.

**Switch to real Applink:** set `APPLINK_APP_ID`, `APPLINK_PASSWORD`, point `APPLINK_OTP_*_URL` to `https://api.applink.com.bd/otp/...`, set `APPLINK_DEV_MOCK=0`, run from a whitelisted IP.

## Portal URLs
Base: `https://65-0-242-101.sslip.io`. One receive URL per API, set once; it changes only if the domain changes.

| API | Portal field | URL | Portal | Route |
|---|---|---|---|---|
| Subscription | Notification URL | `https://65-0-242-101.sslip.io/api/applink/subscription/notify` | Set | Live |
| SMS | MO / receive URL | `https://65-0-242-101.sslip.io/api/applink/sms/receive` | Set 2026-11-30 | Not built (404), unused: send only |
| SMS | Delivery report URL | blank | - | Not planned now |
| CaaS | Charging notification URL | `https://65-0-242-101.sslip.io/api/applink/caas/charging-notification` | Set 2026-11-30 | Not built (404) |
| ~~USSD~~ | ~~Receive URL~~ | ~~`https://65-0-242-101.sslip.io/api/applink/ussd/receive`~~ | Not available | - |

- **Before any CaaS charge:** the charging notification route must be live. It is the final result of a charge (`paidAmount`, `balanceDue`).
- The sending URL is separate, in our server env: `APPLINK_SMS_SEND_URL` = `https://api.applink.com.bd/sms/send`. **Keep it unset for now:** in today's code, setting it also turns on password reset by SMS, which anyone can request for someone else's number (D-021, D-022). Separate the two before offer SMS goes live.
- All sending needs `65.0.242.101` in allowed hosts.

## Use cases (none built)
### SMS: readers only receive, ৳2 per SMS, opt-in only (D-022)
| Use | Who gets it | Status |
|---|---|---|
| Promotional offers: book discounts, publisher and Boi Mela offers | Opted in to offers | Planned |
| Event reminder | Opted in for that event | Idea |
| New book by a followed author | Opted in for that author | Idea |

**Rules**
- Off by default. A separate opt-in from sign-up, showing **৳2 per SMS** before the reader agrees; consent saved with time and price.
- Opt-out any time in Settings. Readers can't text us, so the app must offer it.
- Send only to a list of opted-in `subscriberId`s. **Never `tel:all`**: it would reach readers who didn't agree.
- One part only, so the price stays ৳2: 160 characters in English, 70 in Bangla.
- **Required first, not built:** opt-in setting, saved consent, sending to a list.
- **Demand is unproven:** few readers may pay ৳2 for an ad. Ask Applink whether the publisher can pay instead.

**Dropped:** `LOG` / `STREAK` / `QUOTE` / `TRENDING` / `STOP` texts (readers can't text us), Daily Boi quote, streak nudges, marketplace alerts (use in-app). **Off:** password reset by SMS.

### ~~USSD~~: not available for now
No USSD service is available for our app, so nothing is planned on it. Kept only in case it opens:
- ~~Daily Boi Quiz: 3 questions, score and streak on screen (main idea)~~
- ~~Campus battle: quiz points count for your university~~
- ~~Reader's vote: book of the week~~
- ~~What should I read? mood, then one suggestion~~
- ~~Find a stall: Boi Mela only~~
- ~~Unsubscribe~~

### CaaS
Where to charge is still to be decided (Pro pass and author tips are the candidates, D-004).
Flow: `/caas/direct/debit` (P1003, OTP sent, nothing charged) → `/caas/otp/verify` (money moves) → charging notification (final result). Idempotent `externalTrxId`.

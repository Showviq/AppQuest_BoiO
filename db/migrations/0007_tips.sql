-- Author tips by mobile balance (D-013, D-036, D-042): Applink CaaS, a two-step OTP charge settled
-- by the charging notification. Amounts are fixed on the server (src/lib/limits.ts TIP_AMOUNTS_BDT).

CREATE SCHEMA IF NOT EXISTS billing;

CREATE TABLE billing.tip (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(), -- what the reader's browser sees
  user_id           uuid REFERENCES identity.app_user ON DELETE SET NULL, -- money records outlive accounts
  person_id         uuid NOT NULL,                              -- catalog.person: the author tipped
  amount            numeric(8, 2) NOT NULL CHECK (amount IN (2, 5, 10)),
  currency          text NOT NULL DEFAULT 'BDT' CHECK (currency = 'BDT'),
  -- Idempotency key sent to Applink, written before the first call and never re-rolled. Never
  -- leaves the server: an unverified charging notification can only match a tip by knowing it.
  external_trx_id   uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  request_correlator text,                                      -- Applink's referenceNo for /caas/otp/verify
  internal_trx_id   text,                                       -- for Applink support
  -- pending: row written, OTP generation not answered yet · otp_sent: P1003, waiting for the code
  -- verified: OTP accepted, waiting for the charging notification · charged / partial: settled
  -- failed / expired: nothing charged · unknown: no answer, settled by the notification or by hand
  state             text NOT NULL DEFAULT 'pending'
                    CHECK (state IN ('pending', 'otp_sent', 'verified', 'charged', 'partial', 'failed', 'expired', 'unknown')),
  status_code       text,                                       -- last Applink code seen
  otp_tries         int NOT NULL DEFAULT 0 CHECK (otp_tries >= 0),
  paid_amount       numeric(8, 2),
  balance_due       numeric(8, 2),
  shown             text NOT NULL,                              -- what the reader agreed to, as shown
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  settled_at        timestamptz
);
CREATE INDEX tip_user_recent ON billing.tip (user_id, created_at DESC);
CREATE INDEX tip_person_paid ON billing.tip (person_id) WHERE state IN ('charged', 'partial');
CREATE INDEX tip_open ON billing.tip (created_at) WHERE state IN ('pending', 'otp_sent', 'verified', 'unknown');

-- Every charging notification, kept even when it matches no tip. Fields as sent, money as text.
CREATE TABLE billing.charging_event (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  external_trx_id text NOT NULL,
  status_code     text NOT NULL,
  paid_amount     text,
  balance_due     text,
  total_amount    text,
  internal_trx_id text,
  provider_ts     text,
  matched         boolean NOT NULL,
  received_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (external_trx_id, status_code)                       -- a repeat notification counts once
);


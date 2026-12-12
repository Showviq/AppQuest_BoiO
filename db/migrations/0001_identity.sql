-- 0001 · identity: accounts, login, membership, consent, roles, provider events, short-lived state.
-- From db/schema/app-v0-draft.sql (D-024), chunk A of D-036. Forward-only: never edit after it is applied
-- anywhere; add a new numbered file instead.
--
-- Phone numbers are never stored. phone_hash = HMAC-SHA256(PHONE_HASH_KEY, sha256hex(8801XXXXXXXXX))
-- (src/server/store/phone.ts), so a leaked table can't be brute-forced without the server key.

CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE SCHEMA IF NOT EXISTS identity;

CREATE TABLE identity.app_user (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  handle         citext UNIQUE,                       -- /u/<handle>; NULL until chosen
  display_name   text CHECK (length(display_name) <= 60),
  bio            text CHECK (length(bio) <= 300),
  avatar_key     text,                                -- file or object-storage key, never a URL
  avatar_version int  NOT NULL DEFAULT 0,             -- cache-busting; bumped on each upload
  is_private     boolean NOT NULL DEFAULT false,      -- D-018: follows need approval
  show_activity  boolean NOT NULL DEFAULT true,       -- my logs appear in followers' Activity
  lang           text NOT NULL DEFAULT 'bn' CHECK (lang IN ('bn', 'en')),
  is_demo        boolean NOT NULL DEFAULT false,      -- seeded demo readers (D-036); never sign in
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  deleted_at     timestamptz,
  CONSTRAINT handle_format CHECK (handle ~ '^[a-z0-9_.]{3,30}$')
);
CREATE INDEX app_user_search ON identity.app_user
  USING gin ((coalesce(handle::text, '') || ' ' || coalesce(display_name, '')) gin_trgm_ops)
  WHERE deleted_at IS NULL;

-- Login. One phone per account.
CREATE TABLE identity.credential (
  user_id         uuid PRIMARY KEY REFERENCES identity.app_user ON DELETE CASCADE,
  phone_hash      text UNIQUE NOT NULL,
  phone_last3     text NOT NULL CHECK (phone_last3 ~ '^[0-9]{3}$'),
  password_hash   text,                               -- scrypt$salt$key; NULL until the profile step
  session_version int  NOT NULL DEFAULT 0,            -- bump = sign out every device
  updated_at      timestamptz NOT NULL DEFAULT now()
);

-- Carrier membership, provider-neutral: one row per provider account (D-020).
CREATE TABLE identity.membership (
  user_id        uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  provider       text NOT NULL CHECK (provider IN ('applink')),
  subscriber_ref text NOT NULL,                       -- opaque provider id, may be masked
  status         text NOT NULL,                       -- provider wording, e.g. REGISTERED
  status_at      timestamptz NOT NULL DEFAULT now(),
  status_source  text NOT NULL CHECK (status_source IN ('otp', 'notification', 'cancel', 'lookup', 'import')),
  PRIMARY KEY (user_id, provider),
  UNIQUE (provider, subscriber_ref)
);

-- Provider notifications, kept even before a user matches (D-020). Keys are hashed like phones.
CREATE TABLE identity.provider_event (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  provider       text NOT NULL,
  subscriber_key text NOT NULL,
  status         text NOT NULL,
  provider_ts    text NOT NULL,                       -- as sent; drops duplicates and out-of-order events
  received_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, subscriber_key, provider_ts, status)
);
CREATE INDEX provider_event_lookup ON identity.provider_event (provider, subscriber_key, received_at DESC);

-- Every opt-in and opt-out, append-only (D-020, D-022).
CREATE TABLE identity.consent (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id      uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  kind         text NOT NULL CHECK (kind IN ('membership', 'offer_sms', 'terms', 'privacy')),
  granted      boolean NOT NULL,
  channel      text NOT NULL CHECK (channel IN ('web', 'sms')),
  amount       text,                                  -- price shown at the time
  frequency    text,
  text_version text,
  at           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX consent_user ON identity.consent (user_id, kind, at DESC);

-- Staff and partner roles.
CREATE TABLE identity.user_role (
  user_id    uuid NOT NULL REFERENCES identity.app_user ON DELETE CASCADE,
  role       text NOT NULL CHECK (role IN ('admin', 'librarian', 'moderator', 'author', 'publisher')),
  scope_id   uuid,                                    -- author/publisher: catalog person/publisher id
  granted_by uuid REFERENCES identity.app_user ON DELETE SET NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE NULLS NOT DISTINCT (user_id, role, scope_id)
);

-- Short-lived security state: sign-up and reset flows, rate-limit counters. UNLOGGED: fast and
-- emptied after a crash, which is fine for this data. Keys never hold a phone number in clear.
CREATE UNLOGGED TABLE identity.ephemeral (
  key        text PRIMARY KEY,                        -- 'flow:<id>', 'rl:<hash>'
  value      jsonb NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX ephemeral_expiry ON identity.ephemeral (expires_at);

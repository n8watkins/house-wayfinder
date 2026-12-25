-- Accounts and sessions for Better Auth (lib/server/auth.ts): its own schema.
CREATE TABLE "user" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "email" TEXT NOT NULL UNIQUE, "emailVerified" INTEGER NOT NULL, "image" TEXT, "createdAt" DATE NOT NULL, "updatedAt" DATE NOT NULL);
CREATE TABLE "session" ("id" TEXT NOT NULL PRIMARY KEY, "expiresAt" DATE NOT NULL, "token" TEXT NOT NULL UNIQUE, "createdAt" DATE NOT NULL, "updatedAt" DATE NOT NULL, "ipAddress" TEXT, "userAgent" TEXT, "userId" TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE);
CREATE TABLE "account" ("id" TEXT NOT NULL PRIMARY KEY, "accountId" TEXT NOT NULL, "providerId" TEXT NOT NULL, "userId" TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE, "accessToken" TEXT, "refreshToken" TEXT, "idToken" TEXT, "accessTokenExpiresAt" DATE, "refreshTokenExpiresAt" DATE, "scope" TEXT, "password" TEXT, "createdAt" DATE NOT NULL, "updatedAt" DATE NOT NULL);
CREATE TABLE "verification" ("id" TEXT NOT NULL PRIMARY KEY, "identifier" TEXT NOT NULL, "value" TEXT NOT NULL, "expiresAt" DATE NOT NULL, "createdAt" DATE NOT NULL, "updatedAt" DATE NOT NULL);
CREATE INDEX "session_userId_idx" ON "session" ("userId");
CREATE INDEX "account_userId_idx" ON "account" ("userId");
CREATE INDEX "verification_identifier_idx" ON "verification" ("identifier");

-- How many sign-in codes went to an address or a network lately. Keys are
-- keyed hashes, never the address or the IP itself (lib/server/sign-in.ts).
CREATE TABLE sign_in_counters (
  key TEXT NOT NULL PRIMARY KEY,
  count INTEGER NOT NULL,
  resets_at INTEGER NOT NULL
);

-- Local and test runs only (EMAIL_TRANSPORT=outbox): the codes that would have
-- been emailed. A production Worker refuses to write here.
CREATE TABLE test_outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL,
  code TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- A home and its map. There is no street address, and there are no columns for
-- codes, on purpose: anyone with a share link can read what is here.
CREATE TABLE properties (
  id TEXT NOT NULL PRIMARY KEY,
  manager_id TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  name TEXT NOT NULL,
  contact_name TEXT NOT NULL DEFAULT '',
  contact_phone TEXT NOT NULL DEFAULT '',
  -- Every route starts at the front door: one photo and one line, kept once.
  front_text TEXT NOT NULL DEFAULT '',
  front_photo_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX properties_manager ON properties (manager_id, created_at);

-- Everything below is keyed by (property_id, id), so one property's rows can
-- never collide with or be reached through another's.
--
-- Photo ids are made in the browser, and a place may name a photo that is still
-- uploading. An id is only ever looked up among its own property's photos, so
-- one that isn't there (yet, or because it belongs to someone else) shows as no
-- photo at all.

-- The pictures are in R2 at p/<property>/<photo>/<small|full>.jpg. A row exists
-- only once both sizes are stored.
CREATE TABLE photos (
  property_id TEXT NOT NULL REFERENCES properties (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  -- When the camera took it, and when it was chosen: only used to list photos in
  -- walking order.
  taken_at INTEGER,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (property_id, id)
);

CREATE TABLE floors (
  property_id TEXT NOT NULL REFERENCES properties (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  photo_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (property_id, id)
);

-- Somewhere a person may need to find: a shutoff, a panel, a keypad.
CREATE TABLE places (
  property_id TEXT NOT NULL REFERENCES properties (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('water', 'gas', 'electrical', 'hvac', 'alarm', 'other')),
  label TEXT NOT NULL,
  -- "This home has no gas": different from "nobody mapped it yet".
  absent INTEGER NOT NULL DEFAULT 0 CHECK (absent = 0 OR (absent = 1 AND kind = 'gas')),
  where_text TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  -- The way from the front door: [{"text","photoId","mark":{"x","y"}}], in
  -- order. The last step is the place itself. Kept in the row so that saving a
  -- place is one write that either happens or doesn't.
  steps TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(steps)),
  -- The pin on a floor plan, as fractions of the image.
  floor_id TEXT,
  x REAL CHECK (x BETWEEN 0 AND 1),
  y REAL CHECK (y BETWEEN 0 AND 1),
  -- Goes up on every save, so two tabs can't silently overwrite each other.
  rev INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (property_id, id),
  CHECK ((floor_id IS NULL) = (x IS NULL) AND (x IS NULL) = (y IS NULL))
);

-- Share links. Only a hash of the link's token is stored, so a leaked copy of
-- this table opens nothing (lib/security/token.ts).
CREATE TABLE links (
  id TEXT NOT NULL PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES properties (id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL DEFAULT '',
  include_alarm INTEGER NOT NULL DEFAULT 0 CHECK (include_alarm IN (0, 1)),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER,
  -- Set when someone touches the open page, not when a message app previews it.
  last_opened_at INTEGER
);
CREATE INDEX links_property ON links (property_id, created_at);

CREATE TABLE IF NOT EXISTS alerts (
 uid TEXT PRIMARY KEY,
 profile TEXT NOT NULL,
 next_at INTEGER NOT NULL,
 revision TEXT NOT NULL,
 latest TEXT,
 previous TEXT,
 error TEXT
);
CREATE INDEX IF NOT EXISTS alerts_due ON alerts(next_at);
CREATE TABLE IF NOT EXISTS feed_cache (
 id INTEGER PRIMARY KEY CHECK (id = 1),
 fetched INTEGER NOT NULL,
 payload TEXT NOT NULL
);

-- One shared daily request budget per explicitly authorized model owner.
CREATE TABLE IF NOT EXISTS model_quota (
 uid TEXT NOT NULL, day TEXT NOT NULL, count INTEGER NOT NULL,
 PRIMARY KEY(uid,day)
);

-- Owner-authorized read-only background tasks. A claim and a revision protect
-- against duplicate cron attempts, stale results and cancellation races.
CREATE TABLE IF NOT EXISTS automation_tasks (
  uid TEXT NOT NULL,
  id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('reminder', 'github-watch')),
  label TEXT NOT NULL,
  repo TEXT,
  interval_hours INTEGER,
  due_at INTEGER NOT NULL,
  next_at INTEGER NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('scheduled','paused','completed','cancelled')),
  revision TEXT NOT NULL,
  claim TEXT,
  lease_until INTEGER,
  last_attempt_at INTEGER,
  last_result TEXT,
  error TEXT,
  PRIMARY KEY (uid, id)
);
CREATE INDEX IF NOT EXISTS automation_due ON automation_tasks(uid,status,next_at,lease_until);

-- Optional paid OpenAI text estimates, no prompts, credentials or responses.
-- A reservation remains counted if usage is unavailable. UTC month reset.
CREATE TABLE IF NOT EXISTS openai_budget (
  uid TEXT NOT NULL, month TEXT NOT NULL,
  reported INTEGER NOT NULL, reserved INTEGER NOT NULL,
  input_tokens INTEGER NOT NULL, output_tokens INTEGER NOT NULL,
  requests INTEGER NOT NULL, settled INTEGER NOT NULL,
  PRIMARY KEY(uid,month)
);

-- Single-use model invitations. Expiry applies before redemption; grants
-- remain active until revoked. No plaintext invitation token is stored.
CREATE TABLE IF NOT EXISTS model_invites (
 id TEXT PRIMARY KEY,
 token_hash TEXT NOT NULL UNIQUE,
 label TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL,
 redeemed_uid TEXT,
 redeemed_at INTEGER,
 revoked_at INTEGER
);
CREATE INDEX IF NOT EXISTS model_invites_access ON model_invites(redeemed_uid,revoked_at);
CREATE INDEX IF NOT EXISTS model_quota_day ON model_quota(day);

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

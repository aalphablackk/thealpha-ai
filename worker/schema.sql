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

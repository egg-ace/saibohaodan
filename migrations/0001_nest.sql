CREATE TABLE user (
 id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, email TEXT NOT NULL UNIQUE,
 emailVerified INTEGER NOT NULL DEFAULT 0, image TEXT, createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL,
 admin INTEGER NOT NULL DEFAULT 0, disabled INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE session (
 id TEXT PRIMARY KEY, token TEXT NOT NULL UNIQUE, expiresAt INTEGER NOT NULL, createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL,
 ipAddress TEXT, userAgent TEXT, userId TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE
);
CREATE INDEX session_user ON session(userId);
CREATE TABLE account (
 id TEXT PRIMARY KEY, accountId TEXT NOT NULL, providerId TEXT NOT NULL, userId TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
 accessToken TEXT, refreshToken TEXT, idToken TEXT, accessTokenExpiresAt INTEGER, refreshTokenExpiresAt INTEGER,
 scope TEXT, password TEXT, createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL
);
CREATE INDEX account_user ON account(userId);
CREATE TABLE verification (id TEXT PRIMARY KEY, identifier TEXT NOT NULL, value TEXT NOT NULL, expiresAt INTEGER NOT NULL, createdAt INTEGER, updatedAt INTEGER);
CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, position INTEGER NOT NULL, hidden INTEGER NOT NULL);
INSERT INTO categories VALUES ('token','免费 Token',1,0),('desktop','免费云电脑',2,0),('vps','免费 VPS',3,0),('domain','免费域名',4,0),('github','GitHub',5,0);
CREATE TABLE eggs (
 id TEXT PRIMARY KEY, category TEXT NOT NULL REFERENCES categories(id), title TEXT NOT NULL, summary TEXT NOT NULL,
 url TEXT NOT NULL, article TEXT NOT NULL, image TEXT NOT NULL, details TEXT NOT NULL, tags TEXT NOT NULL, quota TEXT NOT NULL,
 requirements TEXT NOT NULL, card TEXT NOT NULL, region TEXT NOT NULL, expires TEXT NOT NULL, pinned INTEGER NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('draft','live','expired','hidden','deleted')), created INTEGER NOT NULL
);
CREATE INDEX eggs_category ON eggs(category);
CREATE TABLE lights (uid TEXT REFERENCES user(id), egg TEXT REFERENCES eggs(id), created INTEGER NOT NULL, PRIMARY KEY(uid,egg));
CREATE INDEX lights_egg ON lights(egg);
CREATE TABLE feedback (uid TEXT REFERENCES user(id), egg TEXT REFERENCES eggs(id), note TEXT, created INTEGER, done INTEGER DEFAULT 0, PRIMARY KEY(uid,egg));
CREATE TABLE settings (id INTEGER PRIMARY KEY, title TEXT, qr TEXT, notice TEXT, logo TEXT);
INSERT INTO settings VALUES(1,'赛博薅蛋的鸡窝','','','');
CREATE TABLE logs (uid TEXT, action TEXT, created INTEGER);
CREATE TABLE limits (key TEXT PRIMARY KEY, count INTEGER, until INTEGER);
CREATE INDEX limits_until ON limits(until);

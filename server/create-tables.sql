CREATE TABLE misses (day TEXT, text TEXT, language TEXT, mode TEXT, count INTEGER NOT NULL, PRIMARY KEY (day, text, language, mode)) WITHOUT ROWID;
CREATE TABLE budget (day TEXT PRIMARY KEY, used INTEGER NOT NULL) WITHOUT ROWID;

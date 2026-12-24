CREATE TABLE account (
    id INTEGER PRIMARY KEY,
    address TEXT NOT NULL UNIQUE
);

CREATE TABLE message (
    account_id INTEGER NOT NULL REFERENCES account(id) ON DELETE CASCADE,
    id TEXT NOT NULL,
    "from" TEXT,
    subject TEXT,
    snippet TEXT NOT NULL,
    date INTEGER NOT NULL,
    read INTEGER NOT NULL,
    -- these stay NULL until the full message is downloaded
    "to" TEXT,
    cc TEXT,
    body TEXT,
    PRIMARY KEY (account_id, id)
);
ALTER TABLE account ADD COLUMN marker TEXT;

CREATE TABLE pending_change (
    account_id INTEGER NOT NULL,
    message_id TEXT NOT NULL,
    read INTEGER,
    folder_id TEXT,
    PRIMARY KEY (account_id, message_id),
    FOREIGN KEY (account_id, message_id) REFERENCES message(account_id, id) ON DELETE CASCADE
) STRICT;

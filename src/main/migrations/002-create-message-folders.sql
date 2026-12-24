CREATE TABLE message_folder (
    account_id INTEGER NOT NULL,
    message_id TEXT NOT NULL,
    folder_id TEXT NOT NULL,
    PRIMARY KEY (account_id, message_id, folder_id),
    FOREIGN KEY (account_id, message_id) REFERENCES message(account_id, id) ON DELETE CASCADE
);

CREATE INDEX message_date ON message(account_id, date);
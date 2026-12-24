import { Context, Effect, Layer, Schema } from 'effect';
import type { SimpleError } from '../../common/errors.ts';
import { DatabaseService, sql } from '../database-service.ts';
import { type Change, type Message, Summary } from './providers/index.ts';

export class MessageRepository extends Context.Service<MessageRepository, {
    readonly get: (address: string, id: string) => Effect.Effect<Message | undefined, SimpleError | Schema.SchemaError>;
    readonly list: (address: string, folder: string, limit: number) => Effect.Effect<readonly Summary[], SimpleError | Schema.SchemaError>;
    readonly getOldestDate: (address: string, folder: string) => Effect.Effect<Date | undefined, SimpleError | Schema.SchemaError>;
    readonly getSavedIds: (address: string, ids: readonly string[], folder?: string) => Effect.Effect<readonly string[], SimpleError | Schema.SchemaError>;
    readonly addToFolder: (address: string, folder: string, ids: readonly string[]) => Effect.Effect<void, SimpleError>;
    readonly removeOthersFromFolder: (address: string, folder: string, ids: readonly string[], onlyNewer: boolean) => Effect.Effect<void, SimpleError>;
    readonly getMarker: (address: string) => Effect.Effect<string | undefined, SimpleError | Schema.SchemaError>;
    readonly setMarker: (address: string, marker: string) => Effect.Effect<void, SimpleError>;
    readonly applyChange: (address: string, folder: string, change: Change) => Effect.Effect<void, SimpleError>;
    readonly addPendingChange: (address: string, change: PendingChange) => Effect.Effect<void, SimpleError>;
    readonly getPendingChanges: (address: string) => Effect.Effect<readonly PendingChange[], SimpleError | Schema.SchemaError>;
    readonly removePendingChange: (address: string, change: PendingChange) => Effect.Effect<void, SimpleError>;
    readonly save: (address: string, messages: readonly (Summary | Message)[]) => Effect.Effect<void, SimpleError | Schema.SchemaError>;
}>()('hush/MessageRepository') {

    static readonly layer = Layer.effect(MessageRepository, Effect.gen(function* () {
        const { query } = yield* DatabaseService;

        return {

            get: (address, id) => Effect.map(
                query(
                    sql`
                    SELECT message.*, coalesce(pending_change.read, message.read) AS read
                    FROM message
                    JOIN account ON account.id = message.account_id
                    LEFT JOIN pending_change ON pending_change.account_id = message.account_id AND pending_change.message_id = message.id
                    WHERE account.address = :address AND message.id = :id AND message.body IS NOT NULL
                    `,
                    { address, id },
                    MessageRow
                ),
                ([message]) => message
            ),

            list: (address, folder, limit) => query(
                sql`
                SELECT message.id, message."from", message.subject, message.snippet, message.date, coalesce(pending_change.read, message.read) AS read
                FROM message
                JOIN account ON account.id = message.account_id
                LEFT JOIN message_folder ON message_folder.account_id = message.account_id AND message_folder.message_id = message.id AND message_folder.folder_id = :folder
                LEFT JOIN pending_change ON pending_change.account_id = message.account_id AND pending_change.message_id = message.id
                WHERE account.address = :address AND coalesce(pending_change.folder_id, message_folder.folder_id) = :folder
                ORDER BY message.date DESC, message.id DESC
                LIMIT :limit
                `,
                { address, folder, limit },
                SummaryRow
            ),

            getOldestDate: (address, folder) => Effect.map(
                query(
                    sql`
                    SELECT message.date
                    FROM message
                    JOIN account ON account.id = message.account_id
                    JOIN message_folder ON message_folder.account_id = message.account_id AND message_folder.message_id = message.id
                    WHERE account.address = :address AND message_folder.folder_id = :folder
                    ORDER BY message.date
                    LIMIT 1
                    `,
                    { address, folder },
                    Schema.Struct({ date: summaryFields.date })
                ),
                ([oldest]) => oldest?.date
            ),

            getSavedIds: (address, ids, folder) => Effect.map(
                query(
                    sql`
                    SELECT message.id
                    FROM message
                    JOIN account ON account.id = message.account_id
                    WHERE account.address = :address
                        AND message.id IN (SELECT value FROM json_each(:ids))
                        AND (:folder IS NULL OR EXISTS (
                            SELECT 1
                            FROM message_folder
                            WHERE account_id = message.account_id AND message_id = message.id AND folder_id = :folder
                        ))
                    `,
                    { address, ids: JSON.stringify(ids), folder },
                    Schema.Struct({ id: Schema.String })
                ),
                rows => rows.map(({ id }) => id)
            ),

            addToFolder: (address, folder, ids) => query(
                sql`
                INSERT INTO message_folder (account_id, message_id, folder_id)
                SELECT message.account_id, message.id, :folder
                FROM message
                JOIN account ON account.id = message.account_id
                WHERE account.address = :address AND message.id IN (SELECT value FROM json_each(:ids))
                ON CONFLICT DO NOTHING
                `,
                { address, folder, ids: JSON.stringify(ids) }
            ),

            removeOthersFromFolder: (address, folder, ids, onlyNewer) => query(
                sql`
                DELETE FROM message_folder
                WHERE folder_id = :folder
                    AND account_id = (SELECT id FROM account WHERE address = :address)
                    AND message_id NOT IN (SELECT value FROM json_each(:ids))
                    AND (:onlyNewer = 0 OR message_id IN (
                        SELECT id
                        FROM message
                        WHERE account_id = message_folder.account_id AND date > (
                            SELECT min(date)
                            FROM message
                            WHERE account_id = message_folder.account_id AND id IN (SELECT value FROM json_each(:ids))
                        )
                    ))
                `,
                { address, folder, ids: JSON.stringify(ids), onlyNewer: Number(onlyNewer) }
            ),

            getMarker: address => Effect.map(
                query(
                    sql`
                    SELECT marker
                    FROM account
                    WHERE address = :address
                    `,
                    { address },
                    Schema.Struct({ marker: Schema.optional(Schema.String) })
                ),
                ([account]) => account?.marker
            ),

            setMarker: (address, marker) => query(
                sql`
                UPDATE account
                SET marker = :marker
                WHERE address = :address
                `,
                { address, marker }
            ),

            applyChange: Effect.fn(function* (address: string, folder: string, { id, deleted, read, folders }: Change) {
                if (deleted) return yield* query(
                    sql`
                    DELETE FROM message
                    WHERE id = :id AND account_id = (SELECT id FROM account WHERE address = :address)
                    `,
                    { address, id }
                );

                if (read !== undefined) yield* query(
                    sql`
                    UPDATE message
                    SET read = :read
                    WHERE id = :id AND account_id = (SELECT id FROM account WHERE address = :address)
                    `,
                    { address, id, read: Number(read) }
                );

                if (folders[folder] === false) yield* query(
                    sql`
                    DELETE FROM message_folder
                    WHERE message_id = :id AND folder_id = :folder AND account_id = (SELECT id FROM account WHERE address = :address)
                    `,
                    { address, id, folder }
                );

                if (folders[folder]) yield* query(
                    sql`
                    INSERT INTO message_folder (account_id, message_id, folder_id)
                    SELECT message.account_id, message.id, :folder
                    FROM message
                    JOIN account ON account.id = message.account_id
                    WHERE account.address = :address AND message.id = :id AND message.date >= (
                        SELECT coalesce(min(listed.date), 0)
                        FROM message AS listed
                        JOIN message_folder ON message_folder.account_id = listed.account_id AND message_folder.message_id = listed.id
                        WHERE listed.account_id = account.id AND message_folder.folder_id = :folder
                    )
                    ON CONFLICT DO NOTHING
                    `,
                    { address, id, folder }
                );
            }),

            addPendingChange: (address, { id, read, folder }) => query(
                sql`
                INSERT INTO pending_change (account_id, message_id, read, folder_id)
                SELECT message.account_id, message.id, :read, :folder
                FROM message
                JOIN account ON account.id = message.account_id
                WHERE account.address = :address AND message.id = :id
                ON CONFLICT DO UPDATE SET
                    read = coalesce(excluded.read, read),
                    folder_id = coalesce(excluded.folder_id, folder_id)
                `,
                { address, id, read: read === undefined ? undefined : Number(read), folder }
            ),

            getPendingChanges: address => query(
                sql`
                SELECT pending_change.message_id AS id, pending_change.read, pending_change.folder_id AS folder
                FROM pending_change
                JOIN account ON account.id = pending_change.account_id
                WHERE account.address = :address
                `,
                { address },
                PendingChangeRow
            ),

            removePendingChange: (address, { id, read, folder }) => query(
                sql`
                DELETE FROM pending_change
                WHERE message_id = :id
                    AND account_id = (SELECT id FROM account WHERE address = :address)
                    AND read IS :read
                    AND folder_id IS :folder
                `,
                { address, id, read: read === undefined ? undefined : Number(read), folder }
            ),

            save: Effect.fn(function* (address: string, messages: readonly (Summary | Message)[]) {

                yield* query(
                    sql`
                    INSERT INTO account (address)
                    VALUES (:address)
                    ON CONFLICT DO NOTHING
                    `,
                    { address }
                );

                for (const message of messages) {
                    const row = yield* Schema.encodeEffect(SummaryOrMessageRow)(message);
                    yield* query(
                        sql`
                        INSERT INTO message (account_id, id, "from", subject, snippet, date, read, "to", cc, body)
                        SELECT id, :id, :from, :subject, :snippet, :date, :read, :to, :cc, :body
                        FROM account
                        WHERE address = :address
                        ON CONFLICT DO UPDATE SET
                            read = excluded.read,
                            "to" = coalesce(excluded."to", "to"),
                            cc = coalesce(excluded.cc, cc),
                            body = coalesce(excluded.body, body)
                        `,
                        {
                            ...row,
                            from: row.from,
                            subject: row.subject,
                            to: row.to,
                            cc: row.cc,
                            body: row.body,
                            address
                        }
                    );
                }
            }),

        } satisfies typeof MessageRepository.Service;
    }));
}

const summaryFields = { ...Summary.fields, date: Schema.DateFromMillis, read: Schema.BooleanFromBit };
const Addresses = Schema.fromJsonString(Schema.Array(Schema.String));

const PendingChangeRow = Schema.Struct({
    id: Schema.String,
    read: Schema.optional(Schema.BooleanFromBit),
    folder: Schema.optional(Schema.String)
});
export type PendingChange = typeof PendingChangeRow.Type;

const SummaryRow = Schema.Struct(summaryFields);
const MessageRow = Schema.Struct({ ...summaryFields, to: Addresses, cc: Addresses, body: Schema.String });
const SummaryOrMessageRow = Schema.Struct({
    ...summaryFields,
    to: Schema.optional(Addresses),
    cc: Schema.optional(Addresses),
    body: Schema.optional(Schema.String)
});
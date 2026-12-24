import { randomBytes } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3-multiple-ciphers';
import { Context, Effect, Layer, Schema } from 'effect';
import { app, safeStorage } from 'electron';
import { SimpleError } from '../common/errors.ts';

export class DatabaseService extends Context.Service<DatabaseService, {
    readonly query: {
        (sql: string, params?: QueryParameters): Effect.Effect<void, SimpleError>;
        <A>(sql: string, params: QueryParameters, rowSchema: Schema.Codec<A, any>): Effect.Effect<readonly A[], SimpleError | Schema.SchemaError>;
    };
}>()('hush/DatabaseService') {

    static readonly layer = Layer.effect(DatabaseService, Effect.gen(function* () {
        const db = yield* openOrReset;

        yield* Effect.try({
            try: () => migrate(db),
            catch: error => new SimpleError({ message: `failed to migrate ${databaseFile}: ${error}` })
        });

        return {
            query: (
                sql: string,
                parameters: QueryParameters = {},
                rowSchema?: Schema.Codec<any, any>
            ) => Effect.try({
                try: () => {
                    const statement = db.prepare(sql);

                    const values = Object.fromEntries(Object.entries(parameters).map(([name, value]) => [name, value ?? null]));
                    if (rowSchema)
                        return statement
                            .all(values)
                            .map(row => Object.fromEntries(Object.entries(row as object).filter(([, value]) => value !== null)));

                    statement.run(values);
                },
                catch: error => new SimpleError({ message: `database query failed: ${error}` }),
            }).pipe(Effect.flatMap(rows => rowSchema
                ? Schema.decodeUnknownEffect(Schema.Array(rowSchema))(rows)
                : Effect.void
            ))
        } as typeof DatabaseService.Service;
    }));
}

type QueryParameters = Readonly<Record<string, string | number | null | undefined>>;

export const sql = ([text]: TemplateStringsArray) => text;

const databaseFile = join(app.getPath('userData'), 'hush.db');
const keyFile = join(app.getPath('userData'), 'hush.key');
const migrationsFolder = join(import.meta.dirname, 'migrations');

const openOrReset = Effect.gen(function* () {
    yield* Effect.tryPromise(() => app.whenReady());
    if (existsSync(keyFile)) {
        const key = yield* Effect.tryPromise(() => safeStorage.decryptStringAsync(readFileSync(keyFile))).pipe(
            Effect.map(({ result }) => result),
            Effect.orElseSucceed(() => undefined)
        );
        const db = key && (yield* Effect.try({ try: () => open(key), catch: error => error as Error & { code?: string } }).pipe(
            Effect.catchIf(({ code }) => /^SQLITE_(NOTADB|CORRUPT)/.test(code ?? ''), () => Effect.succeed(undefined))
        ));
        if (db) return db;
        yield* Effect.logWarning(`${databaseFile} can't be read, starting with an empty one`);
    }

    return yield* Effect.tryPromise(async () => {
        for (const suffix of ['', '-wal', '-shm']) rmSync(databaseFile + suffix, { force: true });
        const key = randomBytes(32).toString('hex');
        writeFileSync(keyFile, await safeStorage.encryptStringAsync(key));
        return open(key);
    });
}).pipe(Effect.mapError(error => new SimpleError({ message: `failed to open ${databaseFile}: ${error.cause ?? error}` })));

function open(key: string) {
    const db = new Database(databaseFile);
    try {
        db.pragma(`cipher = 'sqlcipher'`);
        db.pragma(`key = "x'${key}'"`);
        db.pragma('journal_mode = WAL');
        db.pragma('synchronous = NORMAL');
        db.pragma('foreign_keys = ON');
        return db;
    } catch (error) {
        db.close();
        throw error;
    }
}

function migrate(db: Database.Database) {
    const files = readdirSync(migrationsFolder).sort();
    const done = db.pragma('user_version', { simple: true }) as number;
    for (const [index, file] of files.entries())
        if (index >= done) db.transaction(() => {
            db.exec(readFileSync(join(migrationsFolder, file), 'utf8'));
            db.pragma(`user_version = ${index + 1}`);
        })();
}
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Effect, Layer, Schema } from 'effect';
import { app, safeStorage } from 'electron';
import { Account } from '../shared/contract.ts';
import { GenericError, SignInRequiredError } from '../shared/errors.ts';
import { AccountService } from './account-service.ts';

const file = join(app.getPath('userData'), 'accounts.json');
const Saved = Schema.fromJsonString(Schema.Array(Schema.Struct({ ...Account.fields, refreshToken: Schema.String })));

const load = Effect.try({
    try: () => existsSync(file) ? Schema.decodeUnknownSync(Saved)(readFileSync(file, 'utf8')) : [],
    catch: () => new GenericError({ message: `can't read ${file}` })
});

export const accountsFile = Layer.succeed(AccountService, {
    all: Effect.map(load, saved => saved.map(({ address, provider }) => ({ address, provider }))),

    refreshToken: address => Effect.flatMap(load, saved => Effect.tryPromise({
        try: async () => (await safeStorage.decryptStringAsync(Buffer.from(saved.find(account => account.address === address)!.refreshToken, 'base64'))).result,
        catch: () => new SignInRequiredError({ message: "the saved sign-in can't be read" })
    })),

    save: (account, refreshToken) => Effect.gen(function* () {
        const encrypted = yield* Effect.tryPromise(() => safeStorage.encryptStringAsync(refreshToken));
        const others = (yield* load).filter(({ address }) => address !== account.address);
        yield* Effect.try(() => writeFileSync(file, JSON.stringify([...others, { ...account, refreshToken: encrypted.toString('base64') }])));
    }).pipe(Effect.catchTag('UnknownError', () => Effect.fail(new GenericError({ message: "the sign-in can't be saved" }))))
});

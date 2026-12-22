import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Context, Effect, Layer, Schema } from 'effect';
import { SimpleError, type MainError, SignInRequiredError } from '../common/errors.ts';
import { MailboxProviderId } from './mail/mailbox-provider.ts';

export class AccountService extends Context.Service<AccountService, {
    readonly getAll: Effect.Effect<readonly Account[], MainError>;
    readonly getRefreshToken: (address: string) => Effect.Effect<string, MainError>;
    readonly save: (account: Account, refreshToken: string) => Effect.Effect<void, MainError>;
}>()('hush/AccountService') {

    static readonly layer = Layer.effect(AccountService, Effect.gen(function* () {
        const { app, safeStorage } = yield* Effect.promise(() => import('electron'));
        const accountsFile = join(app.getPath('userData'), 'accounts.json');

        const load = Effect.try({
            try: () => existsSync(accountsFile)
                ? Schema.decodeUnknownSync(Schema.fromJsonString(SavedAccounts))(readFileSync(accountsFile, 'utf8'))
                : []
            ,
            catch: () => new SimpleError({ message: `failed to read ${accountsFile}` })
        });

        return {
            getAll: Effect.map(load, accounts => accounts.map(({ address, provider }) => ({ address, provider }))),

            getRefreshToken: address => Effect.flatMap(load, accounts => Effect.tryPromise({
                try: async () => 
                    (await safeStorage.decryptStringAsync(Buffer.from(
                        accounts.find(account => account.address === address)!.refreshToken,
                        'base64'
                    ))).result,
                catch: () => new SignInRequiredError({ message: `failed to read refresh token for account ${address}` })
            })),

            save: (account, refreshToken) => Effect.gen(function* () {
                const encryptedRefreshToken = yield* Effect.tryPromise(() => safeStorage.encryptStringAsync(refreshToken));
                const otherAccounts = (yield* load).filter(({ address }) => address !== account.address);
                yield* Effect.try(() => 
                    writeFileSync(
                        accountsFile,
                        JSON.stringify([
                            ...otherAccounts,
                            {
                                ...account,
                                refreshToken: encryptedRefreshToken.toString('base64'),
                            },
                        ])
                    )
                );
            }).pipe(Effect.catchTag('UnknownError', () => Effect.fail(new SimpleError({ message: `failed to save refresh token for account ${account.address}` }))))
        } satisfies typeof AccountService.Service;
    }));
}

export const Account = Schema.Struct({
    address: Schema.String,
    provider: MailboxProviderId
});
export type Account = typeof Account.Type;

const SavedAccount = Schema.Struct({
    ...Account.fields,
    refreshToken: Schema.String
});

const SavedAccounts = Schema.Array(SavedAccount);
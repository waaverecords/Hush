import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cache, Context, Effect, Exit, Layer, Schema } from 'effect';
import { HttpClient } from 'effect/http';
import { SimpleError, type MainError, SignInRequiredError } from '../../common/errors.ts';
import { getProvider, MailboxProviderId } from './providers/index.ts';
import { authorize, sendTokenRequest } from './oauth.ts';

export class AccountService extends Context.Service<AccountService, {
    readonly getAll: Effect.Effect<readonly Account[], MainError>;
    readonly signIn: (provider: MailboxProviderId, address?: string) => Effect.Effect<Account, MainError>;
    readonly getAccessToken: (address: string) => Effect.Effect<string, MainError>;
}>()('hush/AccountService') {

    static readonly layer = Layer.effect(AccountService, Effect.gen(function* () {
        const { app, safeStorage } = yield* Effect.promise(() => import('electron'));
        const http = yield* HttpClient.HttpClient;
        const accountsFile = join(app.getPath('userData'), 'accounts.json');

        const load = Effect.try({
            try: () => existsSync(accountsFile)
                ? Schema.decodeUnknownSync(Schema.fromJsonString(SavedAccounts))(readFileSync(accountsFile, 'utf8'))
                : []
            ,
            catch: () => new SimpleError({ message: `failed to read ${accountsFile}` })
        });

        const save = (account: Account, refreshToken: string) => Effect.gen(function* () {
            const encryptedRefreshToken = yield* Effect.tryPromise(() => safeStorage.encryptStringAsync(refreshToken));
            const accountToSave = { ...account, refreshToken: encryptedRefreshToken.toString('base64') };
            const accounts = yield* load;
            const isSaved = accounts.some(({ address }) => address === account.address);
            yield* Effect.try(() =>
                writeFileSync(
                    accountsFile,
                    JSON.stringify(
                        isSaved
                        ? accounts.map(saved => saved.address === account.address ? accountToSave : saved)
                        : [...accounts, accountToSave]
                    )
                )
            );
        }).pipe(Effect.catchTag('UnknownError', () => Effect.fail(new SimpleError({ message: `failed to save refresh token for account ${account.address}` }))));

        const cache = yield* Cache.makeWith(
            Effect.fn(function* (address: string) {
                const saved = (yield* load).find(account => account.address === address);
                if (!saved) return yield* new SignInRequiredError({ message: `failed to find account for address ${address}` });

                const refreshToken = yield* Effect.tryPromise({
                    try: async () => (await safeStorage.decryptStringAsync(Buffer.from(saved.refreshToken, 'base64'))).result,
                    catch: () => new SignInRequiredError({ message: `failed to read refresh token for account ${address}` })
                });
                const tokens = yield* sendTokenRequest(getProvider(saved.provider).getConfig(), { grant_type: 'refresh_token', refresh_token: refreshToken });
                if (tokens.refreshToken !== refreshToken)
                    yield* save({ address, provider: saved.provider }, tokens.refreshToken).pipe(Effect.ignore({ log: 'Error' }));

                return tokens;
            }),
            {
                capacity: Infinity,
                timeToLive: exit => Exit.isSuccess(exit) ? `${Math.max(0, exit.value.expiresIn - 60)} seconds` : 0,
                requireServicesAt: 'construction',
            }
        );

        return {

            getAll: Effect.map(load, accounts => accounts.map(({ address, provider }) => ({ address, provider }))),

            signIn: Effect.fn(function* (providerId: MailboxProviderId, address?: string) {
                const provider = getProvider(providerId);

                const config = provider.getConfig(address);
                if (!config.clientId)
                    return yield* new SimpleError({ message: `the ${providerId} client ID is missing from .env` });

                const tokens = yield* authorize(config);
                const account: Account = {
                    address: yield* provider.getAddress(tokens.accessToken),
                    provider: provider.id
                };
                
                yield* save(account, tokens.refreshToken);
                yield* Cache.set(cache, account.address, tokens);

                return account;
            }, Effect.provideService(HttpClient.HttpClient, http)),

            getAccessToken: address => Effect.map(Cache.get(cache, address), tokens => tokens.accessToken),

        } satisfies typeof AccountService.Service;
    }));
}

export const Account = Schema.Struct({
    address: Schema.String,
    provider: MailboxProviderId
});
export type Account = typeof Account.Type;

const SavedAccounts = Schema.Array(Schema.Struct({
    ...Account.fields,
    refreshToken: Schema.String
}));
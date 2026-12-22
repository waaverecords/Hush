import { Cache, Context, Effect, Exit, Layer } from 'effect';
import { type MainError, SignInRequiredError } from '../common/errors.ts';
import { AccountService } from './account-service.ts';
import { getProvider } from './mail/mailbox-providers.ts';
import { sendTokenRequest, type Tokens } from './mail/oauth.ts';

export class SessionService extends Context.Service<SessionService, {
    readonly getAccessToken: (address: string) => Effect.Effect<string, MainError>;
    readonly start: (address: string, tokens: Tokens) => Effect.Effect<void>; // TODO: rename Tokens
}>()('hush/SessionService') {

    static readonly layer = Layer.effect(SessionService, Effect.gen(function* () {
        const accountService = yield* AccountService;
        const cache = yield* Cache.makeWith(
            Effect.fn(function* (address: string) {
                const account = (yield* accountService.getAll).find(account => account.address === address);
                if (!account) return yield* new SignInRequiredError({ message: `failed to find account for address ${address}` });
                const provider = getProvider(account.provider)!;
                return yield* sendTokenRequest(
                    provider.getConfig(),
                    {
                        grant_type: 'refresh_token',
                        refresh_token: yield* accountService.getRefreshToken(address)
                    }
                );
            }),
            {
                capacity: Infinity,
                timeToLive: exit => Exit.isSuccess(exit) ? `${Math.max(0, exit.value.expiresIn - 60)} seconds` : 0,
                requireServicesAt: 'construction',
            }
        );
        return {
            getAccessToken: address => Effect.map(Cache.get(cache, address), tokens => tokens.accessToken),
            start: (address, tokens) => Cache.set(cache, address, tokens)
        } satisfies typeof SessionService.Service;
    }));
}
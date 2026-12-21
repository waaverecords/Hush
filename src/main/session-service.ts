import { Cache, Context, Effect, Exit, Layer } from 'effect';
import { type HushError, SignInRequiredError } from '../shared/errors.ts';
import { AccountService } from './account-service.ts';
import { providers } from './mail/providers.ts';
import { sendTokenRequest, type Tokens } from './mail/oauth.ts';

export class SessionService extends Context.Service<SessionService, {
    readonly accessToken: (address: string) => Effect.Effect<string, HushError>;
    readonly start: (address: string, tokens: Tokens) => Effect.Effect<void>;
}>()('hush/SessionService') {
    static readonly layer = Layer.effect(SessionService, Effect.gen(function* () {
        const accounts = yield* AccountService;
        const cache = yield* Cache.makeWith(Effect.fn(function* (address: string) {
            const account = (yield* accounts.all).find(account => account.address === address);
            if (!account) return yield* new SignInRequiredError({ message: 'this mailbox has no saved sign-in' });
            return yield* sendTokenRequest(providers[account.provider].config(), { grant_type: 'refresh_token', refresh_token: yield* accounts.refreshToken(address) });
        }), {
            capacity: Infinity,
            timeToLive: exit => Exit.isSuccess(exit) ? `${Math.max(0, exit.value.seconds - 60)} seconds` : 0,
            requireServicesAt: 'construction'
        });
        return {
            accessToken: address => Effect.map(Cache.get(cache, address), tokens => tokens.accessToken),
            start: (address, tokens) => Cache.set(cache, address, tokens)
        };
    }));
}

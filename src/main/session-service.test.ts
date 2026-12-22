import { Effect, Layer } from 'effect';
import { TestClock } from 'effect/testing';
import { beforeEach, expect, test, vi } from 'vitest';
import { AccountService } from './account-service.ts';
import { httpLayer } from './http.ts';
import { SessionService } from './session-service.ts';

const accounts = Layer.succeed(AccountService, {
    getAll: Effect.succeed([{ address: 'a@b.com', provider: 'gmail' as const }]),
    getRefreshToken: () => Effect.succeed('saved'),
    save: () => Effect.void
});
const reply = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
vi.stubGlobal('fetch', reply);

const run = <A, E>(use: (sessions: SessionService['Service']) => Effect.Effect<A, E>) =>
    Effect.runPromise(Effect.flatMap(SessionService, use).pipe(Effect.provide(SessionService.layer.pipe(Layer.provide([accounts, httpLayer]), Layer.provideMerge(TestClock.layer())))));

beforeEach(() => {
    let count = 0;
    reply.mockReset().mockImplementation(async () => Response.json({ access_token: `token ${++count}`, expires_in: 3600 }));
});

test('parallel requests share one renewal, until the token runs out', () => run(({ getAccessToken: accessToken }) => Effect.gen(function* () {
    const token = accessToken('a@b.com');
    expect(yield* Effect.all([token, token], { concurrency: 2 })).toEqual(['token 1', 'token 1']);
    yield* TestClock.adjust('58 minutes');
    expect(yield* token).toBe('token 1');
    yield* TestClock.adjust('1 minute');
    expect(yield* token).toBe('token 2');
})));

test('tries again after a failed renewal', () => run(({ getAccessToken: accessToken }) => Effect.gen(function* () {
    reply.mockResolvedValueOnce(Response.json({ error: 'invalid_grant', error_description: 'Expired' }, { status: 400 }));
    expect(yield* Effect.flip(accessToken('a@b.com'))).toMatchObject({ _tag: 'hush/SignInRequiredError', message: 'Expired' });
    expect(yield* accessToken('a@b.com')).toBe('token 1');
})));

test('signing in again replaces the old sign-in', () => run(({ getAccessToken: accessToken, start }) => Effect.gen(function* () {
    yield* accessToken('a@b.com');
    yield* start('a@b.com', { accessToken: 'new', refreshToken: 'new', expiresIn: 3600 });
    expect(yield* accessToken('a@b.com')).toBe('new');
})));

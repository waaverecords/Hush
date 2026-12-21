import { resolveMx } from 'node:dns/promises';
import { Effect, Exit, Fiber, FiberHandle, Layer, Schema } from 'effect';
import { ipcMain } from 'electron';
import { type Account, contract, type Hush, type ProviderId } from '../shared/contract.ts';
import { GenericError, type HushError } from '../shared/errors.ts';
import { AccountService } from './account-service.ts';
import { MailService } from './mail/mail-service.ts';
import { providers } from './mail/providers.ts';
import { SessionService } from './session-service.ts';
import { signIn } from './sign-in.ts';

const addAccount = Effect.fn(function* (provider: ProviderId, typed?: string) {
    const { config, getAddress } = providers[provider];
    if (!config().clientId) return yield* new GenericError({ message: `the ${provider} client ID is missing from .env` });
    const tokens = yield* signIn(config(typed));
    const account = { address: yield* getAddress(tokens.accessToken), provider };
    yield* (yield* AccountService).save(account, tokens.refreshToken);
    yield* (yield* SessionService).start(account.address, tokens);
    return account;
});

export const handlers = Layer.effectDiscard(Effect.gen(function* () {
    const accounts = yield* AccountService, mail = yield* MailService;
    const context = yield* Effect.context<Effect.Services<ReturnType<typeof addAccount>>>();
    const attempt = yield* FiberHandle.make<Account, HushError>();

    const hush: Hush = {
        accounts: () => accounts.all,
        messages: ({ address, cursor }) => mail.page(address, cursor),
        message: ({ address, id }) => mail.message(address, id),

        detect: domain => Effect.promise(() => resolveMx(domain).catch(() => [])).pipe(Effect.map(records =>
            (Object.keys(providers) as ProviderId[]).find(id => records.some(record => providers[id].mx.test(record.exchange))) ?? null)),

        add: ({ provider, typed }) => FiberHandle.run(attempt, Effect.provideContext(addAccount(provider, typed), context)).pipe(
            Effect.flatMap(Fiber.await),
            Effect.flatMap(exit => Exit.hasInterrupts(exit) ? Effect.succeed(null) : exit)
        ),
        cancel: () => FiberHandle.clear(attempt)
    };

    const run = Effect.runPromiseWith(yield* Effect.context());
    for (const name of Object.keys(contract) as (keyof Hush)[]) {
        const { payload, exit } = contract[name] as { payload: Schema.Codec<any>, exit: Schema.Codec<any> };
        ipcMain.handle(name, (_, input) => run(Schema.decodeUnknownEffect(payload)(input).pipe(
            Effect.mapError(() => new GenericError({ message: 'the request is invalid' })),
            Effect.flatMap(hush[name] as (payload: unknown) => Effect.Effect<unknown, HushError>),
            Effect.tapCause(cause => Effect.logError(name, cause)),
            Effect.exit,
            Effect.flatMap(Schema.encodeEffect(exit))
        )));
    }
}));

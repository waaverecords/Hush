import { resolveMx } from 'node:dns/promises';
import { Effect, Exit, Fiber, FiberHandle, Layer, Schema } from 'effect';
import { ipcMain } from 'electron';
import { contract, type Hush } from '../common/contract.ts';
import { PublicError, SimpleError, type MainError } from '../common/errors.ts';
import { type Account, AccountService } from './account-service.ts';
import { MailService } from './mail/mail-service.ts';
import { getProvider, providers } from './mail/mailbox-providers.ts';
import { SessionService } from './session-service.ts';
import { signIn } from './sign-in.ts';

const addAccount = Effect.fn(function* (provider: string, typed?: string) {
    const mailbox = getProvider(provider);
    if (!mailbox) return yield* new SimpleError({ message: `${provider} is not a supported provider` });
    const { id, getConfig: config, getAddress } = mailbox;
    if (!config().clientId) return yield* new SimpleError({ message: `the ${provider} client ID is missing from .env` });
    const tokens = yield* signIn(config(typed));
    const account: Account = { address: yield* getAddress(tokens.accessToken), provider: id };
    yield* (yield* AccountService).save(account, tokens.refreshToken);
    yield* (yield* SessionService).start(account.address, tokens);
    return account;
});

export const handlers = Layer.effectDiscard(Effect.gen(function* () {
    const accounts = yield* AccountService, mail = yield* MailService;
    const context = yield* Effect.context<Effect.Services<ReturnType<typeof addAccount>>>();
    const attempt = yield* FiberHandle.make<Account, MainError>();

    const hush: Hush<MainError> = {
        accounts: () => accounts.getAll,
        messages: ({ address, cursor }) => mail.page(address, cursor),
        message: ({ address, id }) => mail.message(address, id),

        detect: domain => Effect.promise(() => resolveMx(domain).catch(() => [])).pipe(Effect.map(records =>
            providers.find(({ mx }) => records.some(record => mx.test(record.exchange)))?.id ?? null)),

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
            Effect.mapError(() => new SimpleError({ message: 'the request is invalid' })),
            Effect.flatMap(hush[name] as (payload: unknown) => Effect.Effect<unknown, MainError>),
            Effect.tapCause(cause => Effect.logError(name, cause)),
            Effect.mapError(error => Schema.is(PublicError)(error) ? error : new SimpleError({ message: error.message })),
            Effect.exit,
            Effect.flatMap(Schema.encodeEffect(exit))
        )));
    }
}));

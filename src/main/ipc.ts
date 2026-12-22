import { resolveMx } from 'node:dns/promises';
import { Effect, Exit, Fiber, FiberHandle, Layer, Schema } from 'effect';
import { ipcMain } from 'electron';
import { contract, type Hush } from '../common/contract.ts';
import { PublicError, SimpleError, type MainError } from '../common/errors.ts';
import { type Account, AccountService } from './mail/account-service.ts';
import { MailboxService } from './mail/mailbox-service.ts';
import { providers } from './mail/providers/index.ts';

export const ipc = Layer.effectDiscard(Effect.gen(function* () {
    const accountService = yield* AccountService;
    const mailboxService = yield* MailboxService;
    const attempt = yield* FiberHandle.make<Account, MainError>();

    const hush: Hush<MainError> = {
        getAccounts: () => accountService.getAll,
        getMessages: ({ address, cursor }) => mailboxService.getMessages(address, cursor),
        getMessage: ({ address, id }) => mailboxService.getMessage(address, id),

        detect: domain => 
            Effect.promise(() => resolveMx(domain)
            .catch(() => []))
            .pipe(Effect.map(records =>
                providers.find(({ mx }) => records.some(record => mx.test(record.exchange)))?.id ?? null)
            ),

        add: ({ provider, address }) =>
            FiberHandle.run(attempt, accountService.signIn(provider, address))
            .pipe(
                Effect.flatMap(Fiber.await),
                Effect.flatMap(exit => Exit.hasInterrupts(exit) ? Effect.succeed(null) : exit),
            ),
            
        cancel: () => FiberHandle.clear(attempt)
    };

    const run = Effect.runPromiseWith(yield* Effect.context());
    for (const functionName of Object.keys(contract) as (keyof Hush)[]) {
        const { payload, exit } = contract[functionName] as { payload: Schema.Codec<any>, exit: Schema.Codec<any> };
        ipcMain.handle(functionName, (_, input) => run(Schema.decodeUnknownEffect(payload)(input).pipe(
            Effect.mapError(() => new SimpleError({ message: 'invalid request' })),
            Effect.flatMap(hush[functionName] as (payload: unknown) => Effect.Effect<unknown, MainError>),
            Effect.tapCause(cause => Effect.logError(functionName, cause)),
            Effect.mapError(error => Schema.is(PublicError)(error) ? error : new SimpleError({ message: error.message })),
            Effect.exit,
            Effect.flatMap(Schema.encodeEffect(exit))
        )));
    }
}));
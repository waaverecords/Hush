import { resolveMx } from 'node:dns/promises';
import { Effect, Exit, Fiber, FiberHandle, Layer, Schema, Stream } from 'effect';
import { BrowserWindow, ipcMain } from 'electron';
import { PublicError, SimpleError, type MainError } from '../common/errors.ts';
import { exit } from '../common/ipc.ts';
import { type Account, AccountService } from './mail/account-service.ts';
import { MailboxService } from './mail/mailbox-service.ts';
import { MailboxProviderId, providers } from './mail/providers/index.ts';

export const ipc = Layer.effectDiscard(Effect.gen(function* () {
    const run = Effect.runPromiseWith(yield* Effect.context());
    for (const [name, { payload, run: handler }] of Object.entries(yield* handlers)) {
        ipcMain.handle(name, (_, input) => run(Schema.decodeUnknownEffect(payload as Schema.Codec<any>)(input).pipe(
            Effect.flatMap(handler as (payload: unknown) => Effect.Effect<unknown, MainError>),
            Effect.tapCause(cause => Effect.logError(name, cause)),
            Effect.mapError(error => Schema.is(PublicError)(error) ? error : new SimpleError({ message: error.message })),
            Effect.exit,
            Effect.flatMap(Schema.encodeEffect(exit))
        )));
    }

    const { messagesChanged } = yield* MailboxService;
    yield* Effect.forkScoped(Stream.runForEach(messagesChanged, address => Effect.sync(() =>
        BrowserWindow.getAllWindows().forEach(window => window.webContents.send('messagesChanged', address))
    )));
}));

const handle = <Payload extends Schema.Top, A>(payload: Payload, run: (payload: Payload['Type']) => Effect.Effect<A, MainError>) => ({ payload, run });

const handlers = Effect.gen(function* () {
    const accountService = yield* AccountService;
    const mailboxService = yield* MailboxService;
    const attempt = yield* FiberHandle.make<Account, MainError>();

    return {
        getAccounts: handle(Schema.Void, () => accountService.getAll),
        getMessages: handle(Schema.Struct({ address: Schema.String, limit: Schema.Int }), ({ address, limit }) => mailboxService.getMessages(address, limit)),
        sync: handle(Schema.Struct({ address: Schema.String }), ({ address }) => mailboxService.sync(address)),
        syncOlder: handle(Schema.Struct({ address: Schema.String }), ({ address }) => mailboxService.syncOlder(address)),
        markAsRead: handle(Schema.Struct({ address: Schema.String, id: Schema.String }), ({ address, id }) => mailboxService.markAsRead(address, id)),
        getMessage: handle(Schema.Struct({ address: Schema.String, id: Schema.String }), ({ address, id }) => mailboxService.getMessage(address, id)),

        // TODO: review nomenclature
        detect: handle(Schema.String, domain =>
            Effect.promise(() => resolveMx(domain)
            .catch(() => []))
            .pipe(Effect.map(records =>
                providers.find(({ mx }) => records.some(record => mx.test(record.exchange)))?.id ?? null)
            )),

        // TODO: review nomenclature
        add: handle(Schema.Struct({ provider: MailboxProviderId, address: Schema.optional(Schema.String) }), ({ provider, address }) =>
            FiberHandle.run(attempt, accountService.signIn(provider, address))
            .pipe(
                Effect.flatMap(Fiber.await),
                Effect.flatMap(exit => Exit.hasInterrupts(exit) ? Effect.succeed(null) : exit),
            )),

        // TODO: review nomenclature
        cancel: handle(Schema.Void, () => FiberHandle.clear(attempt))
    };
});

type Handlers = Effect.Success<typeof handlers>;
export type Api = {
    [Name in keyof Handlers]: (payload: Handlers[Name]['payload']['Type']) => 
        Effect.Effect<Effect.Success<ReturnType<Handlers[Name]['run']>>, PublicError>
};
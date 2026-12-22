import { Context, Effect, Layer } from 'effect';
import { HttpClient } from 'effect/http';
import type { Message, Page } from '../../common/contract.ts';
import { SimpleError, type MainError } from '../../common/errors.ts';
import { AccountService } from './account-service.ts';
import { getProvider } from './providers/index.ts';

export class MailboxService extends Context.Service<MailboxService, {
    readonly getMessages: (address: string, cursor?: string) => Effect.Effect<Page, MainError>;
    readonly getMessage: (address: string, id: string) => Effect.Effect<Message, MainError>;
}>()('hush/MailboxService') {
    static readonly layer = Layer.effect(MailboxService, Effect.gen(function* () {
        const accounts = yield* AccountService;
        const http = yield* HttpClient.HttpClient;

        const getMailbox = Effect.fn(function* (address: string) {
            const account = (yield* accounts.getAll).find(account => account.address === address);
            if (!account)
                return yield* new SimpleError({ message: `failed to find mailbox for address ${address}` });
            return account && getProvider(account.provider).getMailbox(yield* accounts.getAccessToken(address));
        });
        return {

            getMessages: (address, cursor) => getMailbox(address).pipe(
                Effect.flatMap(mailbox => mailbox.getMessages({ folder: 'INBOX', cursor })),
                Effect.provideService(HttpClient.HttpClient, http) // TODO: see if we can remove this
            ),

            getMessage: (address, id) => getMailbox(address).pipe(
                Effect.flatMap(mailbox => mailbox.getMessage(id)),
                Effect.provideService(HttpClient.HttpClient, http) // TODO: see if we can remove this
            ),
        } satisfies typeof MailboxService.Service;;
    }));
}

import { Context, Effect, Layer } from 'effect';
import { HttpClient } from 'effect/http';
import type { Message, Page } from '../../common/contract.ts';
import { SimpleError, type MainError } from '../../common/errors.ts';
import { AccountService } from '../account-service.ts';
import { SessionService } from '../session-service.ts';
import { getProvider } from './mailbox-providers.ts';

export class MailService extends Context.Service<MailService, {
    readonly page: (address: string, cursor?: string) => Effect.Effect<Page, MainError>;
    readonly message: (address: string, id: string) => Effect.Effect<Message, MainError>;
}>()('hush/MailService') {
    static readonly layer = Layer.effect(MailService, Effect.gen(function* () {
        const accounts = yield* AccountService;
        const sessions = yield* SessionService;
        const http = yield* HttpClient.HttpClient;

        const connect = Effect.fn(function* (address: string) {
            const account = (yield* accounts.getAll).find(account => account.address === address);
            return account && getProvider(account.provider)?.getMailbox(yield* sessions.getAccessToken(address));
        });
        return {
            page: (address, cursor) => connect(address).pipe(Effect.flatMap(mail => mail.getMessages({ folder: 'INBOX', cursor })), Effect.provideService(HttpClient.HttpClient, http)),
            message: (address, id) => connect(address).pipe(Effect.flatMap(mail => mail.getMessage(id)), Effect.provideService(HttpClient.HttpClient, http))
        };
    }));
}

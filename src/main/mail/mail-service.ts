import { Context, Effect, Layer } from 'effect';
import { HttpClient } from 'effect/http';
import type { Message, Page } from '../../shared/contract.ts';
import { GenericError, type HushError } from '../../shared/errors.ts';
import { AccountService } from '../account-service.ts';
import { SessionService } from '../session-service.ts';
import { providers } from './providers.ts';

export class MailService extends Context.Service<MailService, {
    readonly page: (address: string, cursor?: string) => Effect.Effect<Page, HushError>;
    readonly message: (address: string, id: string) => Effect.Effect<Message, HushError>;
}>()('hush/MailService') {
    static readonly layer = Layer.effect(MailService, Effect.gen(function* () {
        const accounts = yield* AccountService, sessions = yield* SessionService, http = yield* HttpClient.HttpClient;
        const connect = Effect.fn(function* (address: string) {
            const account = (yield* accounts.all).find(account => account.address === address);
            const mail = account && providers[account.provider].createMailProvider?.(sessions.accessToken(address));
            return mail ?? (yield* new GenericError({ message: 'Hush can only read Gmail for now' }));
        });
        return {
            page: (address, cursor) => connect(address).pipe(Effect.flatMap(mail => mail.getMessages({ folder: 'INBOX', cursor })), Effect.provideService(HttpClient.HttpClient, http)),
            message: (address, id) => connect(address).pipe(Effect.flatMap(mail => mail.getMessage(id)), Effect.provideService(HttpClient.HttpClient, http))
        };
    }));
}

import { Context, Effect, Layer, PubSub, Stream } from 'effect';
import { HttpClient } from 'effect/http';
import { SimpleError, type MainError } from '../../common/errors.ts';
import { AccountService } from './account-service.ts';
import { MessageRepository } from './message-repository.ts';
import { getProvider, type Mailbox, type Message, type MessagePage, type Summary } from './providers/index.ts';

export class MailboxService extends Context.Service<MailboxService, {
    readonly getMessages: (address: string, limit: number) => Effect.Effect<readonly Summary[], MainError>;
    readonly sync: (address: string) => Effect.Effect<boolean, MainError>;
    readonly syncOlder: (address: string) => Effect.Effect<boolean, MainError>;
    readonly markAsRead: (address: string, id: string) => Effect.Effect<void, MainError>;
    readonly messagesChanged: Stream.Stream<string>;
    readonly getMessage: (address: string, id: string) => Effect.Effect<Message, MainError>;
}>()('hush/MailboxService') {
    static readonly layer = Layer.effect(MailboxService, Effect.gen(function* () {
        const accountService = yield* AccountService;
        const messageRepository = yield* MessageRepository;
        const http = yield* HttpClient.HttpClient;
        const messagesChanged = yield* PubSub.unbounded<string>();

        const getMailbox = Effect.fn(function* (address: string) {
            const account = (yield* accountService.getAll).find(account => account.address === address);
            if (!account)
                return yield* new SimpleError({ message: `failed to find mailbox for address ${address}` });
            return account && getProvider(account.provider).getMailbox(yield* accountService.getAccessToken(address));
        });

        const sendPendingChanges = Effect.fn(function* (address: string, mailbox: Mailbox) {
            for (const change of yield* messageRepository.getPendingChanges(address)) {
                const { id, read, folder: newFolder } = change;
                const isAccepted = yield* mailbox.updateMessage(id, { read, folder: newFolder }).pipe(
                    Effect.as(true),
                    Effect.catchIf(
                        error => error._tag === 'HttpClientError' && [400, 404].includes(error.response?.status ?? 0),
                        error => Effect.as(Effect.logWarning('change refused, dropping it', change, error), false)
                    )
                );
                if (isAccepted) yield* messageRepository.applyChange(address, folder, {
                    id,
                    read,
                    folders: newFolder ? { [folder]: newFolder === folder } : {}
                });
                yield* messageRepository.removePendingChange(address, change);
                if (!isAccepted) yield* PubSub.publish(messagesChanged, address);
            }
        }, Effect.catch(error => Effect.logWarning('failed to send pending changes', error)));

        const syncNewest = Effect.fn(function* (address: string, mailbox: Mailbox, isFull: boolean) {
            const isFirstSync = !(yield* messageRepository.getOldestDate(address, folder));
            const ids: string[] = [];
            let page: MessagePage | undefined;
            let reachedSaved = false;

            for (let count = 0; count < maxSyncPages; count++) {
                const isFirstPage = !page;
                page = yield* mailbox.getMessages({
                    folder,
                    cursor: page?.cursor,
                    full: isFirstPage,
                    getSavedIds: ids => isFull && isFirstPage ? Effect.succeed([]) : messageRepository.getSavedIds(address, ids)
                });
                yield* messageRepository.save(address, page.messages);
                ids.push(...page.ids);
                reachedSaved = (yield* messageRepository.getSavedIds(address, page.ids, folder)).length > 0;
                if (isFirstSync || reachedSaved || !page.cursor) break;
            }

            yield* messageRepository.addToFolder(address, folder, ids);
            yield* messageRepository.removeOthersFromFolder(address, folder, ids, reachedSaved && !!page?.cursor);
            return !!page?.cursor;
        });

        const failedAddresses = new Set<string>();

        const sync = Effect.fn(function* (address: string) {
            const mailbox = yield* getMailbox(address);
            yield* sendPendingChanges(address, mailbox);

            const { changes, marker } = yield* mailbox.getChanges(yield* messageRepository.getMarker(address));
            for (const change of changes ?? []) yield* messageRepository.applyChange(address, folder, change);
            const listedIds = yield* messageRepository.getSavedIds(address, changes?.map(({ id }) => id) ?? [], folder);

            const hasNew = changes?.some(({ id, deleted, folders }) => !deleted && folders[folder] !== false && !listedIds.includes(id));
            const hasMore = !changes || hasNew ? yield* syncNewest(address, mailbox, !changes) : true;
            yield* messageRepository.setMarker(address, marker);

            if (failedAddresses.delete(address) || !changes || changes.length) yield* PubSub.publish(messagesChanged, address);
            return hasMore;
        }, (effect, address) => effect.pipe(
            Effect.tapError(() => Effect.sync(() => failedAddresses.add(address))),
            Effect.provideService(HttpClient.HttpClient, http) // TODO: see if we can remove this
        ));

        yield* Effect.forkScoped(Effect.forever(Effect.gen(function* () {
            yield* Effect.sleep('1 minute');
            yield* Effect.forEach(
                yield* accountService.getAll,
                ({ address }) => sync(address).pipe(Effect.catchCause(cause => Effect.logError('background sync', address, cause))),
                { concurrency: 'unbounded' }
            );
        }).pipe(Effect.catchCause(cause => Effect.logError('background sync', cause)))));

        return {

            getMessages: (address, limit) => messageRepository.list(address, folder, limit),

            sync,

            markAsRead: Effect.fn(function* (address: string, id: string) {
                yield* messageRepository.addPendingChange(address, { id, read: true });
                yield* sendPendingChanges(address, yield* getMailbox(address));
            }, Effect.provideService(HttpClient.HttpClient, http)), // TODO: see if we can remove this

            syncOlder: Effect.fn(function* (address: string) {
                const mailbox = yield* getMailbox(address);
                const before = yield* messageRepository.getOldestDate(address, folder);
                let page: MessagePage | undefined;
                let foundNew = false;

                do {
                    page = yield* mailbox.getMessages({
                        folder,
                        before,
                        cursor: page?.cursor,
                        getSavedIds: ids => messageRepository.getSavedIds(address, ids)
                    });
                    yield* messageRepository.save(address, page.messages);
                    foundNew = (yield* messageRepository.getSavedIds(address, page.ids, folder)).length < page.ids.length;
                    yield* messageRepository.addToFolder(address, folder, page.ids);
                } while (!foundNew && page.cursor);

                yield* PubSub.publish(messagesChanged, address);
                return !!page.cursor;
            }, Effect.provideService(HttpClient.HttpClient, http)), // TODO: see if we can remove this

            messagesChanged: Stream.fromPubSub(messagesChanged),

            getMessage: Effect.fn(function* (address: string, id: string) {
                const saved = yield* messageRepository.get(address, id);
                if (saved) return saved;

                const message = yield* (yield* getMailbox(address)).getMessage(id);
                yield* messageRepository.save(address, [message]);
                return message;
            }, Effect.provideService(HttpClient.HttpClient, http)), // TODO: see if we can remove this
        } satisfies typeof MailboxService.Service;;
    }));
}

const folder = 'INBOX';
const maxSyncPages = 8;

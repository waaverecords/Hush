import { Effect } from 'effect';
import { create } from 'zustand';
import type { Account } from '../main/mail/account-service';
import type { PublicError } from '../common/errors';
import type { MailboxProviderId, Message, Summary } from '../main/mail/providers';
import { api, onMessagesChanged } from './api';
import type { AvatarColor } from './ui/avatar';

export type Email = Summary & Partial<Message> & { error?: PublicError };

export interface Mailbox extends Account {
    name: string;
    color: AvatarColor;
    emails: readonly Summary[];
    openEmail?: Email;
    limit: number;
    hasMore?: boolean;
    loading?: boolean;
    error?: PublicError;
}

interface State {
    mailboxes: Mailbox[];
    address?: string;
    view: 'mail' | 'add';
    listWidth: number;
    signingIn?: MailboxProviderId;
    signInError?: PublicError;
}

export const useStore = create<State>(() => ({ mailboxes: [], view: 'mail', listWidth: Number(localStorage.listWidth) || 288 }));
const { getState: get, setState: set } = useStore;

export const currentMailbox = ({ mailboxes, address }: State) => mailboxes.find(mailbox => mailbox.address === address);

const pageSize = 25;
const colors: AvatarColor[] = ['blue', 'red', 'green', 'purple', 'amber'];
const toMailbox = (account: Account, index: number): Mailbox => ({ ...account, name: account.address, color: colors[index % colors.length], emails: [], limit: pageSize });

function update(address: string, change: (mailbox: Mailbox) => Partial<Mailbox>) {
    set(({ mailboxes }) => ({ mailboxes: mailboxes.map(mailbox => mailbox.address === address ? { ...mailbox, ...change(mailbox) } : mailbox) }));
}

export const start = Effect.map(api.getAccounts(), accounts => {
    set({ mailboxes: accounts.map(toMailbox), address: accounts[0]?.address });
    accounts.forEach(({ address }) => load(address));
});

const show = (address: string, limit: number) => Effect.map(api.getMessages({ address, limit }), messages => {
    update(address, () => ({ limit, emails: messages }));
    return messages.length;
});

function track(address: string, work: Effect.Effect<boolean | undefined, PublicError>) {
    update(address, () => ({ loading: true, error: undefined }));
    Effect.runFork(Effect.match(work, {
        onSuccess: hasMore => update(address, () => ({ loading: false, hasMore })),
        onFailure: error => update(address, () => ({ loading: false, error }))
    }));
}

const getMailbox = (address: string) => get().mailboxes.find(mailbox => mailbox.address === address);

onMessagesChanged(address => {
    update(address, () => ({ error: undefined }));
    Effect.runFork(Effect.ignore(show(address, getMailbox(address)?.limit ?? pageSize)));
});

export const load = (address: string) => track(address, Effect.andThen(show(address, getMailbox(address)?.limit ?? pageSize), api.sync({ address })));

export function loadMore({ address, emails, hasMore }: Mailbox) {
    const limit = emails.length + pageSize;
    track(address, Effect.flatMap(show(address, limit), count => count < limit ? api.syncOlder({ address }) : Effect.succeed(hasMore)));
}

export function loadEmail(address: string, id: string) {
    const change = (fields: Partial<Email>) => update(address, ({ openEmail }) => openEmail?.id === id ? { openEmail: { ...openEmail, ...fields } } : {});
    change({ error: undefined });
    Effect.runFork(Effect.match(api.getMessage({ address, id }), { onSuccess: change, onFailure: error => change({ error }) }));
}

export function open(address: string, email: Email) {
    update(address, ({ openEmail }) => openEmail?.id === email.id ? {} : { openEmail: email });
    set({ view: 'mail' });
    if (email.read) return;
    update(address, ({ emails }) => ({ emails: emails.map(summary => summary.id === email.id ? { ...summary, read: true } : summary) }));
    Effect.runFork(Effect.ignore(api.markAsRead({ address, id: email.id })));
}

export const select = (address: string) => set({ address, view: 'mail' });

export const showMail = () => set({ view: 'mail' });
export const showAdd = () => set({ view: 'add', signInError: undefined });

export function signIn(provider: MailboxProviderId, typed?: string) {
    set({ view: 'add', signingIn: provider, signInError: undefined });
    Effect.runFork(Effect.match(api.add({ provider, address: typed }), {
        onSuccess: account => {
            set({ signingIn: undefined });
            if (!account) return;
            if (!get().mailboxes.some(({ address }) => address === account.address)) set(({ mailboxes }) => ({ mailboxes: [...mailboxes, toMailbox(account, mailboxes.length)] }));
            load(account.address);
            select(account.address);
        },
        onFailure: signInError => set({ signingIn: undefined, signInError })
    }));
}

export const cancelSignIn = () => Effect.runFork(Effect.ignore(api.cancel()));

export function resizeList(width: number) {
    set({ listWidth: localStorage.listWidth = Math.max(192, width) });
}

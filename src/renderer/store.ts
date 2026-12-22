import { Effect } from 'effect';
import { create } from 'zustand';
import type { Account } from '../main/mail/account-service';
import type { PublicError } from '../common/errors';
import type { MailboxProviderId, Message, Page, Summary } from '../main/mail/providers';
import { api } from './api';
import type { AvatarColor } from './ui/avatar';

export type Email = Summary & Partial<Message> & { error?: PublicError };

export interface Mailbox extends Account {
    name: string;
    color: AvatarColor;
    emails: readonly Email[];
    openId?: string;
    cursor?: string;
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
export const openEmail = (mailbox?: Mailbox) => mailbox?.emails.find(email => email.id === mailbox.openId);

const colors: AvatarColor[] = ['blue', 'red', 'green', 'purple', 'amber'];
const toMailbox = (account: Account, index: number): Mailbox => ({ ...account, name: account.address, color: colors[index % colors.length], emails: [] });

function update(address: string, change: (mailbox: Mailbox) => Partial<Mailbox>) {
    set(({ mailboxes }) => ({ mailboxes: mailboxes.map(mailbox => mailbox.address === address ? { ...mailbox, ...change(mailbox) } : mailbox) }));
}

export const start = Effect.map(api.getAccounts(), accounts => {
    set({ mailboxes: accounts.map(toMailbox), address: accounts[0]?.address });
    accounts.forEach(({ address }) => load(address));
});

export function load(address: string, cursor?: string) {
    update(address, () => ({ loading: true, error: undefined }));
    Effect.runFork(Effect.match(api.getMessages({ address, cursor }), {
        onSuccess: (page: Page) => update(address, ({ emails, openId }) => ({
            loading: false,
            emails: cursor ? [...emails, ...page.messages] : page.messages,
            openId: page.messages.some(({ id }) => id === openId) || cursor ? openId : page.messages[0]?.id,
            cursor: page.cursor
        })),
        onFailure: error => update(address, () => ({ loading: false, error }))
    }));
}

export function loadEmail(address: string, id: string) {
    const change = (fields: Partial<Email>) => update(address, ({ emails }) => ({ emails: emails.map(email => email.id === id ? { ...email, ...fields } : email) }));
    change({ error: undefined });
    Effect.runFork(Effect.match(api.getMessage({ address, id }), { onSuccess: change, onFailure: error => change({ error }) }));
}

export function open(address: string, openId: string) {
    update(address, () => ({ openId }));
    set({ view: 'mail' });
}

export function select(address: string) {
    update(address, ({ emails }) => ({ openId: emails[0]?.id }));
    set({ address, view: 'mail' });
}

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

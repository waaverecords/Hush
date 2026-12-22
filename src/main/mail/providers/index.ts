import { type Effect, Schema } from 'effect';
import type { HttpClient } from 'effect/http';
import type { Message, Page } from '../../../common/contract.ts';
import type { MainError } from '../../../common/errors.ts';
import type { OAuthConfig } from '../oauth.ts';
import * as gmail from './gmail.ts';
import * as outlook from './outlook.ts';

export type Result<A> = Effect.Effect<A, MainError, HttpClient.HttpClient>;

export const MailboxProviderId = Schema.Literals(['gmail', 'outlook']);
export type MailboxProviderId = typeof MailboxProviderId.Type;

export interface MailboxProvider {
    id: MailboxProviderId;
    mx: RegExp;
    getConfig: (address?: string) => OAuthConfig;
    getAddress: (accessToken: string) => Result<string>;
    getMailbox: (accessToken: string) => Mailbox;
}

export const providers = [gmail, outlook] satisfies MailboxProvider[];

export const getProvider = (id: MailboxProviderId) => providers.find(provider => provider.id === id) as MailboxProvider;

export interface Mailbox {
    getChanges(since?: string): Result<Changes>;
    getFolders: Result<Folder[]>;
    getMessages(options: { folder?: string, query?: string, cursor?: string }): Result<Page>;
    getMessage(id: string): Result<Message>;
    updateMessage(id: string, change: { read?: boolean, folder?: string }): Result<void>;
    saveDraft(draft: Draft): Result<string>;
    sendDraft(id: string): Result<void>;
}

export interface Changes {
    ids?: string[];
    marker: string;
}

export interface Folder {
    id: string;
    name: string;
}

export interface Draft {
    id?: string;
    replyTo?: string;
    to: string[];
    cc?: string[];
    subject: string;
    html: string;
}
import { type Effect, Schema } from 'effect';
import type { HttpClient } from 'effect/http';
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
    getMessage(id: string): Result<Message>;
    getMessages(options: { folder?: string, query?: string, cursor?: string }): Result<Page>;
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

export const Summary = Schema.Struct({
    id: Schema.String,
    from: Schema.optional(Schema.String),
    subject: Schema.optional(Schema.String),
    snippet: Schema.String,
    date: Schema.Date,
    read: Schema.Boolean
});
export type Summary = typeof Summary.Type;

export const Message = Schema.Struct({
    ...Summary.fields,
    to: Schema.Array(Schema.String),
    cc: Schema.Array(Schema.String),
    html: Schema.String
});
export type Message = typeof Message.Type;

export const Page = Schema.Struct({ messages: Schema.Array(Summary), cursor: Schema.optionalKey(Schema.String) });
export type Page = typeof Page.Type;

export interface Draft {
    id?: string;
    replyTo?: string;
    to: string[];
    cc?: string[];
    subject: string;
    html: string;
}
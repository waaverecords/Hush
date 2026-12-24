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
    getMessages(options: {
        folder?: string,
        query?: string,
        before?: Date,
        cursor?: string,
        full?: boolean,
        getSavedIds: (ids: readonly string[]) => Result<readonly string[]>
    }): Result<MessagePage>;
    updateMessage(id: string, change: { read?: boolean, folder?: string }): Result<void>;
    saveDraft(draft: Draft): Result<string>;
    sendDraft(id: string): Result<void>;
}

export interface Changes {
    changes?: Change[];
    marker: string;
}

export interface Change {
    id: string;
    deleted?: boolean;
    read?: boolean;
    folders: Record<string, boolean>;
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
    body: Schema.String
});
export type Message = typeof Message.Type;

export const MessagePage = Schema.Struct({
    ids: Schema.Array(Schema.String),
    messages: Schema.Array(Schema.Union([Message, Summary])),
    cursor: Schema.optionalKey(Schema.String)
});
export type MessagePage = typeof MessagePage.Type;

export interface Draft {
    id?: string;
    replyTo?: string;
    to: string[];
    cc?: string[];
    subject: string;
    body: string;
}
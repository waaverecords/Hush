import type { Effect, Schema } from 'effect';
import type { HttpClient, HttpClientError } from 'effect/http';
import type { Message, Page } from '../../shared/contract.ts';
import type { HushError } from '../../shared/errors.ts';
import type { OAuthConfig } from './oauth.ts';

export type Result<A> = Effect.Effect<A, HushError | HttpClientError.HttpClientError | Schema.SchemaError, HttpClient.HttpClient>;

export interface Provider {
    mx: RegExp;
    config: (address?: string) => OAuthConfig;
    getAddress: (accessToken: string) => Result<string>;
    getChanges: (accessToken: Effect.Effect<string>, since?: string) => Result<Changes>;
    createMailProvider?: (accessToken: Effect.Effect<string, HushError>) => MailProvider;
}

export interface Changes {
    ids?: string[];
    marker: string;
}

export interface MailProvider {
    getFolders: Result<Folder[]>;
    getMessages(options: { folder?: string, query?: string, cursor?: string }): Result<Page>;
    getMessage(id: string): Result<Message>;
    updateMessage(id: string, change: { read?: boolean, folder?: string }): Result<void>;
    saveDraft(draft: Draft): Result<string>;
    sendDraft(id: string): Result<void>;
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

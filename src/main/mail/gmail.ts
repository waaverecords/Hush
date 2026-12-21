import { Effect, identity, Schema } from 'effect';
import { type HttpClient, HttpClientRequest } from 'effect/http';
import type { Summary } from '../../shared/contract.ts';
import { GenericError, type HushError } from '../../shared/errors.ts';
import { toHushError } from '../errors.ts';
import { type OAuthConfig, executeProvider } from './provider-api.ts';
import type { Changes, Folder, MailProvider } from './provider.ts';

const api = 'https://gmail.googleapis.com/gmail/v1/users/me';

export const mx = /\.google(mail)?\.com$/i;

export const config = (address?: string): OAuthConfig => ({
    authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    scope: 'https://www.googleapis.com/auth/gmail.modify',
    clientId: process.env.GOOGLE_CLIENT_ID!,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    params: {
        access_type: 'offline',
        ...address ? { prompt: 'consent', login_hint: address } : { prompt: 'select_account consent' }
    },
});

export const getAddress = (accessToken: string) => Effect.map(request(Effect.succeed(accessToken), Profile, '/profile'), profile => profile.emailAddress);

const systemFolders: Folder[] = [
    { id: 'INBOX', name: 'Inbox' },
    { id: 'DRAFT', name: 'Drafts' },
    { id: 'SENT', name: 'Sent' },
    { id: 'SPAM', name: 'Spam' },
    { id: 'TRASH', name: 'Trash' }
];

const request = <A>(accessToken: Effect.Effect<string, HushError>, reply: Schema.Codec<A, any>, path: string, body?: object, method: 'GET' | 'POST' | 'PUT' = body ? 'POST' : 'GET') =>
    Effect.flatMap(accessToken, token => executeProvider(HttpClientRequest.make(method)(api + path).pipe(
        HttpClientRequest.bearerToken(token),
        body ? HttpClientRequest.bodyJsonUnsafe(body) : identity
    ), reply)).pipe(Effect.mapError(toHushError));

export const getChanges = (accessToken: Effect.Effect<string, HushError>, since?: string): Effect.Effect<Changes, HushError, HttpClient.HttpClient> => Effect.gen(function* () {
    if (!since) return { marker: (yield* request(accessToken, Profile, '/profile')).historyId };
    const ids = new Set<string>();
    let marker: string | undefined, pageToken: string | undefined;
    do {
        const page: typeof History.Type = yield* request(accessToken, History, `/history?${new URLSearchParams({ startHistoryId: since, maxResults: '500', ...pageToken && { pageToken } })}`);
        for (const { messagesAdded = [], messagesDeleted = [], labelsAdded = [], labelsRemoved = [] } of page.history ?? [])
            for (const { message } of [...messagesAdded, ...messagesDeleted, ...labelsAdded, ...labelsRemoved]) ids.add(message.id);
        marker ??= page.historyId;
        pageToken = page.nextPageToken;
    } while (pageToken);
    return { ids: [...ids], marker };
}).pipe(Effect.catchIf(error => !!since && error._tag === 'GenericError' && error.status === 404, () => getChanges(accessToken)));

export const connect = (accessToken: Effect.Effect<string, HushError>): MailProvider => {
    const get = <A>(reply: Schema.Codec<A, any>, path: string) => request(accessToken, reply, path);

    const draftId = (messageId: string) => Effect.flatMap(get(Drafts, '/drafts?maxResults=500'), ({ drafts = [] }) => {
        const draft = drafts.find(draft => draft.message.id === messageId);
        return draft ? Effect.succeed(draft.id) : Effect.fail(new GenericError({ message: 'Draft not found' }));
    });

    return {
        getFolders: Effect.map(get(Labels, '/labels'), ({ labels }) =>
            [...systemFolders, ...labels.filter(label => label.type === 'user').map(({ id, name }) => ({ id, name }))]),

        getMessages: ({ folder, query, cursor }) => Effect.gen(function* () {
            const { messages = [], nextPageToken } = yield* get(List, `/messages?${new URLSearchParams({
                maxResults: '25',
                includeSpamTrash: String(folder === 'SPAM' || folder === 'TRASH'),
                ...folder && { labelIds: folder },
                ...query && { q: query },
                ...cursor && { pageToken: cursor }
            })}`);
            return {
                messages: yield* Effect.forEach(messages, ({ id }) =>
                    Effect.map(get(GmailMessage, `/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`), toSummary), { concurrency: 'unbounded' }),
                ...nextPageToken && { cursor: nextPageToken }
            };
        }),

        getMessage: id => Effect.map(get(GmailMessage, `/messages/${id}`), message => {
            const parts = bodyParts(message.payload);
            const content = (type: string) => Buffer.from(parts.find(part => part.mimeType === type)?.body?.data ?? '', 'base64url').toString();
            return {
                ...toSummary(message),
                to: addresses(header(message, 'To')),
                cc: addresses(header(message, 'Cc')),
                html: content('text/html') || `<div style="white-space: pre-wrap">${content('text/plain').replace(/&/g, '&amp;').replace(/</g, '&lt;')}</div>`
            };
        }),

        updateMessage: (id, { read, folder }) => request(accessToken, Schema.Unknown, `/messages/${id}/modify`, {
            addLabelIds: [...read === false ? ['UNREAD'] : [], ...folder ? [folder] : []],
            removeLabelIds: [...read ? ['UNREAD'] : [], ...folder ? ['INBOX', 'SPAM', 'TRASH'].filter(id => id !== folder) : []]
        }).pipe(Effect.asVoid),

        saveDraft: ({ id, replyTo, to, cc = [], subject, html }) => Effect.gen(function* () {
            const source = replyTo ?? id;
            const original = source && (yield* get(GmailMessage, `/messages/${source}?format=metadata`));
            const parent = original && header(original, replyTo ? 'Message-ID' : 'In-Reply-To');
            const raw = [
                ...to.length ? [`To: ${to.map(encodeAddress).join(',\r\n ')}`] : [],
                ...cc.length ? [`Cc: ${cc.map(encodeAddress).join(',\r\n ')}`] : [],
                `Subject: ${encodeWords(subject)}`,
                ...parent ? [`In-Reply-To: ${parent}`, `References: ${header(original, 'References')}${replyTo ? ` ${parent}` : ''}`] : [],
                'MIME-Version: 1.0',
                'Content-Type: text/html; charset=utf-8',
                'Content-Transfer-Encoding: base64',
                '',
                Buffer.from(html).toString('base64').replace(/.{76}/g, '$&\r\n')
            ].join('\r\n');
            const message = { raw: Buffer.from(raw).toString('base64url'), ...parent && { threadId: original.threadId } };
            const draft = yield* id ? request(accessToken, Draft, `/drafts/${yield* draftId(id)}`, { message }, 'PUT') : request(accessToken, Draft, '/drafts', { message });
            return draft.message.id;
        }),

        sendDraft: id => Effect.flatMap(draftId(id), id => request(accessToken, Schema.Unknown, '/drafts/send', { id })).pipe(Effect.asVoid)
    };
};

const Profile = Schema.Struct({
    emailAddress: Schema.String,
    historyId: Schema.String
});

const Changed = Schema.optionalKey(Schema.Array(Schema.Struct({ message: Schema.Struct({ id: Schema.String }) })));

const History = Schema.Struct({
    history: Schema.optionalKey(Schema.Array(Schema.Struct({ messagesAdded: Changed, messagesDeleted: Changed, labelsAdded: Changed, labelsRemoved: Changed }))),
    nextPageToken: Schema.optionalKey(Schema.String),
    historyId: Schema.String
});
const Labels = Schema.Struct({ labels: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String, type: Schema.optionalKey(Schema.String) })) });
const List = Schema.Struct({ messages: Schema.optionalKey(Schema.Array(Schema.Struct({ id: Schema.String }))), nextPageToken: Schema.optionalKey(Schema.String) });
const Draft = Schema.Struct({ id: Schema.String, message: Schema.Struct({ id: Schema.String }) });
const Drafts = Schema.Struct({ drafts: Schema.optionalKey(Schema.Array(Draft)) });

interface Part {
    readonly mimeType?: string;
    readonly filename?: string;
    readonly headers?: readonly { readonly name: string, readonly value: string }[];
    readonly body?: { readonly data?: string };
    readonly parts?: readonly Part[];
}

const Part = Schema.Struct({
    mimeType: Schema.optionalKey(Schema.String),
    filename: Schema.optionalKey(Schema.String),
    headers: Schema.optionalKey(Schema.Array(Schema.Struct({ name: Schema.String, value: Schema.String }))),
    body: Schema.optionalKey(Schema.Struct({ data: Schema.optionalKey(Schema.String) })),
    parts: Schema.optionalKey(Schema.Array(Schema.suspend((): Schema.Codec<Part> => Part)))
});

const GmailMessage = Schema.Struct({
    id: Schema.String,
    threadId: Schema.String,
    labelIds: Schema.optionalKey(Schema.Array(Schema.String)),
    snippet: Schema.String,
    internalDate: Schema.String,
    payload: Part
});
type GmailMessage = typeof GmailMessage.Type;

const header = (message: GmailMessage, name: string) =>
    message.payload.headers?.find(header => header.name.toLowerCase() === name.toLowerCase())?.value ?? '';

const addresses = (list: string) => (list.match(/("[^"]*"|[^,])+/g) ?? []).map(address => address.trim());

const bodyParts = (part: Part): Part[] => part.filename ? [] : [part, ...(part.parts ?? []).flatMap(bodyParts)];

const entities: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };

const toSummary = (message: GmailMessage): Summary => ({
    id: message.id,
    from: header(message, 'From'),
    subject: header(message, 'Subject'),
    snippet: message.snippet.replace(/&(amp|lt|gt|quot|#39);/g, entity => entities[entity]),
    date: new Date(Number(message.internalDate)),
    read: !message.labelIds?.includes('UNREAD')
});

const encodeWords = (text: string) => (text.match(/.{1,10}/gsu) ?? []).map(word => `=?utf-8?B?${Buffer.from(word).toString('base64')}?=`).join('\r\n ');

const encodeAddress = (address: string) => address.replace(/^\s*"?(.*?)"?\s*(<[^<>]+>)\s*$/s, (_, name, email) => `${encodeWords(name)} ${email}`);

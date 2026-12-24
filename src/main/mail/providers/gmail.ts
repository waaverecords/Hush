import { Effect, identity, Schema } from 'effect';
import { HttpClientRequest } from 'effect/http';
import { SimpleError } from '../../../common/errors.ts';
import { type OAuthConfig, sendOAuthRequest } from '../oauth.ts';
import type { Change, Folder, Mailbox, Summary } from './index.ts';

export const id = 'gmail';
export const mx = /\.google(mail)?\.com$/i;

export const getConfig = (address?: string): OAuthConfig => ({
    authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    scope: 'https://www.googleapis.com/auth/gmail.modify',
    clientId: process.env.GOOGLE_CLIENT_ID!,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    params: {
        access_type: 'offline',
        ...address
            ? {
                prompt: 'consent',
                login_hint: address,
            }
            : { prompt: 'select_account consent' },
    },
});

export const getAddress = (accessToken: string) => Effect.map(
    sendRequest(accessToken, '/profile', ProfileResponse),
    profile => profile.emailAddress
);

const ProfileResponse = Schema.Struct({
    emailAddress: Schema.String,
    historyId: Schema.String
});

const sendRequest = <A>(
    accessToken: string,
    path: string,
    responseSchema: Schema.Codec<A, any>,
    body?: object,
    method: 'GET' | 'POST' | 'PUT' = body ? 'POST' : 'GET'
) => sendOAuthRequest(
    HttpClientRequest.make(method)('https://gmail.googleapis.com/gmail/v1/users/me' + path).pipe(
        HttpClientRequest.bearerToken(accessToken),
        body ? HttpClientRequest.bodyJsonUnsafe(body) : identity
    ),
    responseSchema
);

const _Changed = Schema.optionalKey(Schema.Array(Schema.Struct({
    message: Schema.Struct({
        id: Schema.String,
    }),
    labelIds: Schema.optionalKey(Schema.Array(Schema.String)),
})));

const HistoryResponse = Schema.Struct({
    historyId: Schema.String,
    history: Schema.optionalKey(Schema.Array(Schema.Struct({
        messagesAdded: _Changed,
        messagesDeleted: _Changed,
        labelsAdded: _Changed,
        labelsRemoved: _Changed,
    }))),
    nextPageToken: Schema.optionalKey(Schema.String),
});

export const getMailbox = (accessToken: string): Mailbox => {

    const getDraftId = (messageId: string) => Effect.flatMap(
        sendRequest(accessToken, '/drafts?maxResults=500', DraftsResponse),
        ({ drafts = [] }) => {
            const draft = drafts.find(draft => draft.message.id === messageId);
            if (draft) return Effect.succeed(draft.id);
            return Effect.fail(new SimpleError({ message: `Draft for message ${messageId} not found` }));
        }
    );

    const mailbox: Mailbox = {

        getChanges: since => Effect.gen(function* () {

            if (!since)
                return { marker: (yield* sendRequest(accessToken, '/profile', ProfileResponse)).historyId };

            const changes = new Map<string, Change>();
            const addChange = (id: string, { folders, ...change }: Partial<Change>) => {
                const previous = changes.get(id);
                changes.set(id, { ...previous, ...change, id, folders: { ...previous?.folders, ...folders } });
            };
            const labelsToChange = (labelIds: readonly string[], isAdded: boolean) => ({
                ...labelIds.includes('UNREAD') && { read: !isAdded },
                folders: Object.fromEntries(labelIds.map(id => [id, isAdded]))
            });
            let marker: string | undefined;
            let pageToken: string | undefined;
            do {
                const params = new URLSearchParams({
                    startHistoryId: since,
                    maxResults: '500',
                    ...pageToken && { pageToken },
                });

                const page = yield* sendRequest(accessToken, `/history?${params}`, HistoryResponse);
                for (const { messagesAdded = [], messagesDeleted = [], labelsAdded = [], labelsRemoved = [] } of page.history ?? []) {
                    for (const { message } of messagesAdded) addChange(message.id, {});
                    for (const { message, labelIds = [] } of labelsAdded) addChange(message.id, labelsToChange(labelIds, true));
                    for (const { message, labelIds = [] } of labelsRemoved) addChange(message.id, labelsToChange(labelIds, false));
                    for (const { message } of messagesDeleted) addChange(message.id, { deleted: true });
                }

                marker ??= page.historyId;
                pageToken = page.nextPageToken;

            } while (pageToken);

            return {
                changes: [...changes.values()],
                marker
            };
        }).pipe(
            Effect.catchIf(
                error => !!since && error._tag === 'HttpClientError' && error.response?.status === 404,
                () => mailbox.getChanges()
            )
        ),

        getFolders: Effect.map(
            sendRequest(accessToken, '/labels', LabelsResponse),
            ({ labels }) => [
                ...systemFolders,
                ...labels.filter(label => label.type === 'user').map(({ id, name }) => ({ id, name }))
            ]
        ),

        getMessages: ({ folder, query, before, cursor, full, getSavedIds }) => Effect.gen(function* () {
            const search = [query, before && `before:${Math.ceil(before.getTime() / 1000) + 1}`].filter(Boolean).join(' ');
            const params = new URLSearchParams({
                maxResults: '25',
                includeSpamTrash: String(folder === 'SPAM' || folder === 'TRASH'),
                ...folder && { labelIds: folder },
                ...search && { q: search },
                ...cursor && { pageToken: cursor },
            });
            const { messages = [], nextPageToken } = yield* sendRequest(accessToken, `/messages?${params}`, MessagesResponse);
            const ids = messages.map(({ id }) => id);
            const savedIds = yield* getSavedIds(ids);
            return {
                ids,
                messages: yield* Effect.forEach(
                    ids.filter(id => !savedIds.includes(id)),
                    id => full ? mailbox.getMessage(id) : Effect.map(
                        sendRequest(accessToken, `/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`, GmailMessage),
                        toSummary
                    ),
                    { concurrency: 'unbounded' }
                ),
                ...nextPageToken && { cursor: nextPageToken },
            };
        }),

        getMessage: id => Effect.map(
            sendRequest(accessToken, `/messages/${id}`, GmailMessage),
            message => {
                const parts = flattenParts(message.payload);

                const getContent = (contentType: string) => Buffer.from(parts.find(part => part.mimeType === contentType)?.body?.data ?? '', 'base64url').toString();
                let content = getContent('text/html');
                if (!content) {
                    content += `<div style="white-space: pre-wrap">`;
                    content += getContent('text/plain')
                        .replace(/&/g, '&amp;')
                        .replace(/</g, '&lt;')
                    ;
                    content += `</div>`;
                }

                return {
                    ...toSummary(message),
                    to: addressesStrToArray(getHeaderValue(message, 'To') || ''),
                    cc: addressesStrToArray(getHeaderValue(message, 'Cc') || ''),
                    body: content,
                };
            }
        ),

        updateMessage: (id, { read, folder }) =>
            sendRequest(
                accessToken,
                `/messages/${id}/modify`,
                Schema.Unknown,
                {
                    addLabelIds: [
                        ...read === false ? ['UNREAD'] : [],
                        ...folder ? [folder] : []
                    ],
                    removeLabelIds: [
                        ...read ? ['UNREAD'] : [],
                        ...folder ? ['INBOX', 'SPAM', 'TRASH'].filter(id => id !== folder) : [],
                    ],
                }
            ).pipe(Effect.asVoid)
        ,

        saveDraft: ({ id, replyTo, to, cc = [], subject, body }) => Effect.gen(function* () {
            const source = replyTo ?? id;
            const original = source && (yield* sendRequest(accessToken, `/messages/${source}?format=metadata`, GmailMessage));
            const parent = original && getHeaderValue(original, replyTo ? 'Message-ID' : 'In-Reply-To');
            const raw = [
                ...to.length ? [`To: ${to.map(encodeAddress).join(',\r\n ')}`] : [],
                ...cc.length ? [`Cc: ${cc.map(encodeAddress).join(',\r\n ')}`] : [],
                `Subject: ${encodeWords(subject)}`,
                ...parent
                    ? [
                        `In-Reply-To: ${parent}`,
                        `References: ${getHeaderValue(original, 'References')}${replyTo ? ` ${parent}` : ''}`
                    ]
                    : []
                ,
                'MIME-Version: 1.0',
                'Content-Type: text/html; charset=utf-8',
                'Content-Transfer-Encoding: base64',
                '',
                Buffer.from(body).toString('base64').replace(/.{76}/g, '$&\r\n')
            ].join('\r\n');
            const message = {
                raw: Buffer.from(raw).toString('base64url'),
                ...parent && { threadId: original.threadId },
            };
            const draft = yield* id
                ? sendRequest(accessToken, `/drafts/${yield* getDraftId(id)}`, Draft, { message }, 'PUT')
                : sendRequest(accessToken, '/drafts', Draft, { message });

            return draft.message.id;
        }),

        sendDraft: id =>
            Effect.flatMap(
                getDraftId(id),
                id => sendRequest(accessToken, '/drafts/send', Schema.Unknown, { id })
            ).pipe(Effect.asVoid)
        ,
    };

    return mailbox;
};

const LabelsResponse = Schema.Struct({ labels: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String, type: Schema.optionalKey(Schema.String) })) });

const systemFolders: Folder[] = [
    { id: 'INBOX', name: 'Inbox' },
    { id: 'DRAFT', name: 'Drafts' },
    { id: 'SENT', name: 'Sent' },
    { id: 'SPAM', name: 'Spam' },
    { id: 'TRASH', name: 'Trash' }
];

const MessagesResponse = Schema.Struct({ messages: Schema.optionalKey(Schema.Array(Schema.Struct({ id: Schema.String }))), nextPageToken: Schema.optionalKey(Schema.String) });
const Draft = Schema.Struct({ id: Schema.String, message: Schema.Struct({ id: Schema.String }) });
const DraftsResponse = Schema.Struct({ drafts: Schema.optionalKey(Schema.Array(Draft)) });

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

//  TODO: review signature
const getHeaderValue = (message: GmailMessage, name: string) =>
    message.payload.headers?.find(header => header.name.toLowerCase() === name.toLowerCase())?.value;

// TODO: review signature
const addressesStrToArray = (str: string) => (str.match(/("[^"]*"|[^,])+/g) ?? []).map(address => address.trim());

// TODO: review signature
const flattenParts = (part: Part): Part[] => part.filename ? [] : [part, ...(part.parts ?? []).flatMap(flattenParts)];

const entities: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };

// TODO: review signature
const toSummary = (message: GmailMessage): Summary => ({
    id: message.id,
    from: getHeaderValue(message, 'From'),
    subject: getHeaderValue(message, 'Subject'),
    snippet: message.snippet.replace(/&(amp|lt|gt|quot|#39);/g, entity => entities[entity]),
    date: new Date(Number(message.internalDate)),
    read: !message.labelIds?.includes('UNREAD'),
});

// TODO: review signature
const encodeWords = (text: string) => (text.match(/.{1,10}/gsu) ?? []).map(word => `=?utf-8?B?${Buffer.from(word).toString('base64')}?=`).join('\r\n ');

// TODO: review signature
const encodeAddress = (address: string) => address.replace(/^\s*"?(.*?)"?\s*(<[^<>]+>)\s*$/s, (_, name, email) => `${encodeWords(name)} ${email}`);

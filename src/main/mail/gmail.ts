import type { OAuthConfig } from '../oauth.ts';
import type { Draft, Folder, MailProvider, Message, Summary } from '../../shared/provider.ts';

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

export const addressOf = (profile: { emailAddress: string }) => profile.emailAddress;
export const profileUrl = `${api}/profile`;

const systemFolders: Folder[] = [
    { id: 'INBOX', name: 'Inbox' },
    { id: 'DRAFT', name: 'Drafts' },
    { id: 'SENT', name: 'Sent' },
    { id: 'SPAM', name: 'Spam' },
    { id: 'TRASH', name: 'Trash' }
];

export class GmailProvider implements MailProvider {
    #accessToken: () => Promise<string>;

    constructor(accessToken: () => Promise<string>) {
        this.#accessToken = accessToken;
    }

    async #request(path: string, body?: object, method = body ? 'POST' : 'GET') {
        const response = await fetch(api + path, {
            method,
            headers: { Authorization: `Bearer ${await this.#accessToken()}`, 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
        const json = await response.json();
        if (!response.ok) throw new Error(json.error.message);
        return json;
    }

    async getFolders() {
        const { labels } = await this.#request('/labels');
        return [...systemFolders, ...labels.filter((label: any) => label.type === 'user').map(({ id, name }: Folder) => ({ id, name }))];
    }

    async getMessages({ folder, query, cursor }: { folder?: string, query?: string, cursor?: string }) {
        const { messages = [], nextPageToken } = await this.#request(`/messages?${new URLSearchParams({
            maxResults: '25', // each one takes its own request below
            includeSpamTrash: String(folder === 'SPAM' || folder === 'TRASH'),
            ...folder && { labelIds: folder },
            ...query && { q: query },
            ...cursor && { pageToken: cursor }
        })}`);
        return {
            messages: await Promise.all(messages.map(async ({ id }: { id: string }) =>
                toSummary(await this.#request(`/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`)))) as Summary[],
            cursor: nextPageToken as string | undefined
        };
    }

    async getMessage(id: string): Promise<Message> {
        const message = await this.#request(`/messages/${id}`);
        const parts = bodyParts(message.payload);
        const content = (type: string) => Buffer.from(parts.find(part => part.mimeType === type)?.body.data ?? '', 'base64url').toString();
        return {
            ...toSummary(message),
            to: addresses(header(message, 'To')),
            cc: addresses(header(message, 'Cc')),
            html: content('text/html') || `<div style="white-space: pre-wrap">${content('text/plain').replace(/&/g, '&amp;').replace(/</g, '&lt;')}</div>`
        };
    }

    // Labels stay on when moving, since a message can have several and the one being viewed isn't known here
    async updateMessage(id: string, { read, folder }: { read?: boolean, folder?: string }) {
        await this.#request(`/messages/${id}/modify`, {
            addLabelIds: [...read === false ? ['UNREAD'] : [], ...folder ? [folder] : []],
            removeLabelIds: [...read ? ['UNREAD'] : [], ...folder ? ['INBOX', 'SPAM', 'TRASH'].filter(id => id !== folder) : []]
        });
    }

    // Returns a new id on every save, because Gmail replaces the draft's message
    async saveDraft({ id, replyTo, to, cc = [], subject, html }: Draft) {
        // A saved reply keeps its thread even when replyTo is no longer known
        const source = replyTo ?? id;
        const original = source && await this.#request(`/messages/${source}?format=metadata`);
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
        const draft = id ? await this.#request(`/drafts/${await this.#draftId(id)}`, { message }, 'PUT') : await this.#request('/drafts', { message });
        return draft.message.id as string;
    }

    async sendDraft(id: string) {
        await this.#request('/drafts/send', { id: await this.#draftId(id) });
    }

    // Gmail gives drafts a second id. Hush only uses message ids, so drafts opened from the Drafts folder work too
    async #draftId(messageId: string): Promise<string> {
        const { drafts = [] } = await this.#request('/drafts?maxResults=500');
        const draft = drafts.find((draft: any) => draft.message.id === messageId);
        if (!draft) throw new Error('Draft not found');
        return draft.id;
    }
}

const header = (message: any, name: string): string =>
    message.payload.headers?.find((header: any) => header.name.toLowerCase() === name.toLowerCase())?.value ?? '';

// Splits on commas, except inside quoted names
const addresses = (list: string) => (list.match(/("[^"]*"|[^,])+/g) ?? []).map(address => address.trim());

// Parts with a filename are attachments
const bodyParts = (part: any): any[] => part.filename ? [] : [part, ...(part.parts ?? []).flatMap(bodyParts)];

const entities: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };

const toSummary = (message: any): Summary => ({
    id: message.id,
    from: header(message, 'From'),
    subject: header(message, 'Subject'),
    snippet: message.snippet.replace(/&(amp|lt|gt|quot|#39);/g, (entity: string) => entities[entity]),
    date: new Date(Number(message.internalDate)),
    read: !message.labelIds?.includes('UNREAD')
});

// Headers are ASCII only, in encoded words of at most 75 characters
const encodeWords = (text: string) => (text.match(/.{1,10}/gsu) ?? []).map(word => `=?utf-8?B?${Buffer.from(word).toString('base64')}?=`).join('\r\n ');

const encodeAddress = (address: string) => address.replace(/^\s*"?(.*?)"?\s*(<[^<>]+>)\s*$/s, (_, name, email) => `${encodeWords(name)} ${email}`);

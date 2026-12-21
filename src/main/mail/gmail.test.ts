import { Effect } from 'effect';
import { beforeEach, expect, test, vi } from 'vitest';
import { httpLayer } from '../http.ts';
import { createMailProvider, getChanges } from './gmail.ts';
import * as outlook from './outlook.ts';

const base64 = (text: string) => Buffer.from(text).toString('base64url');
const gmail = createMailProvider(Effect.succeed('token'));
const run = <A, E>(effect: Effect.Effect<A, E, any>) => Effect.runPromise(Effect.provide(effect, httpLayer) as Effect.Effect<A, E>);
const calls: { method: string, path: string, body?: any }[] = [];
let replies: Record<string, object>, failures: number[];

vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const { pathname, search } = new URL(url), path = pathname.replace('/gmail/v1/users/me', '');
    calls.push({ method: init.method!, path: path + search, body: init.body && JSON.parse(init.body as string) });
    const status = failures.shift();
    if (status) return Response.json({ error: { message: 'No' } }, { status });
    return Response.json(replies[`${init.method} ${path}`]);
});

const message = (headers: Record<string, string>, payload: object = {}) => ({
    id: 'm1', threadId: 't1', labelIds: ['INBOX', 'UNREAD'], snippet: 'Tom &amp; Jerry', internalDate: '1700000000000',
    payload: { headers: Object.entries(headers).map(([name, value]) => ({ name, value })), ...payload }
});

function sent() {
    const [head, body] = Buffer.from(calls.at(-1)!.body.message.raw, 'base64url').toString().split('\r\n\r\n');
    return {
        head: head.replace(/\r\n (?==\?)/g, '').replace(/=\?utf-8\?B\?(.*?)\?=/g, (_, word) => Buffer.from(word, 'base64').toString()).split('\r\n'),
        body: Buffer.from(body, 'base64').toString()
    };
}

beforeEach(() => {
    calls.length = 0;
    replies = {};
    failures = [];
});

test('reads an email', async () => {
    replies['GET /messages/m1'] = message({ From: 'Ann <ann@a.com>', subject: 'Hi', To: '"Doe, Jo" <jo@b.com>, al@c.com' }, {
        mimeType: 'multipart/mixed',
        parts: [
            { mimeType: 'text/html', filename: 'attached.html', body: { data: base64('attachment') } },
            { mimeType: 'multipart/alternative', filename: '', parts: [
                { mimeType: 'text/plain', filename: '', body: { data: base64('plain') } },
                { mimeType: 'text/html', filename: '', body: { data: base64('<p>é</p>') } }
            ] }
        ]
    });
    expect(await run(gmail.getMessage('m1'))).toEqual({
        id: 'm1', from: 'Ann <ann@a.com>', subject: 'Hi', snippet: 'Tom & Jerry', date: new Date(1700000000000), read: false,
        to: ['"Doe, Jo" <jo@b.com>', 'al@c.com'], cc: [], html: '<p>é</p>'
    });
});

test('escapes plain text emails', async () => {
    replies['GET /messages/m1'] = message({}, { mimeType: 'text/plain', body: { data: base64('1 < 2 & <script>') } });
    expect((await run(gmail.getMessage('m1'))).html).toContain('1 &lt; 2 &amp; &lt;script>');
});

test('lists a page of emails in order', async () => {
    replies['GET /messages'] = { messages: [{ id: 'm2' }, { id: 'm1' }], nextPageToken: 'next' };
    replies['GET /messages/m1'] = message({});
    replies['GET /messages/m2'] = { ...message({}), id: 'm2' };
    const page = await run(gmail.getMessages({ folder: 'INBOX', cursor: 'here' }));
    expect([page.messages.map(({ id }) => id), page.cursor]).toEqual([['m2', 'm1'], 'next']);
    expect(calls[0].path).toContain('labelIds=INBOX&pageToken=here');
});

test('lists an empty folder', async () => {
    replies['GET /messages'] = { resultSizeEstimate: 0 };
    expect((await run(gmail.getMessages({ folder: 'SPAM' }))).messages).toEqual([]);
});

test('saves a new draft', async () => {
    replies['POST /drafts'] = { id: 'd1', message: { id: 'm9' } };
    const html = `<p>${'é'.repeat(200)}</p>`, subject = 'Déjà vu, a subject longer than one word 🎉🎉';
    expect(await run(gmail.saveDraft({ to: ['"Zoé, B" <z@b.com>', 'a@b.com'], subject, html }))).toBe('m9');
    const { head, body } = sent();
    expect(head.slice(0, 3)).toEqual(['To: Zoé, B <z@b.com>,', ' a@b.com', `Subject: ${subject}`]);
    expect(body).toBe(html);
    expect(calls.at(-1)!.body.message).not.toHaveProperty('threadId');
});

test('keeps a reply in its thread', async () => {
    replies['GET /messages/m1'] = message({ 'Message-ID': '<2@a>', References: '<1@a>' });
    replies['POST /drafts'] = { id: 'd1', message: { id: 'm9' } };
    await run(gmail.saveDraft({ replyTo: 'm1', to: [], subject: 'Re: Hi', html: '' }));
    expect(sent().head).toEqual(expect.arrayContaining(['In-Reply-To: <2@a>', 'References: <1@a> <2@a>']));
    expect(calls.at(-1)!.body.message.threadId).toBe('t1');
});

test('updates a saved reply without leaving its thread', async () => {
    replies['GET /messages/m1'] = message({ 'In-Reply-To': '<2@a>', References: '<1@a> <2@a>' });
    replies['GET /drafts'] = { drafts: [{ id: 'd0', message: { id: 'm0' } }, { id: 'd1', message: { id: 'm1' } }] };
    replies['PUT /drafts/d1'] = { id: 'd1', message: { id: 'm2' } };
    expect(await run(gmail.saveDraft({ id: 'm1', to: [], subject: 'Re: Hi', html: '' }))).toBe('m2');
    expect(sent().head).toContain('References: <1@a> <2@a>');
});

test('sends the right draft, or none', async () => {
    replies['GET /drafts'] = { drafts: [{ id: 'd0', message: { id: 'm0' } }, { id: 'd1', message: { id: 'm1' } }] };
    replies['POST /drafts/send'] = {};
    await run(gmail.sendDraft('m1'));
    expect(calls.at(-1)!.body).toEqual({ id: 'd1' });
    calls.length = 0;
    await expect(run(gmail.sendDraft('gone'))).rejects.toThrow('Draft not found');
    expect(calls.map(({ method }) => method)).toEqual(['GET']);
});

test('moves an email and marks it read', async () => {
    replies['POST /messages/m1/modify'] = {};
    await run(gmail.updateMessage('m1', { read: true, folder: 'TRASH' }));
    expect(calls[0].body).toEqual({ addLabelIds: ['TRASH'], removeLabelIds: ['UNREAD', 'INBOX', 'SPAM'] });
});

test('retries reading, but never sending', async () => {
    replies['GET /drafts'] = { drafts: [{ id: 'd1', message: { id: 'm1' } }] };
    failures = [503, 0, 503];
    expect((await run(Effect.flip(gmail.sendDraft('m1'))))._tag).toBe('BusyError');
    expect(calls.map(({ method }) => method)).toEqual(['GET', 'GET', 'POST']);
});

test('lists what changed, and starts over when the marker is too old', async () => {
    const token = Effect.succeed('token');
    replies['GET /profile'] = { emailAddress: 'a@b.com', historyId: '9' };
    replies['GET /history'] = { historyId: '7', history: [{ messagesAdded: [{ message: { id: 'm1' } }] }, { labelsRemoved: [{ message: { id: 'm1' } }], messagesDeleted: [{ message: { id: 'm2' } }] }] };
    expect(await run(getChanges(token))).toEqual({ marker: '9' });
    expect(await run(getChanges(token, '5'))).toEqual({ ids: ['m1', 'm2'], marker: '7' });
    replies['GET /history'] = { historyId: '7' };
    expect(await run(getChanges(token, '7'))).toEqual({ ids: [], marker: '7' });
    failures = [404];
    expect(await run(getChanges(token, '1'))).toEqual({ marker: '9' });
});

test('lists what changed in Outlook, and starts over when the marker is too old', async () => {
    const token = Effect.succeed('token'), start = '/v1.0/me/mailFolders/inbox/messages/delta', next = 'https://graph.microsoft.com/next', marker = 'https://graph.microsoft.com/marker';
    replies[`GET ${start}`] = { value: [{ id: 'm0' }], '@odata.deltaLink': marker };
    replies['GET /marker'] = { value: [{ id: 'm1', isRead: true }], '@odata.nextLink': next };
    replies['GET /next'] = { value: [{ id: 'm2', '@removed': { reason: 'deleted' } }], '@odata.deltaLink': marker };
    expect(await run(outlook.getChanges(token))).toEqual({ marker });
    expect(await run(outlook.getChanges(token, marker))).toEqual({ ids: ['m1', 'm2'], marker });
    failures = [410];
    expect(await run(outlook.getChanges(token, marker))).toEqual({ marker });
});

test('tells an expired sign-in apart', async () => {
    failures = [401];
    expect((await run(Effect.flip(gmail.getMessage('m1'))))._tag).toBe('SignInRequiredError');
});

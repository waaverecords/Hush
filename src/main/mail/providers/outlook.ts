import { Effect, Schema } from 'effect';
import { HttpClientRequest } from 'effect/http';
import { type OAuthConfig, sendOAuthRequest } from '../oauth.ts';
import type { Change, Mailbox } from './index.ts';

export const id = 'outlook';

export const mx = /\.(outlook\.com|mx\.microsoft)$/i;

export const getConfig = (address?: string): OAuthConfig => ({
    authUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
    tokenUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
    scope: 'offline_access User.Read Mail.ReadWrite Mail.Send',
    clientId: process.env.MICROSOFT_CLIENT_ID!,
    params: address ? { login_hint: address } : { prompt: 'select_account' }
});

const request = <A>(accessToken: string, reply: Schema.Codec<A, any>, url: string) =>
    sendOAuthRequest(HttpClientRequest.get(url).pipe(HttpClientRequest.bearerToken(accessToken)), reply);

export const getAddress = (accessToken: string) =>
    request(accessToken, Profile, 'https://graph.microsoft.com/v1.0/me').pipe(Effect.map(profile => profile.mail ?? profile.userPrincipalName));

export const getMailbox = (accessToken: string): Mailbox => {
    const mailbox: Mailbox = {
        getChanges: since => Effect.gen(function* () {
            const changes = new Map<string, Change>();
            let link = since ?? `https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages/delta?${new URLSearchParams({
                $select: 'isRead',
                $filter: `receivedDateTime ge ${new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()}`
            })}`;
            while (true) {
                const page: typeof Delta.Type = yield* request(accessToken, Delta, link);
                for (const { id, isRead, '@removed': removed } of page.value) changes.set(id, { id, read: isRead, folders: { INBOX: !removed } });
                if ('@odata.deltaLink' in page) return { ...since && { changes: [...changes.values()] }, marker: page['@odata.deltaLink'] };
                link = page['@odata.nextLink'];
            }
        }).pipe(Effect.catchIf(
            error => !!since && error._tag === 'HttpClientError' && [400, 404, 410].includes(error.response?.status ?? 0),
            () => mailbox.getChanges()
        )),
        get getFolders(): Mailbox['getFolders'] { throw 'Not implemented'; },
        getMessages: () => { throw 'Not implemented'; },
        getMessage: () => { throw 'Not implemented'; },
        updateMessage: () => { throw 'Not implemented'; },
        saveDraft: () => { throw 'Not implemented'; },
        sendDraft: () => { throw 'Not implemented'; }
    };
    return mailbox;
};

const Emails = Schema.Array(Schema.Struct({
    id: Schema.String,
    isRead: Schema.optionalKey(Schema.Boolean),
    '@removed': Schema.optionalKey(Schema.Unknown)
}));
const Delta = Schema.Union([Schema.Struct({ value: Emails, '@odata.deltaLink': Schema.String }), Schema.Struct({ value: Emails, '@odata.nextLink': Schema.String })]);
const Profile = Schema.Struct({ mail: Schema.NullOr(Schema.String), userPrincipalName: Schema.String });

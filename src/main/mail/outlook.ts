import { Effect, Schema } from 'effect';
import { type HttpClient, HttpClientRequest } from 'effect/http';
import type { HushError } from '../../shared/errors.ts';
import { toHushError } from '../errors.ts';
import { type OAuthConfig, executeProvider } from './provider-api.ts';
import type { Changes } from './provider.ts';

export const mx = /\.(outlook\.com|mx\.microsoft)$/i;

export const config = (address?: string): OAuthConfig => ({
    authUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
    tokenUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
    scope: 'offline_access User.Read Mail.ReadWrite Mail.Send',
    clientId: process.env.MICROSOFT_CLIENT_ID!,
    params: address ? { login_hint: address } : { prompt: 'select_account' }
});

const request = <A>(accessToken: Effect.Effect<string, HushError>, reply: Schema.Codec<A, any>, url: string) =>
    Effect.flatMap(accessToken, token => executeProvider(HttpClientRequest.get(url).pipe(HttpClientRequest.bearerToken(token)), reply)).pipe(Effect.mapError(toHushError));

export const getAddress = (accessToken: string) =>
    request(Effect.succeed(accessToken), Profile, 'https://graph.microsoft.com/v1.0/me').pipe(Effect.map(profile => profile.mail ?? profile.userPrincipalName));

export const getChanges = (accessToken: Effect.Effect<string, HushError>, since?: string): Effect.Effect<Changes, HushError, HttpClient.HttpClient> => Effect.gen(function* () {
    const ids = new Set<string>();
    let link = since ?? `https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages/delta?${new URLSearchParams({
        $select: 'isRead',
        $filter: `receivedDateTime ge ${new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()}`
    })}`;
    while (true) {
        const page: typeof Delta.Type = yield* request(accessToken, Delta, link);
        for (const { id } of page.value) ids.add(id);
        if ('@odata.deltaLink' in page) return { ...since && { ids: [...ids] }, marker: page['@odata.deltaLink'] };
        link = page['@odata.nextLink'];
    }
}).pipe(Effect.catchIf(error => !!since && error._tag === 'GenericError' && [400, 404, 410].includes(error.status!), () => getChanges(accessToken)));

const Emails = Schema.Array(Schema.Struct({ id: Schema.String }));
const Delta = Schema.Union([Schema.Struct({ value: Emails, '@odata.deltaLink': Schema.String }), Schema.Struct({ value: Emails, '@odata.nextLink': Schema.String })]);
const Profile = Schema.Struct({ mail: Schema.NullOr(Schema.String), userPrincipalName: Schema.String });

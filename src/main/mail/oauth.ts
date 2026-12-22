import { createHash, randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Effect, Schema } from 'effect';
import { HttpClientRequest } from 'effect/http';
import { shell } from 'electron';
import { sendRequest } from '../http.ts';
import { SignInRequiredError, SimpleError } from '../../common/errors.ts';

export const sendOAuthRequest = <A>(
    request: HttpClientRequest.HttpClientRequest,
    responseSchema: Schema.Codec<A, any>
) =>
    sendRequest(request, responseSchema).pipe(
        Effect.catch(Effect.fn(function* (error) {
            if (error._tag !== 'HttpClientError' || error.reason._tag !== 'StatusCodeError') 
                return yield* error;
            
            const { response } = error.reason;
            const { error: _error, error_description: errorDescription } = yield* response.text.pipe(
                Effect.flatMap(Schema.decodeUnknownEffect(Schema.fromJsonString(ResponseError))),
                Effect.orElseSucceed((): typeof ResponseError.Type => ({ error: error.message }))
            );

            // TODO: **API 401** means the cached access token is bad.
            // Throw it away, get a new one and retry once.
            // If the refresh then fails with `invalid_grant`, step 1 raises `SignInRequiredError` anyway.
            if (response.status === 401 || _error === 'invalid_grant')
                return yield* new SignInRequiredError({
                    message: errorDescription || (typeof _error === 'string' ? _error : _error.message)
                });

            return yield* error;
    }))
);

const ResponseError = Schema.Struct({
    error: Schema.Union([Schema.String, Schema.Struct({ message: Schema.String })]),
    error_description: Schema.optionalKey(Schema.String),
});

export const sendTokenRequest = (
    config: OAuthConfig,
    body: Record<string, string>
) =>
    sendOAuthRequest(
        HttpClientRequest.post(config.tokenUrl).pipe(
            HttpClientRequest.bodyUrlParams({
                client_id: config.clientId,
                client_secret: config.clientSecret,
                ...body
            })
        ),
        TokenResponse
    ).pipe(Effect.map(response => ({
        accessToken: response.access_token,
        refreshToken: response.refresh_token ?? body.refresh_token,
        expiresIn: response.expires_in,
    })));

export interface OAuthConfig {
    authUrl: string;
    tokenUrl: string;
    scope: string;
    clientId: string;
    clientSecret?: string;
    params?: Record<string, string>;
}

const TokenResponse = Schema.Struct({
    access_token: Schema.String,
    refresh_token: Schema.optionalKey(Schema.String),
    expires_in: Schema.Number
});

export const authorize = (config: OAuthConfig) => Effect.gen(function* () {
    const state = randomBytes(32).toString('base64url');
    const verifier = randomBytes(32).toString('base64url');

    const server = yield* Effect.acquireRelease(openServer, server => Effect.sync(() => server.close()));
    const redirectUri = `http://localhost:${(server.address() as AddressInfo).port}`;

    const code = yield* Effect.callback<string, SimpleError>(resume => {
        
        server.on('request', (request, response) => {
            const params = new URL(request.url!, redirectUri).searchParams;

            if (params.get('state') !== state)
                return response.writeHead(404).end();

            response.end('You can close this tab and return to Hush.');

            const code = params.get('code');
            if (code)
                resume(Effect.succeed(code));
            else
                resume(Effect.fail(new SimpleError({ message: params.get('error_description') ?? params.get('error') ?? 'sign-in failed' })))
        });

        shell.openExternal(`${config.authUrl}?${new URLSearchParams({
            client_id: config.clientId,
            redirect_uri: redirectUri,
            response_type: 'code',
            scope: config.scope,
            state,
            code_challenge: createHash('sha256').update(verifier).digest('base64url'),
            code_challenge_method: 'S256',
            ...config.params
        })}`).catch(() => resume(Effect.fail(new SimpleError({ message: "the browser didn't open" }))));

    }).pipe(
        Effect.timeoutOrElse({
            duration: '5 minutes',
            orElse: () => Effect.fail(new SimpleError({ message: 'sign-in timed out' })),
        })
    );

    return yield* sendTokenRequest(config, { grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: verifier });
}).pipe(Effect.scoped);

// TODO: Sign-in can hang if the local server fails to start.
// `openServer` has no `'error'` listener, and the 5-minute timeout only covers waiting for the browser callback.
const openServer = Effect.callback<Server>(resume => {
    const server = createServer().listen(0, 'localhost', () => resume(Effect.succeed(server)));
});
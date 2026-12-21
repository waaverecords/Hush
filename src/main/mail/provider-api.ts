import { Effect, Schema } from 'effect';
import { HttpClientRequest } from 'effect/http';
import { execute } from '../http.ts';

export const executeProvider = <A>(
    request: HttpClientRequest.HttpClientRequest,
    responseSchema: Schema.Codec<A, any>
) =>
    execute(request, responseSchema).pipe(
        Effect.catch(Effect.fn(function* (failure) {
            if (failure._tag !== 'HttpClientError' || failure.reason._tag !== 'StatusCodeError') 
                return yield* failure;
            
            const { response } = failure.reason;
            const { error, error_description: errorDescription } = yield* response.text.pipe(
                Effect.flatMap(Schema.decodeUnknownEffect(Schema.fromJsonString(ResponseError))),
                Effect.orElseSucceed((): typeof ResponseError.Type => ({ error: failure.message }))
            );

            if (response.status === 401 || error === 'invalid_grant')
                return yield* new SignInExpiredError({
                    message: errorDescription || (typeof error === 'string' ? error : error.message)
                });

            return yield* failure;
    }))
);

const ResponseError = Schema.Struct({
    error: Schema.Union([Schema.String, Schema.Struct({ message: Schema.String })]),
    error_description: Schema.optionalKey(Schema.String),
});

export class SignInExpiredError extends Schema.TaggedError<SignInExpiredError>()('SignInExpiredError', { message: Schema.String }) {}

// TODO: review all below
export interface OAuthConfig {
    authUrl: string;
    tokenUrl: string;
    scope: string;
    clientId: string;
    clientSecret?: string;
    params?: Record<string, string>;
}

const TokenResponse = Schema.Struct({ access_token: Schema.String, refresh_token: Schema.optionalKey(Schema.String), expires_in: Schema.Number });

export const requestTokens = (config: OAuthConfig, body: Record<string, string>) =>
    executeProvider(HttpClientRequest.post(config.tokenUrl).pipe(
        HttpClientRequest.bodyUrlParams({ client_id: config.clientId, client_secret: config.clientSecret, ...body })
    ), TokenResponse).pipe(Effect.map(reply => ({ accessToken: reply.access_token, refreshToken: reply.refresh_token ?? body.refresh_token, seconds: reply.expires_in })));

export type Tokens = Effect.Success<ReturnType<typeof requestTokens>>;
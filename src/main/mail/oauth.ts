import { Effect, Schema } from 'effect';
import { HttpClientRequest } from 'effect/http';
import { sendRequest } from '../http.ts';
import { SignInRequiredError } from '../../common/errors.ts';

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

export type Tokens = Effect.Success<ReturnType<typeof sendTokenRequest>>;
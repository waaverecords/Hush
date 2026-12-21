import { Duration, Effect, identity, Layer, Schedule, Schema } from 'effect';
import { FetchHttpClient, HttpClient, HttpClientError, HttpClientResponse, type HttpClientRequest } from 'effect/http';

export const httpLayer = Layer.merge(
    FetchHttpClient.layer,
    Layer.succeed(HttpClient.TracerPropagationEnabled, false)
);

export const sendRequest = <A>(
    request: HttpClientRequest.HttpClientRequest,
    responseSchema: Schema.Codec<A, any>,
    {
        responseFormat = 'json' as keyof typeof formats,
        timeout = '30 seconds' as Duration.Input,
        retry = ['GET', 'HEAD', 'PUT', 'DELETE'].includes(request.method)
    } = {}
) => Effect.gen(function* () {
    const client = (yield* HttpClient.HttpClient).pipe(
        HttpClient.tap(response => response.text),
        HttpClient.timeout(timeout),
        retry 
            ? HttpClient.retryTransient({
                times: 2,
                schedule: Schedule.jittered(Schedule.exponential('1 second')).pipe(Schedule.while(HttpClient.retryAfterAtMost('10 seconds'))),
            })
            : identity,
        HttpClient.filterStatusOk,
    );
    const response = yield* client.execute(request);
    return yield* formats[responseFormat](response, responseSchema);
});

type Format = <A>(response: HttpClientResponse.HttpClientResponse, schema: Schema.Codec<A, any>) =>
    Effect.Effect<A, HttpClientError.HttpClientError | Schema.SchemaError>;

const formats = {
    text: (response, schema) => Effect.flatMap(response.text, Schema.decodeUnknownEffect(schema)),
    json: (response, schema) => Effect.flatMap(response.text, Schema.decodeUnknownEffect(Schema.fromJsonString(schema))),
} satisfies Record<string, Format>;
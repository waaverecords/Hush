import { Effect, Schema } from 'effect';
import { SimpleError } from '../common/errors';
import { exit } from '../common/ipc';
import type { Api } from '../main/ipc';

declare const invoke: (name: string, payload: unknown) => Promise<unknown>;

export const api = new Proxy({}, { get: (_, name: string) => (payload: unknown) =>
    Effect.promise(() => invoke(name, payload)).pipe(
        Effect.flatMap(Schema.decodeUnknownEffect(exit)),
        Effect.flatten,
        Effect.catchDefect(() => Effect.fail(new SimpleError({ message: 'something went wrong in Hush. Its log file has the details' })))
    )
}) as Api;

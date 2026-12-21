import { Effect, Schema } from 'effect';
import { contract, type Hush } from '../shared/contract';
import { GenericError } from '../shared/errors';

declare const invoke: (name: string, payload: unknown) => Promise<unknown>;

export const hush = Object.fromEntries(Object.entries(contract).map(([name, { exit }]) => [name, (payload: unknown) =>
    Effect.promise(() => invoke(name, payload)).pipe(
        Effect.flatMap(Schema.decodeUnknownEffect(exit as Schema.Codec<any>)),
        Effect.flatten,
        Effect.catchDefect(() => Effect.fail(new GenericError({ message: 'something went wrong in Hush. Its log file has the details' })))
    )
])) as unknown as Hush;

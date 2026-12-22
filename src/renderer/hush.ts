import { Effect, Schema } from 'effect';
import { contract, type Hush } from '../common/contract';
import { SimpleError } from '../common/errors';

declare const invoke: (name: string, payload: unknown) => Promise<unknown>;

export const hush = Object.fromEntries(Object.entries(contract).map(([name, { exit }]) => [name, (payload: unknown) =>
    Effect.promise(() => invoke(name, payload)).pipe(
        Effect.flatMap(Schema.decodeUnknownEffect(exit as Schema.Codec<any>)),
        Effect.flatten,
        Effect.catchDefect(() => Effect.fail(new SimpleError({ message: 'something went wrong in Hush. Its log file has the details' })))
    )
])) as unknown as Hush;

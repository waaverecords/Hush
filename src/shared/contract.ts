import { type Effect, Schema } from 'effect';
import { HushError } from './errors.ts';

export const ProviderId = Schema.Literals(['gmail', 'outlook']);
export type ProviderId = typeof ProviderId.Type;

export const Account = Schema.Struct({ address: Schema.String, provider: ProviderId });
export type Account = typeof Account.Type;

export const Summary = Schema.Struct({
    id: Schema.String,
    from: Schema.optional(Schema.String),
    subject: Schema.optional(Schema.String),
    snippet: Schema.String,
    date: Schema.Date,
    read: Schema.Boolean
});
export type Summary = typeof Summary.Type;

export const Message = Schema.Struct({
    ...Summary.fields,
    to: Schema.Array(Schema.String),
    cc: Schema.Array(Schema.String),
    html: Schema.String
});
export type Message = typeof Message.Type;

export const Page = Schema.Struct({ messages: Schema.Array(Summary), cursor: Schema.optionalKey(Schema.String) });
export type Page = typeof Page.Type;

const call = <Payload extends Schema.Top, Success extends Schema.Top>(payload: Payload, success: Success) =>
    ({ payload, exit: Schema.toCodecJson(Schema.Exit(success, HushError, Schema.Defect())), success });

export const contract = {
    accounts: call(Schema.Void, Schema.Array(Account)),
    messages: call(Schema.Struct({ address: Schema.String, cursor: Schema.optional(Schema.String) }), Page),
    message: call(Schema.Struct({ address: Schema.String, id: Schema.String }), Message),
    detect: call(Schema.String, Schema.NullOr(ProviderId)),
    add: call(Schema.Struct({ provider: ProviderId, typed: Schema.optional(Schema.String) }), Schema.NullOr(Account)),
    cancel: call(Schema.Void, Schema.Void)
};

export type Hush = {
    [Name in keyof typeof contract]: (payload: typeof contract[Name]['payload']['Type']) => Effect.Effect<typeof contract[Name]['success']['Type'], HushError>
};

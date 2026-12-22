import { type Effect, Schema } from 'effect';
import { PublicError } from './errors.ts';
import { Account } from '../main/mail/account-service.ts';
import { MailboxProviderId } from '../main/mail/providers/index.ts';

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
    ({ payload, exit: Schema.toCodecJson(Schema.Exit(success, PublicError, Schema.Defect())), success });

export const contract = {
    getAccounts: call(Schema.Void, Schema.Array(Account)),
    getMessages: call(Schema.Struct({ address: Schema.String, cursor: Schema.optional(Schema.String) }), Page),
    getMessage: call(Schema.Struct({ address: Schema.String, id: Schema.String }), Message),
    // TODO: review nomenclature
    detect: call(Schema.String, Schema.NullOr(MailboxProviderId)),
    // TODO: review nomenclature
    add: call(Schema.Struct({ provider: MailboxProviderId, address: Schema.optional(Schema.String) }), Schema.NullOr(Account)),
    // TODO: review nomenclature
    cancel: call(Schema.Void, Schema.Void)
};

export type Hush<E = PublicError> = {
    [Name in keyof typeof contract]: (payload: typeof contract[Name]['payload']['Type']) => Effect.Effect<typeof contract[Name]['success']['Type'], E>
};

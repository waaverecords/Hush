import { Schema } from 'effect';

export class SignInRequiredError extends Schema.TaggedError<SignInRequiredError>()('SignInRequiredError', { message: Schema.String }) {}
export class NetworkError extends Schema.TaggedError<NetworkError>()('NetworkError', { message: Schema.String }) {}
export class SchemaError extends Schema.TaggedError<SchemaError>()('SchemaError', { message: Schema.String }) {}
export class BusyError extends Schema.TaggedError<BusyError>()('BusyError', { message: Schema.String }) {}
export class GenericError extends Schema.TaggedError<GenericError>()('GenericError', { message: Schema.String, status: Schema.optionalKey(Schema.Number) }) {}

export const HushError = Schema.Union([SignInRequiredError, NetworkError, SchemaError, BusyError, GenericError]);
export type HushError = typeof HushError.Type;
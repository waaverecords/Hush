import { Schema } from 'effect';
import type { HttpClientError } from 'effect/http/HttpClientError';

export class SimpleError extends Schema.TaggedError<SimpleError>()('hush/SimpleError', { message: Schema.String }) {}
export class SignInRequiredError extends Schema.TaggedError<SignInRequiredError>()('hush/SignInRequiredError', { message: Schema.String }) {}

export const PublicError = Schema.Union([SimpleError, SignInRequiredError]);
export type PublicError = typeof PublicError.Type;

export type MainError = PublicError | HttpClientError | Schema.SchemaError;
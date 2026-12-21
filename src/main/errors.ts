import { Schema } from 'effect';
import type { HttpClientError } from 'effect/http';
import { BusyError, GenericError, type HushError, NetworkError, SchemaError } from '../shared/errors.ts';

export const fields = { message: Schema.String, cause: Schema.optionalKey(Schema.Defect()) };

export const toHushError = (error: HushError | HttpClientError.HttpClientError | Schema.SchemaError): HushError => {
    const { message } = error;
    if (error._tag === 'SchemaError') return new SchemaError({ message });
    if (error._tag !== 'HttpClientError') return error;
    if (error.reason._tag === 'TransportError') return new NetworkError({ message });
    if (error.reason._tag !== 'StatusCodeError') return new GenericError({ message });
    const { status } = error.reason.response;
    return status === 429 || status >= 500 ? new BusyError({ message }) : new GenericError({ message, status });
};

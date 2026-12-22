import { Schema } from 'effect';
import { PublicError } from './errors.ts';

export const exit = Schema.toCodecJson(Schema.Exit(Schema.Any, PublicError, Schema.Defect()));
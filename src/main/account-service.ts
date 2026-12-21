import { Context, type Effect } from 'effect';
import type { Account } from '../shared/contract.ts';
import type { HushError } from '../shared/errors.ts';

export class AccountService extends Context.Service<AccountService, {
    readonly all: Effect.Effect<readonly Account[], HushError>;
    readonly refreshToken: (address: string) => Effect.Effect<string, HushError>;
    readonly save: (account: Account, refreshToken: string) => Effect.Effect<void, HushError>;
}>()('hush/AccountService') {}

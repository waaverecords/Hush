import type { Handlers } from '../main/accounts.ts';

export type ProviderId = 'gmail' | 'outlook';

type Hush = { [Name in keyof Handlers]: (...args: Parameters<Handlers[Name]>) => Promise<Awaited<ReturnType<Handlers[Name]>>> };

// Calls the handlers in main/accounts.ts, through preload.cjs
export const hush = new Proxy({} as Hush, { get: (_, name) => (...args: unknown[]) => (globalThis as any).invoke(name, ...args) });

// Electron puts its own text in front of errors from the main process
export const errorText = (error: unknown) => (error as Error).message.replace(/^.*?Error: /, '');

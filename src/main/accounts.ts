import { resolveMx } from 'node:dns/promises';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { app, ipcMain, safeStorage } from 'electron';
import type { ProviderId } from '../shared/hush.ts';
import * as gmail from './mail/gmail.ts';
import * as outlook from './mail/outlook.ts';
import type { MailProvider } from '../shared/provider.ts';
import { refresh, signIn, type Tokens } from './oauth.ts';

export interface Account {
    address: string;
    provider: ProviderId;
}

const providers = { gmail, outlook };
const file = join(app.getPath('userData'), 'accounts.json');
const sessions: Record<string, Promise<Tokens>> = {};
let attempt: AbortController | undefined;

function load(): (Account & { refreshToken: string })[] {
    try {
        return JSON.parse(readFileSync(file, 'utf8'));
    } catch (error: any) {
        if (error.code === 'ENOENT') return [];
        throw error;
    }
}

async function renew(address: string) {
    const { provider, refreshToken } = load().find(account => account.address === address)!;
    const { result } = await safeStorage.decryptStringAsync(Buffer.from(refreshToken, 'base64'));
    return refresh(providers[provider].config(), result);
}

// Requests run in parallel, so they share one renewal
async function accessToken(address: string) {
    const session = sessions[address];
    const tokens = await session?.catch(() => undefined);
    if (sessions[address] === session && !(tokens && tokens.expiresAt > Date.now() + 60_000)) sessions[address] = renew(address);
    return (await sessions[address]).accessToken;
}

function mail(address: string): MailProvider {
    if (load().find(account => account.address === address)?.provider !== 'gmail') throw new Error('Hush can only read Gmail for now');
    return new gmail.GmailProvider(() => accessToken(address));
}

// Everything here can be called from the UI, as hush.<name>()
const handlers = {
    messages: (address: string, cursor?: string) => mail(address).getMessages({ folder: 'INBOX', cursor }),

    message: (address: string, id: string) => mail(address).getMessage(id),

    accounts: () => load().map(({ address, provider }) => ({ address, provider })),

    // A domain's public mail records show who hosts its email, custom domains included
    detect: async (domain: string) => {
        const records = await resolveMx(domain).catch(() => []);
        return (Object.keys(providers) as ProviderId[]).find(id => records.some(record => providers[id].mx.test(record.exchange)));
    },

    cancel: () => attempt?.abort(),

    add: async (provider: ProviderId, typed?: string) => {
        attempt?.abort();
        const { signal } = attempt = new AbortController();
        try {
            const { config, profileUrl, addressOf } = providers[provider];
            if (!config().clientId) throw new Error(`the ${provider} client ID is missing from .env`);
            const tokens = await signIn(config(typed), signal);
            const response = await fetch(profileUrl, { headers: { Authorization: `Bearer ${tokens.accessToken}` }, signal });
            const profile = await response.json();
            if (!response.ok) throw new Error(profile.error.message);
            // The account that signed in can differ from the typed address
            const account = { address: addressOf(profile), provider };
            const refreshToken = (await safeStorage.encryptStringAsync(tokens.refreshToken)).toString('base64');
            signal.throwIfAborted();
            writeFileSync(file, JSON.stringify([...load().filter(({ address }) => address !== account.address), { ...account, refreshToken }]));
            sessions[account.address] = Promise.resolve(tokens);
            return account;
        } catch (error) {
            if (!signal.aborted) throw error;
        }
    }
};

export type Handlers = typeof handlers;

for (const [name, handler] of Object.entries(handlers)) ipcMain.handle(name, (_, ...args) => (handler as any)(...args));

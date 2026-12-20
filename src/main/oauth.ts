import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { shell } from 'electron';

export interface OAuthConfig {
    authUrl: string;
    tokenUrl: string;
    scope: string;
    clientId: string;
    clientSecret?: string;
    params?: Record<string, string>;
}

export async function signIn(config: OAuthConfig, signal: AbortSignal) {
    const state = randomBytes(32).toString('base64url');
    const verifier = randomBytes(32).toString('base64url');
    const server = createServer().listen(0, 'localhost');
    await once(server, 'listening');
    const redirectUri = `http://localhost:${(server.address() as AddressInfo).port}`;
    try {
        const code = await new Promise<string>((resolve, reject) => {
            setTimeout(reject, 5 * 60_000, new Error('Sign-in timed out'));
            signal.addEventListener('abort', () => reject(signal.reason));
            server.on('request', (request, response) => {
                const params = new URL(request.url!, redirectUri).searchParams;
                if (params.get('state') !== state) return response.writeHead(404).end();
                response.end('You can close this tab and return to Hush.');
                const code = params.get('code');
                code ? resolve(code) : reject(new Error(params.get('error_description') ?? params.get('error') ?? 'Sign-in failed'));
            });
            shell.openExternal(`${config.authUrl}?${new URLSearchParams({
                client_id: config.clientId,
                redirect_uri: redirectUri,
                response_type: 'code',
                scope: config.scope,
                state,
                code_challenge: createHash('sha256').update(verifier).digest('base64url'),
                code_challenge_method: 'S256',
                ...config.params
            })}`).catch(reject);
        });
        return await requestTokens(config, { grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: verifier });
    } finally {
        server.close();
    }
}

export function refresh(config: OAuthConfig, refreshToken: string) {
    return requestTokens(config, { grant_type: 'refresh_token', refresh_token: refreshToken });
}

export interface Tokens {
    accessToken: string;
    refreshToken: string;
    expiresAt: number;
}

async function requestTokens(config: OAuthConfig, body: Record<string, string>): Promise<Tokens> {
    const response = await fetch(config.tokenUrl, {
        method: 'POST',
        body: new URLSearchParams({ client_id: config.clientId, ...config.clientSecret && { client_secret: config.clientSecret }, ...body })
    });
    const json = await response.json();
    if (!response.ok) throw new Error(json.error_description ?? json.error);
    return {
        accessToken: json.access_token,
        refreshToken: json.refresh_token ?? body.refresh_token,
        expiresAt: Date.now() + json.expires_in * 1000
    };
}

import { createHash, randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Effect } from 'effect';
import { shell } from 'electron';
import { GenericError } from '../shared/errors.ts';
import { type OAuthConfig, requestTokens } from './mail/provider-api.ts';

const listen = Effect.callback<Server>(resume => {
    const server = createServer().listen(0, 'localhost', () => resume(Effect.succeed(server)));
});

export const signIn = (config: OAuthConfig) => Effect.gen(function* () {
    const state = randomBytes(32).toString('base64url');
    const verifier = randomBytes(32).toString('base64url');
    const server = yield* Effect.acquireRelease(listen, server => Effect.sync(() => server.close()));
    const redirectUri = `http://localhost:${(server.address() as AddressInfo).port}`;
    const code = yield* Effect.callback<string, GenericError>(resume => {
        const fail = (message: string) => resume(Effect.fail(new GenericError({ message })));
        server.on('request', (request, response) => {
            const params = new URL(request.url!, redirectUri).searchParams;
            if (params.get('state') !== state) return response.writeHead(404).end();
            response.end('You can close this tab and return to Hush.');
            const code = params.get('code');
            if (code) resume(Effect.succeed(code));
            else fail(params.get('error_description') ?? params.get('error') ?? 'Sign-in failed');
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
        })}`).catch(() => fail("the browser didn't open"));
    }).pipe(Effect.timeoutOrElse({ duration: '5 minutes', orElse: () => Effect.fail(new GenericError({ message: 'sign-in timed out' })) }));
    return yield* requestTokens(config, { grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: verifier });
}).pipe(Effect.scoped);

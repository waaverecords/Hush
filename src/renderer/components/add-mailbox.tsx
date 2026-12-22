import { Effect, Fiber } from 'effect';
import { useEffect, useState } from 'react';
import gmail from '../logos/gmail.svg';
import outlook from '../logos/outlook.svg';
import type { MailboxProviderId } from '../../main/mail/providers';
import { hush } from '../hush';
import { cancelSignIn, showMail, signIn, useStore } from '../store';

const providers: Record<MailboxProviderId, { name: string, company: string, logo: string }> = {
    gmail: { name: 'Gmail', company: 'Google', logo: gmail },
    outlook: { name: 'Outlook', company: 'Microsoft', logo: outlook }
};

export function AddMailbox() {
    const [address, setAddress] = useState('');
    const [detected, setDetected] = useState<{ domain: string, provider: MailboxProviderId | null }>();
    const waiting = useStore(state => state.signingIn), error = useStore(state => state.signInError);
    const domain = address.trim().match(/^[^\s@]+@([^\s@]+\.[^\s@]{2,})$/)?.[1];
    const current = detected?.domain === domain ? detected : undefined, found = current?.provider;
    const submit = (provider: MailboxProviderId) => signIn(provider, domain && address.trim());

    useEffect(() => {
        if (!domain) return;
        const fiber = Effect.runFork(hush.detect(domain).pipe(Effect.delay('300 millis'), Effect.match({
            onSuccess: provider => setDetected({ domain, provider }),
            onFailure: () => setDetected({ domain, provider: null })
        })));
        return () => { Effect.runFork(Fiber.interrupt(fiber)); };
    }, [domain]);

    if (waiting) return <div className="max-w-sm">
        <img src={providers[waiting].logo} alt="" className="mb-4 h-8" />
        <h1 className="mb-2 text-xl font-semibold">Finish signing in with {providers[waiting].company} in your browser</h1>
        <p className="mb-4 text-muted">Hush opens the mailbox as soon as you're done.</p>
        <button onClick={cancelSignIn} className="rounded-md border border-field px-4 py-2 hover:bg-hover">Cancel</button>
    </div>;

    return <form className="max-w-sm" onSubmit={event => { event.preventDefault(); if (found) submit(found); }}>
        <h1 className="mb-4 text-xl font-semibold">Add a mailbox</h1>
        {error && <p role="alert" className="mb-4 font-semibold">Sign-in didn't finish, so nothing was added: {error.message}</p>}
        <label htmlFor="address">Email address</label>
        <div className="relative mt-1 mb-3">
            <input id="address" type="email" autoFocus value={address} onChange={event => setAddress(event.target.value)} placeholder="you@example.com" className="w-full rounded-md border border-field py-2 pr-12 pl-3" />
            {found && <img src={providers[found].logo} alt="" className="absolute top-1/2 right-3 h-5 -translate-y-1/2" />}
        </div>
        <button disabled={!found} className="w-full rounded-md bg-accent px-4 py-2 text-on-accent disabled:bg-selected disabled:text-muted">Continue{found && ` with ${providers[found].company}`}</button>
        <p role="status" className="my-5 text-muted">{current && !found ? `Hush can't tell who runs email for ${domain}. If it's one of these, choose it:` : 'Or choose your provider:'}</p>
        {(Object.keys(providers) as MailboxProviderId[]).map(id =>
            <button key={id} type="button" onClick={() => submit(id)} className="mb-2 flex w-full items-center gap-3 rounded-md border border-field px-3 py-2 hover:bg-hover">
                <span className="grid w-7 place-items-center"><img src={providers[id].logo} alt="" className="h-5" /></span>{providers[id].name}
            </button>
        )}
        <button type="button" onClick={showMail} className="mt-2 py-2 text-muted hover:text-ink">Cancel</button>
    </form>;
}

import { Effect, Fiber } from 'effect';
import { useEffect, useState } from 'react';
import gmail from '../logos/gmail.svg';
import outlook from '../logos/outlook.svg';
import type { MailboxProviderId } from '../../main/mail/providers';
import { api } from '../api';
import { cancelSignIn, showMail, signIn, useStore } from '../store';
import { Button } from '../ui/button';
import { TextField } from '../ui/text-field';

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
        const fiber = Effect.runFork(api.detect(domain).pipe(Effect.delay('300 millis'), Effect.match({
            onSuccess: provider => setDetected({ domain, provider }),
            onFailure: () => setDetected({ domain, provider: null })
        })));
        return () => { Effect.runFork(Fiber.interrupt(fiber)); };
    }, [domain]);

    if (waiting) return <div className="max-w-sm">
        <img src={providers[waiting].logo} alt="" className="mb-4 h-8" />
        <h1 className="mb-2 text-xl font-semibold">Finish signing in with {providers[waiting].company} in your browser</h1>
        <p className="mb-4 text-muted">Hush opens the mailbox as soon as you're done.</p>
        <Button onClick={cancelSignIn}>Cancel</Button>
    </div>;

    return <form className="max-w-sm" onSubmit={event => { event.preventDefault(); if (found) submit(found); }}>
        <h1 className="mb-4 text-xl font-semibold">Add a mailbox</h1>
        {error && <p role="alert" className="mb-4 font-semibold">Sign-in didn't finish, so nothing was added: {error.message}</p>}
        <TextField label="Email address" type="email" autoFocus value={address} onValueChange={setAddress} placeholder="you@example.com">
            {found && <img src={providers[found].logo} alt="" className="absolute top-1/2 right-3 h-5 -translate-y-1/2" />}
        </TextField>
        <Button type="submit" variant="primary" disabled={!found} className="w-full">Continue{found && ` with ${providers[found].company}`}</Button>
        <p role="status" className="my-5 text-muted">{current && !found ? `Hush can't tell who runs email for ${domain}. If it's one of these, choose it:` : 'Or choose your provider:'}</p>
        {(Object.keys(providers) as MailboxProviderId[]).map(id =>
            <Button key={id} onClick={() => submit(id)} className="mb-2 flex w-full items-center gap-3">
                <span className="grid w-7 place-items-center"><img src={providers[id].logo} alt="" className="h-5" /></span>{providers[id].name}
            </Button>
        )}
        <Button variant="ghost" onClick={showMail} className="mt-2">Cancel</Button>
    </form>;
}

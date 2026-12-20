import { useEffect, useState } from 'react';
import { errorText, hush, type ProviderId } from '../../shared/hush';
import gmail from '../logos/gmail.svg';
import outlook from '../logos/outlook.svg';

const providers = {
    gmail: { name: 'Gmail', company: 'Google', logo: gmail },
    outlook: { name: 'Outlook', company: 'Microsoft', logo: outlook }
};

export function AddMailbox({ onAdd, onCancel }: { onAdd: (provider: ProviderId, typed?: string) => Promise<void>, onCancel: () => void }) {
    const [address, setAddress] = useState('');
    const [detected, setDetected] = useState<ProviderId | 'unknown'>();
    const [waiting, setWaiting] = useState<ProviderId>();
    const [error, setError] = useState('');
    const domain = address.trim().match(/^[^\s@]+@([^\s@]+\.[^\s@]{2,})$/)?.[1];
    const found = detected && detected !== 'unknown' ? detected : undefined;

    useEffect(() => {
        setDetected(undefined);
        if (!domain) return;
        let stale = false;
        const timer = setTimeout(async () => {
            const provider = await hush.detect(domain);
            if (!stale) setDetected(provider ?? 'unknown');
        }, 300);
        return () => { stale = true; clearTimeout(timer); };
    }, [domain]);

    async function signIn(provider: ProviderId) {
        setError('');
        setWaiting(provider);
        try {
            await onAdd(provider, domain && address.trim());
        } catch (error) {
            setError(errorText(error));
        }
        setWaiting(undefined);
    }

    if (waiting) return <div className="max-w-sm">
        <img src={providers[waiting].logo} alt="" className="mb-4 h-8" />
        <h1 className="mb-2 text-xl font-semibold">Finish signing in with {providers[waiting].company} in your browser</h1>
        <p className="mb-4 text-muted">Hush opens the mailbox as soon as you're done.</p>
        <button onClick={() => hush.cancel()} className="rounded-md border border-field px-4 py-2 hover:bg-hover">Cancel</button>
    </div>;

    return <form className="max-w-sm" onSubmit={event => { event.preventDefault(); if (found) signIn(found); }}>
        <h1 className="mb-4 text-xl font-semibold">Add a mailbox</h1>
        {error && <p role="alert" className="mb-4 font-semibold">Sign-in didn't finish, so nothing was added: {error}</p>}
        <label htmlFor="address">Email address</label>
        <div className="relative mt-1 mb-3">
            <input id="address" type="email" autoFocus value={address} onChange={event => setAddress(event.target.value)} placeholder="you@example.com" className="w-full rounded-md border border-field py-2 pr-12 pl-3" />
            {found && <img src={providers[found].logo} alt="" className="absolute top-1/2 right-3 h-5 -translate-y-1/2" />}
        </div>
        <button disabled={!found} className="w-full rounded-md bg-accent px-4 py-2 text-on-accent disabled:bg-selected disabled:text-muted">Continue{found && ` with ${providers[found].company}`}</button>
        <p role="status" className="my-5 text-muted">{detected === 'unknown' ? `Hush can't tell who runs email for ${domain}. If it's one of these, choose it:` : 'Or choose your provider:'}</p>
        {(Object.keys(providers) as ProviderId[]).map(id =>
            <button key={id} type="button" onClick={() => signIn(id)} className="mb-2 flex w-full items-center gap-3 rounded-md border border-field px-3 py-2 hover:bg-hover">
                <span className="grid w-7 place-items-center"><img src={providers[id].logo} alt="" className="h-5" /></span>{providers[id].name}
            </button>
        )}
        <button type="button" onClick={onCancel} className="mt-2 py-2 text-muted hover:text-ink">Cancel</button>
    </form>;
}

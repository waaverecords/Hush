import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Account } from '../main/accounts';
import { errorText, hush, type ProviderId } from '../shared/hush';
import { colors, type Email, type Mailbox } from './mailboxes';
import { AddMailbox } from './components/add-mailbox';
import { EmailView } from './components/email-view';
import { Switcher } from './components/switcher';

import.meta.glob('./themes/*.css', { eager: true });

const toMailbox = ({ address }: Account, index: number): Mailbox => ({ name: address, address, color: colors[index % colors.length], emails: [] });

const senderName = (from: string) => from.match(/^"?(.*?)"?\s*</)?.[1] || from;

const formatDate = (date: Date) => date.toLocaleString(undefined, date.toDateString() === new Date().toDateString() ? { timeStyle: 'short' } : { dateStyle: 'medium' });

function App({ accounts }: { accounts: Account[] }) {
    const [mailboxes, setMailboxes] = useState(accounts.map(toMailbox));
    const [mailboxIndex, setMailboxIndex] = useState(0);
    const [emailIndex, setEmailIndex] = useState(0);
    const [view, setView] = useState<'mail' | 'add'>('mail');
    const [listWidth, setListWidth] = useState(Number(localStorage.listWidth) || 288);
    const mailbox: Mailbox | undefined = mailboxes[mailboxIndex], email = mailbox?.emails[emailIndex];

    useEffect(() => accounts.forEach(({ address }) => load(address)), []);

    useEffect(() => {
        if (!mailbox || !email || email.html) return;
        const set = (change: Partial<Email>) => update(mailbox.address, ({ emails }) => ({ emails: emails.map(other => other.id === email.id ? { ...other, ...change } : other) }));
        set({ error: undefined });
        hush.message(mailbox.address, email.id).then(set, error => set({ error: errorText(error) }));
    }, [mailbox?.address, email?.id, !email?.html]);

    function update(address: string, change: (mailbox: Mailbox) => Partial<Mailbox>) {
        setMailboxes(mailboxes => mailboxes.map(mailbox => mailbox.address === address ? { ...mailbox, ...change(mailbox) } : mailbox));
    }

    async function load(address: string, cursor?: string) {
        update(address, () => ({ loading: true, error: undefined }));
        try {
            const page = await hush.messages(address, cursor);
            update(address, ({ emails }) => ({ loading: false, emails: cursor ? [...emails, ...page.messages] : page.messages, cursor: page.cursor }));
        } catch (error) {
            update(address, () => ({ loading: false, error: errorText(error) }));
        }
    }

    function resizeList(width: number) {
        setListWidth(localStorage.listWidth = Math.max(192, width));
    }

    function select(index: number) {
        setMailboxIndex(index);
        setEmailIndex(0);
        setView('mail');
    }

    async function add(provider: ProviderId, typed?: string) {
        const account = await hush.add(provider, typed);
        if (!account) return;
        const existing = mailboxes.findIndex(mailbox => mailbox.address === account.address);
        if (existing < 0) setMailboxes(mailboxes => [...mailboxes, toMailbox(account, mailboxes.length)]);
        load(account.address);
        select(existing < 0 ? mailboxes.length : existing);
    }

    return <div className="flex h-screen flex-col">
        <header className="flex h-12 shrink-0 items-center pr-36 pl-2 [app-region:drag]">
            <Switcher mailboxes={mailboxes} current={mailbox} onSelect={select} onAdd={() => setView('add')} />
        </header>
        <div className="flex min-h-0 flex-1">
            <nav style={{ width: listWidth }} className="max-w-[calc(100%-20rem)] shrink-0 overflow-y-auto border-r border-line">
                {mailbox?.emails.map((email, i) =>
                    <button key={i} onClick={() => { setEmailIndex(i); setView('mail'); }} className={`block w-full px-4 py-3 text-left ${view === 'mail' && i === emailIndex ? 'bg-selected' : 'hover:bg-hover'}`}>
                        <span className="flex justify-between gap-2">
                            <span className={`truncate ${email.read ? '' : 'font-bold'}`}>{senderName(email.from)}</span>
                            <span className="shrink-0 text-sm text-muted">{formatDate(email.date)}</span>
                        </span>
                        <span className="block truncate">{email.subject || '(no subject)'}</span>
                    </button>
                )}
                {mailbox?.error ? <p role="alert" className="px-4 py-3">Emails didn't load: {mailbox.error}</p>
                    : mailbox?.loading ? <p role="status" className="px-4 py-3 text-muted">Loading emails…</p>
                    : !mailbox?.emails.length && <p className="px-4 py-3 text-muted">No emails yet</p>}
                {mailbox && !mailbox.loading && (mailbox.error || mailbox.cursor) && <button onClick={() => load(mailbox.address, mailbox.cursor)} className="w-full px-4 py-3 text-left text-muted hover:bg-hover">{mailbox.error ? 'Try again' : 'Load more'}</button>}
            </nav>
            {/* Capturing the pointer keeps the drag going over the email's iframe */}
            <div role="separator" aria-orientation="vertical" aria-label="Resize email list" onPointerDown={event => event.currentTarget.setPointerCapture(event.pointerId)} onPointerMove={event => event.currentTarget.hasPointerCapture(event.pointerId) && resizeList(event.clientX)} className="z-10 -mr-2 w-2 shrink-0 cursor-col-resize touch-none select-none hover:bg-selected active:bg-selected" />
            <main className="flex min-w-0 flex-col flex-1 overflow-y-auto p-8">
                {view === 'add' ? <AddMailbox onAdd={add} onCancel={() => setView('mail')} /> : email && <EmailView key={email.id} email={email} />}
            </main>
        </div>
    </div>;
}

createRoot(document.body).render(<App accounts={await hush.accounts()} />);

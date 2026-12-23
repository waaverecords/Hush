import { Effect } from 'effect';
import { useEffect, useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { AddMailbox } from './components/add-mailbox';
import { EmailView } from './components/email-view';
import { Problem } from './components/problem';
import { Switcher } from './components/switcher';
import { useSettingLayoutEffect } from './settings';
import { currentMailbox, load, loadEmail, open, openEmail, resizeList, start, useStore } from './store';

import.meta.glob('./themes/*.css', { eager: true });

const senderName = (from = '') => from.match(/^"?(.*?)"?\s*</)?.[1] || from || '(no sender)';

const formatDate = (date: Date) => date.toLocaleString(undefined, date.toDateString() === new Date().toDateString() ? { timeStyle: 'short' } : { dateStyle: 'medium' });

function App() {
    const mailbox = useStore(currentMailbox), view = useStore(state => state.view), listWidth = useStore(state => state.listWidth);
    const email = openEmail(mailbox), address = mailbox?.address, id = email?.id, needsLoading = !!email && !email.html;

    useSettingLayoutEffect('appearance.colorMode.colorMode', colorMode => {
         document.documentElement.dataset.colorMode = colorMode;
    });

    useEffect(() => {
        if (address && id && needsLoading) loadEmail(address, id);
    }, [address, id, needsLoading]);

    return <div className="flex h-screen flex-col">
        <header className="flex h-12 shrink-0 items-center [app-region:drag]">
            <div style={{ width: listWidth }} className="flex max-w-[calc(100%-20rem)] shrink-0 px-2"><Switcher /></div>
            {view === 'mail' && email && <h1 className="min-w-0 flex-1 truncate pr-36 pl-8 text-lg font-semibold">{email.subject || '(no subject)'}</h1>}
        </header>
        <div className="flex min-h-0 flex-1">
            <nav style={{ width: listWidth }} className="max-w-[calc(100%-20rem)] shrink-0 overflow-y-auto border-r border-line">
                {mailbox?.emails.map(({ id, from, subject, date, read }) =>
                    <button key={id} onClick={() => open(mailbox.address, id)} className={`block w-full px-4 py-3 text-left ${view === 'mail' && id === email?.id ? 'bg-selected' : 'hover:bg-hover'}`}>
                        <span className="flex justify-between gap-2">
                            <span className={`truncate ${read ? '' : 'font-bold'}`}>{senderName(from)}</span>
                            <span className="shrink-0 text-sm text-muted">{formatDate(date)}</span>
                        </span>
                        <span className="block truncate">{subject || '(no subject)'}</span>
                    </button>
                )}
                {mailbox?.error ? <div className="px-4 py-3"><Problem what="Emails didn't load" error={mailbox.error} /></div>
                    : mailbox?.loading ? <p role="status" className="px-4 py-3 text-muted">Loading emails…</p>
                    : !mailbox?.emails.length && <p className="px-4 py-3 text-muted">No emails yet</p>}
                {mailbox && !mailbox.loading && mailbox.error?._tag !== 'hush/SignInRequiredError' && (mailbox.error || mailbox.cursor) && <button onClick={() => load(mailbox.address, mailbox.cursor)} className="w-full px-4 py-3 text-left text-muted hover:bg-hover">{mailbox.error ? 'Try again' : 'Load more'}</button>}
            </nav>
            <div role="separator" aria-orientation="vertical" aria-label="Resize email list" onPointerDown={event => event.currentTarget.setPointerCapture(event.pointerId)} onPointerMove={event => event.currentTarget.hasPointerCapture(event.pointerId) && resizeList(event.clientX)} className="z-10 -mr-2 w-2 shrink-0 cursor-col-resize touch-none select-none hover:bg-selected active:bg-selected" />
            <main className="flex min-w-0 flex-col flex-1 overflow-y-auto p-8">
                {view === 'add' ? <AddMailbox /> : email && <EmailView key={email.id} email={email} />}
            </main>
        </div>
    </div>;
}

Effect.runFork(Effect.match(start, {
    onSuccess: () => createRoot(document.body).render(<App />),
    onFailure: error => document.body.append(`Hush couldn't start: ${error.message}`)
}));
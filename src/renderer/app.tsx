import { Effect } from 'effect';
import { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { AddMailbox } from './components/add-mailbox';
import { EmailView } from './components/email-view';
import { Problem } from './components/problem';
import { Switcher } from './components/switcher';
import { useSettingLayoutEffect } from './settings';
import { currentMailbox, load, loadEmail, loadMore, open, resizeList, start, useStore } from './store';

import.meta.glob('./themes/*.css', { eager: true });

const senderName = (from = '') => from.match(/^"?(.*?)"?\s*</)?.[1] || from || '(no sender)';

const formatDate = (date: Date) => date.toLocaleString(undefined, date.toDateString() === new Date().toDateString() ? { timeStyle: 'short' } : { dateStyle: 'medium' });

function App() {
    const mailbox = useStore(currentMailbox), view = useStore(state => state.view), listWidth = useStore(state => state.listWidth);
    const email = mailbox?.openEmail, address = mailbox?.address, id = email?.id, needsLoading = !!email && !email.body;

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
                {mailbox?.error && <div className="border-b border-line px-4 py-3 wrap-anywhere">
                    <Problem
                        what="Emails didn't load"
                        error={mailbox.error}
                    />
                    {mailbox.error._tag !== 'hush/SignInRequiredError' && <button
                        onClick={() => load(mailbox.address)}
                        className="mt-2 text-muted hover:underline"
                    >
                        Try again
                    </button>}
                </div>}
                {mailbox?.emails.map(summary =>
                    <button
                        key={summary.id}
                        onClick={() => open(mailbox.address, summary)}
                        className={`block w-full px-4 py-3 text-left ${view === 'mail' && summary.id === email?.id ? 'bg-selected' : 'hover:bg-hover'}`}
                    >
                        <span className="flex justify-between gap-2">
                            <span className={`truncate ${summary.read ? '' : 'font-bold'}`}>{senderName(summary.from)}</span>
                            <span className="shrink-0 text-sm text-muted">{formatDate(summary.date)}</span>
                        </span>
                        <span className="block truncate">{summary.subject || '(no subject)'}</span>
                    </button>
                )}
                {mailbox?.loading ? <p role="status" className="px-4 py-3 text-muted">Loading emails…</p>
                    : !mailbox?.error && !mailbox?.emails.length && <p className="px-4 py-3 text-muted">No emails yet</p>}
                {mailbox && !mailbox.loading && (mailbox.hasMore || mailbox.emails.length >= mailbox.limit) && <button
                    onClick={() => loadMore(mailbox)}
                    className="w-full px-4 py-3 text-left text-muted hover:bg-hover"
                >
                    Load more
                </button>}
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
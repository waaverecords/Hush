import type { Mailbox } from '../mailboxes';
import { Badge } from './badge';

export function Switcher({ mailboxes, current, onSelect, onAdd }: { mailboxes: Mailbox[], current?: Mailbox, onSelect: (index: number) => void, onAdd: () => void }) {
    const item = { popoverTarget: 'mailboxes', popoverTargetAction: 'hide', className: 'flex w-full items-center gap-3 rounded-md p-2 text-left hover:bg-hover' } as const;
    return <>
        <button popoverTarget="mailboxes" className="flex min-w-0 items-center gap-2 rounded-md px-2 py-1 font-semibold hover:bg-hover [app-region:no-drag]">
            {current && <Badge {...current} />}<span className="truncate">{current?.name ?? 'No mailboxes'}</span><span aria-hidden>▾</span>
        </button>
        <div id="mailboxes" popover="auto" className="top-12 left-2 w-72 rounded-lg border border-line bg-surface p-1 text-ink shadow-xl [app-region:no-drag]">
            {mailboxes.map((mailbox, i) =>
                <button key={i} {...item} aria-current={mailbox === current} onClick={() => onSelect(i)}>
                    <Badge {...mailbox} />
                    <span className="min-w-0 flex-1">
                        <span className={`block truncate ${mailbox === current ? 'font-semibold' : ''}`}>{mailbox.name}</span>
                        {mailbox.address !== mailbox.name && <span className="block truncate text-sm text-muted">{mailbox.address}</span>}
                    </span>
                    <span className="text-sm text-muted">{mailbox.emails.filter(email => !email.read).length || ''}</span>
                </button>
            )}
            <button {...item} onClick={onAdd}><span className="w-6 text-center">+</span>Add mailbox</button>
        </div>
    </>;
}

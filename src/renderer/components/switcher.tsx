import { Menu } from '@base-ui/react/menu';
import { currentMailbox, select, showAdd, useStore } from '../store';
import { Badge } from './badge';

const item = 'flex items-center gap-3 rounded-md p-2 outline-none data-highlighted:bg-hover';

export function Switcher() {
    const mailboxes = useStore(state => state.mailboxes), current = useStore(currentMailbox);
    return <Menu.Root>
        <Menu.Trigger className="flex min-w-0 items-center gap-2 rounded-md px-2 py-1 font-semibold hover:bg-hover [app-region:no-drag]">
            {current && <Badge {...current} />}<span className="truncate">{current?.name ?? 'No mailboxes'}</span><span aria-hidden>▾</span>
        </Menu.Trigger>
        <Menu.Portal>
            <Menu.Positioner align="start" sideOffset={4} className="z-20 [app-region:no-drag]">
                <Menu.Popup className="w-72 rounded-lg border border-line bg-surface p-1 text-ink shadow-xl outline-none">
                    {mailboxes.map(mailbox =>
                        <Menu.Item key={mailbox.address} className={item} aria-current={mailbox === current} onClick={() => select(mailbox.address)}>
                            <Badge {...mailbox} />
                            <span className="min-w-0 flex-1">
                                <span className={`block truncate ${mailbox === current ? 'font-semibold' : ''}`}>{mailbox.name}</span>
                                {mailbox.address !== mailbox.name && <span className="block truncate text-sm text-muted">{mailbox.address}</span>}
                            </span>
                            <span className="text-sm text-muted">{mailbox.emails.filter(email => !email.read).length || ''}</span>
                        </Menu.Item>
                    )}
                    <Menu.Item className={item} onClick={showAdd}><span className="w-6 text-center">+</span>Add mailbox</Menu.Item>
                </Menu.Popup>
            </Menu.Positioner>
        </Menu.Portal>
    </Menu.Root>;
}

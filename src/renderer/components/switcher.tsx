import { useState } from 'react';
import { currentMailbox, select, showAdd, useStore } from '../store';
import { Avatar } from '../ui/avatar';
import { Dialog } from '../ui/dialog';
import { Menu, MenuItem } from '../ui/menu';
import { SettingsPanel } from './settings-panel';

export function Switcher() {
    const mailboxes = useStore(state => state.mailboxes), current = useStore(currentMailbox);
    const [settingsOpen, setSettingsOpen] = useState(false);
    return <><Menu trigger={<>{current && <Avatar label={current.name} color={current.color} />}<span className="truncate">{current?.name ?? 'No mailboxes'}</span><span aria-hidden>▾</span></>}>
        {mailboxes.map(mailbox =>
            <MenuItem key={mailbox.address} aria-current={mailbox === current} onClick={() => select(mailbox.address)}>
                <Avatar label={mailbox.name} color={mailbox.color} />
                <span className="min-w-0 flex-1">
                    <span className={`block truncate ${mailbox === current ? 'font-semibold' : ''}`}>{mailbox.name}</span>
                    {mailbox.address !== mailbox.name && <span className="block truncate text-sm text-muted">{mailbox.address}</span>}
                </span>
                <span className="text-sm text-muted">{mailbox.emails.filter(email => !email.read).length || ''}</span>
            </MenuItem>
        )}
        <MenuItem onClick={showAdd}><span className="w-6 text-center">+</span>Add mailbox</MenuItem>
        <MenuItem onClick={() => setSettingsOpen(true)}><span className="w-6 text-center">⚙</span>Settings</MenuItem>
    </Menu>
    <Dialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        className="h-144 w-4xl"
    >
        <SettingsPanel />
    </Dialog></>;
}

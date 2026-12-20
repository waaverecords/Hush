import type { Mailbox } from '../mailboxes';

export const Badge = ({ name, color }: Mailbox) =>
    <span className="grid size-6 shrink-0 place-items-center rounded-md text-sm font-semibold uppercase" style={{ background: color, color: 'white' }}>{name[0]}</span>;

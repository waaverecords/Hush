import * as gmail from './gmail.ts';
import * as outlook from './outlook.ts';
import type { MailboxProvider, MailboxProviderId } from './mailbox-provider.ts';

export const providers = [
    gmail,
    outlook
] satisfies MailboxProvider[];

export const getProvider = (id: MailboxProviderId) => providers.find(provider => provider.id === id) as MailboxProvider;
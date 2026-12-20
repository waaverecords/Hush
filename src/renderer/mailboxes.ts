import type { Message, Summary } from '../shared/provider';

// The message's own fields arrive once it is opened
export type Email = Summary & Partial<Message> & { error?: string };

export interface Mailbox {
    name: string;
    address: string;
    color: string;
    emails: Email[];
    cursor?: string;
    loading?: boolean;
    error?: string;
}

export const colors = ['#2f6fde', '#c2482d', '#24805a', '#8a4fbf', '#a06a08'];

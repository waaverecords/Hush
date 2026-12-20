export interface MailProvider {
    getFolders(): Promise<Folder[]>;
    getMessages(options: { folder?: string, query?: string, cursor?: string }): Promise<{ messages: Summary[], cursor?: string }>;
    getMessage(id: string): Promise<Message>;
    updateMessage(id: string, change: { read?: boolean, folder?: string }): Promise<void>;
    saveDraft(draft: Draft): Promise<string>;
    sendDraft(id: string): Promise<void>;
}

export interface Folder {
    id: string;
    name: string;
}

export interface Summary {
    id: string;
    from: string;
    subject: string;
    snippet: string;
    date: Date;
    read: boolean;
}

export interface Message extends Summary {
    to: string[];
    cc: string[];
    html: string;
}

export interface Draft {
    id?: string;
    replyTo?: string;
    to: string[];
    cc?: string[];
    subject: string;
    html: string;
}
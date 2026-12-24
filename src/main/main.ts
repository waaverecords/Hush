import { join } from 'node:path';
import { Layer, ManagedRuntime } from 'effect';
import { app, BrowserWindow, shell } from 'electron';
import { AccountService } from './mail/account-service.ts';
import { DatabaseService } from './database-service.ts';
import { ipc } from './ipc.ts';
import { httpLayer } from './http.ts';
import { logger } from './log.ts';
import { MailboxService } from './mail/mailbox-service.ts';
import { MessageRepository } from './mail/message-repository.ts';

process.loadEnvFile();

const services = MailboxService.layer.pipe(Layer.provide(MessageRepository.layer), Layer.provide(DatabaseService.layer), Layer.provideMerge(AccountService.layer), Layer.provideMerge(Layer.mergeAll(httpLayer, logger)));
const runtime = ManagedRuntime.make(ipc.pipe(Layer.provide(services)));

Promise.all([
    app.whenReady(),
    runtime.context(),
]).then(() => {
    const window = new BrowserWindow({
        show: false,
        icon: join(import.meta.dirname, '../../build/icon.ico'),
        titleBarStyle: 'hidden',
        titleBarOverlay: {
            height: 40,
            color: '#00000000',
            symbolColor: '#808080'
        },
        webPreferences: {
            preload: join(import.meta.dirname, '../preload.cjs')
        }
    });
    window.webContents.setWindowOpenHandler(({ url }) => {
        if (/^(https?|mailto):/i.test(url)) shell.openExternal(url);
        return { action: 'deny' };
    });
    window.once('ready-to-show', () => {
        window.maximize();
        window.show();
    });
    window.loadFile('dist/index.html');
});

import { join } from 'node:path';
import { Layer, ManagedRuntime } from 'effect';
import { app, BrowserWindow, shell } from 'electron';
import { AccountService } from './account-service.ts';
import { handlers } from './handlers.ts';
import { httpLayer } from './http.ts';
import { logger } from './log.ts';
import { MailService } from './mail/mail-service.ts';
import { SessionService } from './session-service.ts';

process.loadEnvFile();

const services = MailService.layer.pipe(Layer.provideMerge(SessionService.layer), Layer.provideMerge(Layer.mergeAll(AccountService.layer, httpLayer, logger)));
const runtime = ManagedRuntime.make(handlers.pipe(Layer.provide(services)));

Promise.all([app.whenReady(), runtime.context()]).then(() => {
    const window = new BrowserWindow({
        show: false,
        icon: join(import.meta.dirname, 'icon/icon.ico'),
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

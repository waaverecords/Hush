import { join } from 'node:path';
import { app, BrowserWindow, shell } from 'electron';
import './accounts.ts';

process.loadEnvFile();

app.whenReady().then(() => {
    const window = new BrowserWindow({
        show: false, // until the first paint, to avoid a white flash in dark mode
        icon: join(import.meta.dirname, 'icon/icon.ico'),
        titleBarStyle: 'hidden',
        titleBarOverlay: {
            height: 40,
            color: '#00000000',
            symbolColor: '#808080' // readable on light and dark
        },
        webPreferences: {
            preload: join(import.meta.dirname, '../preload.cjs')
        }
    });
    // Links in emails open in the browser
    window.webContents.setWindowOpenHandler(({ url }) => {
        if (/^(https?|mailto):/i.test(url)) shell.openExternal(url);
        return { action: 'deny' };
    });
    window.once('ready-to-show', () => {
        window.maximize();
        window.show(); // maximize alone doesn't focus the window
    });
    window.loadFile('dist/index.html');
});

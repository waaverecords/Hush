import { appendFileSync, renameSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Logger } from 'effect';
import { app } from 'electron';

const file = join(app.getPath('userData'), 'hush.log');

const toFile = Logger.make(options => {
    try {
        if ((statSync(file, { throwIfNoEntry: false })?.size ?? 0) > 1_000_000)
            renameSync(file, `${file}.${Date.now()}.old`);
        appendFileSync(file, `${Logger.formatLogFmt.log(options)}\n`);
    } catch {}
});

export const logger = Logger.layer([
    Logger.consolePretty(),
    toFile
]);
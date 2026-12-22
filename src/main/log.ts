import { appendFileSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Duration, Logger } from 'effect';
import { app } from 'electron';

const folder = app.getPath('userData');
const file = join(folder, 'hush.log');
const maxAge = Duration.toMillis('7 days');

const deleteOld = () => {
    for (const name of readdirSync(folder))
        if (Date.now() - Number(name.match(/^hush\.log\.(\d+)\.old$/)?.[1] ?? Infinity) > maxAge) rmSync(join(folder, name), { force: true });
};

try { deleteOld(); } catch {}

const toFile = Logger.make(options => {
    try {
        if ((statSync(file, { throwIfNoEntry: false })?.size ?? 0) > 1_000_000) {
            renameSync(file, `${file}.${Date.now()}.old`);
            deleteOld();
        }
        appendFileSync(file, `${Logger.formatLogFmt.log(options)}\n`);
    } catch {}
});

export const logger = Logger.layer([
    Logger.consolePretty(),
    toFile
]);

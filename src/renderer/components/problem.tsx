import type { PublicError } from '../../common/errors';
import { currentMailbox, signIn, useStore } from '../store';

export function Problem({ what, error }: { what: string, error: PublicError }) {
    const mailbox = useStore(currentMailbox);
    if (error._tag !== 'hush/SignInRequiredError' || !mailbox) return <p role="alert">{what}: {error.message}</p>;
    return <div role="alert">
        <p className="mb-3">{what}: you need to sign in again.</p>
        <button onClick={() => signIn(mailbox.provider, mailbox.address)} className="rounded-md border border-field px-4 py-2 hover:bg-hover">Sign in again</button>
    </div>;
}

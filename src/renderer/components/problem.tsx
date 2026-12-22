import type { PublicError } from '../../common/errors';
import { currentMailbox, signIn, useStore } from '../store';
import { Button } from '../ui/button';

export function Problem({ what, error }: { what: string, error: PublicError }) {
    const mailbox = useStore(currentMailbox);
    if (error._tag !== 'hush/SignInRequiredError' || !mailbox) return <p role="alert">{what}: {error.message}</p>;
    return <div role="alert">
        <p className="mb-3">{what}: you need to sign in again.</p>
        <Button onClick={() => signIn(mailbox.provider, mailbox.address)}>Sign in again</Button>
    </div>;
}

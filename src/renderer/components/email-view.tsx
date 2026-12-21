import type { Email } from '../store';
import { Problem } from './problem';

const styles = ':root { color-scheme: light dark } body { font-family: system-ui }';

const darken = `@media (prefers-color-scheme: dark) {
    :root { color: #000; will-change: opacity }
    :root::after { content: ''; position: fixed; inset: 0; z-index: 2147483646; pointer-events: none; backdrop-filter: invert(0.91) hue-rotate(180deg) }
    :where(a:link) { color: #00e }
    img, video { position: relative; z-index: 2147483647 }
}`;

export const EmailView = ({ email }: { email: Email }) => <>
    <h1 className="text-xl font-semibold">{email.subject || '(no subject)'}</h1>
    <p className="mb-6 text-muted">{email.from || '(no sender)'}{email.to?.length ? ` to ${email.to.join(', ')}` : ''}</p>
    {email.html ? <iframe title="Email content" sandbox="allow-popups" srcDoc={`<!doctype html><base target="_blank"><style>${styles}${/prefers-color-scheme:\s*dark/i.test(email.html) ? '' : darken}</style>${email.html}`} className="-mx-2 min-h-0 flex-1" />
        : email.error ? <Problem what="This email didn't load" error={email.error} />
        : <p role="status" className="text-muted">Loading…</p>}
</>;

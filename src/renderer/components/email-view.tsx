import type { Email } from '../mailboxes';

// The background stays transparent, so the app's surface shows through
const styles = ':root { color-scheme: light dark } body { font-family: system-ui }';

// Most emails only have light colors, so dark mode inverts them through an overlay. Images sit above it, so they keep their exact colors. will-change keeps the overlay from inverting the app behind the email. 0.91 turns white into #171717
const darken = `@media (prefers-color-scheme: dark) {
    :root { color: #000; will-change: opacity }
    :root::after { content: ''; position: fixed; inset: 0; z-index: 2147483646; pointer-events: none; backdrop-filter: invert(0.91) hue-rotate(180deg) }
    :where(a:link) { color: #00e }
    img, video { position: relative; z-index: 2147483647 }
}`;

// Emails are untrusted: the sandbox blocks their scripts and keeps their styles out of the app
export const EmailView = ({ email }: { email: Email }) => <>
    <h1 className="text-xl font-semibold">{email.subject || '(no subject)'}</h1>
    <p className="mb-6 text-muted">{email.from}{email.to?.length ? ` to ${email.to.join(', ')}` : ''}</p>
    {email.html ? <iframe title="Email content" sandbox="allow-popups" srcDoc={`<!doctype html><base target="_blank"><style>${styles}${/prefers-color-scheme:\s*dark/i.test(email.html) ? '' : darken}</style>${email.html}`} className="-mx-2 min-h-0 flex-1" />
        : email.error ? <p role="alert">This email didn't load: {email.error}</p>
        : <p role="status" className="text-muted">Loading…</p>}
</>;

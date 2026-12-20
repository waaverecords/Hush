import type { OAuthConfig } from '../oauth.ts';

export const mx = /\.(outlook\.com|mx\.microsoft)$/i;

export const config = (address?: string): OAuthConfig => ({
    authUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
    tokenUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
    scope: 'offline_access User.Read Mail.ReadWrite Mail.Send',
    clientId: process.env.MICROSOFT_CLIENT_ID!,
    params: address ? { login_hint: address } : { prompt: 'select_account' }
});

export const addressOf = (profile: { mail?: string, userPrincipalName: string }) => profile.mail ?? profile.userPrincipalName;
export const profileUrl = 'https://graph.microsoft.com/v1.0/me';

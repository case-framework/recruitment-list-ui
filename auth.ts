import NextAuth, { AuthError } from "next-auth"
import "next-auth"
import type { JWT } from "next-auth/jwt"

import { Provider } from "next-auth/providers"
import { extendSessionRequest, getRenewTokenRequest, signInWithIdPRequest } from "./lib/backend/auth-methods";
import { RenewOIDCToken } from "./lib/backend/renew-oidc-token";
import MSEntraIDProvider from "next-auth/providers/microsoft-entra-id";
import Credentials from "next-auth/providers/credentials";
import { DEV_LOGIN_PROVIDER_ID, devLoginSub, findDevLoginUser, isDevLoginEnabled, isOIDCLoginEnabled } from "./lib/dev-login";


export const PUBLIC_ROUTES = [
    { path: '/', exact: true },
    { path: '/auth/login', exact: true },
]

export const ADMIN_ROUTES = [
    { path: '/home/user-management', exact: false },
]

const recoveryModeAdminEmail = process.env.RECOVERY_MODE_EMAIL?.trim().toLowerCase()

const getLoginRoles = (email?: string | null): string[] => {
    if (!recoveryModeAdminEmail || !email) {
        return []
    }

    return email.trim().toLowerCase() === recoveryModeAdminEmail ? ["ADMIN"] : []
}


const MsEntraIDProvider = MSEntraIDProvider({
    id: "oidc-provider",
    name: "MS Entra ID",
    clientId: process.env.OIDC_CLIENT_ID,
    clientSecret: process.env.OIDC_CLIENT_SECRET,
    issuer: process.env.MS_ENTRA_ISSUER,
    authorization: { params: { scope: "openid email profile offline_access" } },
    profile: (profile) => {
        return {
            sub: profile.sub,
            name: profile.name,
            roles: profile.roles,
            email: profile.email,
        }
    }
})

const providers: Provider[] = []

const useMsEntraID = process.env.USE_MS_ENTRA_ID === 'true'
if (!isOIDCLoginEnabled()) {
    // Development login only (see lib/dev-login.ts).
} else if (useMsEntraID) {
    providers.push(
        MsEntraIDProvider,
    )
} else {
    providers.push(
        {
            id: "oidc-provider", // signIn("my-provider") and will be part of the callback URL
            name: "Signicat", // optional, used on the default login page as the button text.
            type: "oidc", // or "oauth" for OAuth 2 providers
            issuer: process.env.OIDC_ISSUER, // to infer the .well-known/openid-configuration URL
            clientId: process.env.OIDC_CLIENT_ID, // from the provider's dashboard
            clientSecret: process.env.OIDC_CLIENT_SECRET, // from the provider's dashboard
            authorization: { params: { scope: "openid email profile offline_access" } },
            profile: (profile) => {
                return {
                    sub: profile.sub,
                    name: profile.name,
                    roles: profile.roles,
                    email: profile.email,
                    image: profile.picture,
                }
            }
        }
    )
}

// Local login with email and password, only when DEV_LOGIN_USERS is set (see lib/dev-login.ts).
const DevLoginProvider = Credentials({
    id: DEV_LOGIN_PROVIDER_ID,
    name: 'Development login',
    credentials: {
        email: { label: 'Email' },
        password: { label: 'Password', type: 'password' },
    },
    authorize: (credentials) => {
        const devUser = findDevLoginUser(String(credentials?.email ?? ''));
        if (!devUser || devUser.password !== credentials?.password) {
            return null;
        }
        return {
            id: devLoginSub(devUser.email),
            name: devUser.name || devUser.email,
            email: devUser.email,
        };
    },
})

if (isDevLoginEnabled()) {
    console.warn('DEV_LOGIN_USERS is set: login with email and password is on. Never set it in a deployment.')
    providers.push(DevLoginProvider)
}

/** Signs in to the recruitment list API as a development login user, as the OIDC login does for its users. */
const signInDevLoginUser = async (token: JWT, email: string) => {
    const devUser = findDevLoginUser(email);
    if (!devUser) {
        throw new Error('Not a development login user');
    }
    const response = await signInWithIdPRequest({
        sub: devLoginSub(devUser.email),
        name: devUser.name || devUser.email,
        email: devUser.email,
        roles: devUser.roles ?? [],
    });
    token.CASESessionID = response.sessionID;
    token.CASEaccessToken = response.accessToken;
    token.expiresAt = response.expiresAt;
    token.renewSessionAt = Math.floor((response.expiresAt + (Date.now() / 1000)) / 2);
    token.isAdmin = response.isAdmin;
}

export const {
    handlers: { GET, POST },
    auth,
    signIn,
    signOut
} = NextAuth({
    providers: providers,
    trustHost: true,
    basePath: '/api/auth',
    // A name of its own: cookies don't know ports, so with Auth.js's default name, another app on the same host
    // (a participant webapp in a local stack) and this one would end each other's sessions.
    cookies: { sessionToken: { name: 'recruitment-list-app' } },
    session: {
        strategy: "jwt",
    },
    pages: {
        signIn: '/auth/login',
    },
    callbacks: {
        async jwt({ token, user, account }) {
            if (account) {
                token.provider = account.provider;
                if (account.provider === DEV_LOGIN_PROVIDER_ID) {
                    try {
                        await signInDevLoginUser(token, user.email ?? '');
                    } catch (e) {
                        console.error(e)
                        // Fail the sign-in itself, so no session cookie is issued and the form can be retried. An
                        // AuthError, because for any other error Auth.js passes the submitted form, password
                        // included, to the debug logger.
                        throw new AuthError('The recruitment list API did not accept the login');
                    }
                    return token;
                }
                if (account.provider === 'oidc-provider') {
                    if (!user.sub) {
                        return {
                            error: 'LoginFailed' as const
                        }
                    }

                    try {
                        const response = await signInWithIdPRequest({
                            sub: user.sub,
                            name: user.name || undefined,
                            email: user.email || undefined,
                            imageURL: user.image || undefined,
                            roles: getLoginRoles(user.email), // recovery mode can temporarily promote a single configured email
                            renewToken: process.env.DISABLE_TOKEN_REFRESH === 'true' ? undefined : account.refresh_token
                        })
                        token.CASESessionID = response.sessionID
                        token.CASEaccessToken = response.accessToken
                        token.expiresAt = response.expiresAt
                        token.renewSessionAt = Math.floor((response.expiresAt + (Date.now() / 1000)) / 2)
                        token.isAdmin = response.isAdmin
                    } catch (e) {
                        console.error(e)
                        return {
                            error: 'LoginFailed' as const
                        }
                    }
                    token.user = {
                        name: user.name,
                        email: user.email,
                        image: user.image
                    }
                    return token
                }
                return token
            } else if (token.provider === DEV_LOGIN_PROVIDER_ID && !findDevLoginUser(token.email ?? '')) {
                // The user was removed from DEV_LOGIN_USERS, or the development login was turned off: end the session.
                return null;
            } else if (typeof token.renewSessionAt === 'number' && Date.now() > token.renewSessionAt * 1000) {
                if (token.provider === DEV_LOGIN_PROVIDER_ID) {
                    // No OIDC token to renew: sign in again as the same user.
                    try {
                        await signInDevLoginUser(token, token.email ?? '');
                    } catch (e) {
                        console.error('Failed to renew the development login session', e);
                    }
                    return token;
                }
                if (token.provider === 'oidc-provider') {

                    if (process.env.DISABLE_TOKEN_REFRESH === 'true') {
                        console.debug('Refreshing token is disabled');
                        return {
                            ...token,
                            error: 'RefreshAccessTokenError' as const,
                        }
                    }
                    console.log('refreshing token');

                    if (typeof token.CASEaccessToken !== 'string' || typeof token.CASESessionID !== 'string') {
                        console.error('No token or session id found')
                        return {
                            ...token,
                            error: 'RefreshAccessTokenError' as const,
                        }
                    }
                    const CASEaccessToken = token.CASEaccessToken;
                    const CASESessionID = token.CASESessionID;

                    // get refresh token from CASE session
                    try {
                        const resp = await getRenewTokenRequest(CASEaccessToken, CASESessionID)

                        if (!resp.renewToken) {
                            return token;
                        }

                        // renew token by azure ad
                        const refreshTokenResp = await RenewOIDCToken(
                            resp.renewToken,
                            process.env.OIDC_CLIENT_ID || '',
                            process.env.OIDC_CLIENT_SECRET || '',
                        );
                        const newRenewToken = refreshTokenResp.refresh_token;

                        if (!newRenewToken) {
                            return token;
                        }

                        // get new JWT from CASE backend
                        const newTokenResp = await extendSessionRequest(CASEaccessToken, newRenewToken);
                        token.CASEaccessToken = newTokenResp.accessToken;
                        token.CASESessionID = newTokenResp.sessionID;
                        token.expiresAt = newTokenResp.expiresAt;
                        token.renewSessionAt = (process.env.DISABLE_TOKEN_REFRESH === 'true') ? newTokenResp.expiresAt : Math.floor((newTokenResp.expiresAt + (Date.now() / 1000)) / 2);
                        token.isAdmin = newTokenResp.isAdmin;

                        return token;
                    } catch (e) {
                        // console.error(e)
                        return token;
                    }
                }
                return token
            }
            return token
        },
        async session({ session, token }) {
            session.CASEaccessToken = typeof token.CASEaccessToken === 'string' ? token.CASEaccessToken : undefined;
            session.tokenExpiresAt = typeof token.expiresAt === 'number' ? token.expiresAt : undefined;
            session.isAdmin = typeof token.isAdmin === 'boolean' ? token.isAdmin : undefined;
            return session
        }
    },
    logger: {
        // No debug here: Auth.js calls it even when its debug option is off, with the identity provider's tokens.
        error: (...args) => console.error(...args),
        warn: (...args) => console.warn(...args),
    }
})

declare module "next-auth" {
    interface User {
        sub?: string;
        roles?: string[];
    }

    interface Session {
        CASESessionID?: string;
        CASEaccessToken?: string;
        isAdmin?: boolean;
        tokenExpiresAt?: number;
    }

}

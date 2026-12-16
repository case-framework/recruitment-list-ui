/**
 * Local login with email and password, for running the app without an OIDC provider: on a developer's
 * machine, for end-to-end tests and for screen recordings. It is on only when DEV_LOGIN_USERS is set.
 * Never set it in a deployment: anyone who knows a listed password gets that user's access.
 *
 * DEV_LOGIN_USERS is a JSON list of users, for example:
 *   [{"email":"admin@example.com","password":"admin","name":"Admin","roles":["ADMIN"]},
 *    {"email":"researcher@example.com","password":"researcher","name":"Researcher"}]
 *
 * Signing in goes through the recruitment list API's signin-with-idp like an OIDC login does, so the
 * researcher user, its permissions and the access token are real. Same format as case-admin's
 * development login.
 */

export const DEV_LOGIN_PROVIDER_ID = 'dev-login';

export interface DevLoginUser {
    email: string;
    password: string;
    name?: string;
    /** "ADMIN" makes the user an admin. */
    roles?: string[];
}

export const devLoginUsers = (): DevLoginUser[] => {
    const raw = process.env.DEV_LOGIN_USERS?.trim();
    if (!raw) return [];
    let parsed: unknown;
    try {
        parsed = JSON.parse(raw);
    } catch {
        throw new Error('DEV_LOGIN_USERS must be a JSON list of users with email and password');
    }
    const valid = Array.isArray(parsed) && parsed.every((u) =>
        typeof u?.email === 'string' && u.email !== '' &&
        typeof u.password === 'string' && u.password !== '' &&
        (u.name === undefined || typeof u.name === 'string') &&
        (u.roles === undefined || (Array.isArray(u.roles) && u.roles.every((r: unknown) => typeof r === 'string')))
    );
    if (!valid) throw new Error('DEV_LOGIN_USERS must be a JSON list of users with email and password');
    return parsed as DevLoginUser[];
}

export const isDevLoginEnabled = (): boolean => devLoginUsers().length > 0;

/** The OIDC login is always on in deployments; with the development login on, only when it is configured. */
export const isOIDCLoginEnabled = (): boolean => {
    if (!isDevLoginEnabled()) return true;
    return !!(process.env.USE_MS_ENTRA_ID === 'true' ? process.env.MS_ENTRA_ISSUER : process.env.OIDC_ISSUER);
}

const sameEmail = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export const findDevLoginUser = (email: string): DevLoginUser | undefined =>
    devLoginUsers().find((u) => sameEmail(u.email, email));

/** The researcher user's subject ID, kept apart from the identity provider's subject IDs. */
export const devLoginSub = (email: string): string => `${DEV_LOGIN_PROVIDER_ID}:${email.trim().toLowerCase()}`;

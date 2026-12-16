const BASE = 'http://localhost';

/** The path to go to after login. Only within this app, so a login link can't send anyone to another site. */
export const localRedirectPath = (redirectTo?: string): string => {
    try {
        // Parsed as browsers do, which also read "//host" and "/\host" as another site.
        const url = new URL(redirectTo || '/', BASE);
        if (url.origin === BASE && !url.pathname.startsWith('//')) {
            return `${url.pathname}${url.search}${url.hash}`;
        }
    } catch {
        // Not a URL: go to the start page.
    }
    return '/';
}

/**
 * Keeps the page a logged-out user was trying to open across the Google OAuth
 * round trip, so an invitation link lands on its group after login.
 */
const KEY = 'post-login-path';

export function rememberPostLoginPath(path: string | undefined): void {
  try {
    if (path && path.startsWith('/') && !path.startsWith('//') && path !== '/login') {
      sessionStorage.setItem(KEY, path);
    } else {
      sessionStorage.removeItem(KEY);
    }
  } catch {
    // Storage unavailable: login still works, it just lands on the home page
  }
}

export function peekPostLoginPath(): string | null {
  try {
    const path = sessionStorage.getItem(KEY);
    return path && path.startsWith('/') && !path.startsWith('//') ? path : null;
  } catch {
    return null;
  }
}

export function clearPostLoginPath(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}

export function consumePostLoginPath(): string | null {
  const path = peekPostLoginPath();
  clearPostLoginPath();
  return path;
}

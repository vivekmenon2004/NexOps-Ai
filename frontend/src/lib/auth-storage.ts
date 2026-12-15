const ACCESS_TOKEN_KEY = "nexops_access_token";

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

export function saveAccessToken(token: string, rememberMe: boolean): void {
  if (!isBrowser()) return;
  try {
    if (rememberMe) {
      window.localStorage.setItem(ACCESS_TOKEN_KEY, token);
      window.sessionStorage.removeItem(ACCESS_TOKEN_KEY);
    } else {
      window.sessionStorage.setItem(ACCESS_TOKEN_KEY, token);
      window.localStorage.removeItem(ACCESS_TOKEN_KEY);
    }
  } catch {
    // Ignore storage quota/privacy mode errors cleanly.
  }
}

export function getAccessToken(): string | null {
  if (!isBrowser()) return null;
  try {
    return (
      window.sessionStorage.getItem(ACCESS_TOKEN_KEY) ??
      window.localStorage.getItem(ACCESS_TOKEN_KEY)
    );
  } catch {
    return null;
  }
}

export function clearAccessToken(): void {
  if (!isBrowser()) return;
  try {
    window.sessionStorage.removeItem(ACCESS_TOKEN_KEY);
    window.localStorage.removeItem(ACCESS_TOKEN_KEY);
  } catch {
    // Ignore storage errors cleanly.
  }
}

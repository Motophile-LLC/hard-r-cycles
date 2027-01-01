import { generateNoncePair } from '@/lib/googleIdentity';
import { getSupabaseBrowserAuthClient } from '@/lib/supabaseClient';

const APPLE_AUTH_SCRIPT_SRC =
  'https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js';
const APPLE_LOAD_TIMEOUT_MS = 10_000;

interface AppleAuthInitConfig {
  clientId: string;
  scope: string;
  redirectURI: string;
  state: string;
  nonce: string;
  usePopup: boolean;
}

interface AppleSignInResponse {
  authorization?: {
    code?: string;
    id_token?: string;
    state?: string;
  };
  user?: {
    email?: string;
    name?: {
      firstName?: string;
      lastName?: string;
    };
  };
}

interface AppleIDNamespace {
  auth?: {
    init: (config: AppleAuthInitConfig) => void;
    signIn: () => Promise<AppleSignInResponse>;
  };
}

declare global {
  interface Window {
    AppleID?: AppleIDNamespace;
  }
}

export type AppleSignInResult =
  | { ok: true; accessToken: string }
  | { ok: false; cancelled: boolean; error?: string };

let scriptLoadPromise: Promise<void> | null = null;
let readyPromise: Promise<void> | null = null;
let readyClientId: string | null = null;
let activeRawNonce = '';

function generateStateHex(): string {
  const bytes = new Uint8Array(16);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function isCancelledAppleError(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === 'string') {
    return (
      err.includes('popup_closed_by_user') ||
      err.includes('user_cancelled_authorize')
    );
  }
  if (typeof err === 'object' && 'error' in err) {
    const code = (err as { error?: unknown }).error;
    return (
      code === 'popup_closed_by_user' || code === 'user_cancelled_authorize'
    );
  }
  return false;
}

export function getAppleClientId(): string {
  return process.env.NEXT_PUBLIC_APPLE_CLIENT_ID?.trim() || '';
}

export function canUseAppleIdentity(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    getAppleClientId() &&
      window.location.protocol === 'https:' &&
      window.isSecureContext &&
      window.crypto &&
      window.crypto.subtle,
  );
}

export function isAppleIdentityReady(): boolean {
  return Boolean(
    typeof window !== 'undefined' &&
      readyClientId &&
      activeRawNonce &&
      window.AppleID?.auth?.signIn,
  );
}

export function loadAppleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Sign in with Apple JS requires a browser.'));
  }

  if (
    typeof window.AppleID?.auth?.init === 'function' &&
    typeof window.AppleID?.auth?.signIn === 'function'
  ) {
    return Promise.resolve();
  }

  if (scriptLoadPromise) {
    return scriptLoadPromise;
  }

  scriptLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-apple-auth-loader="1"]',
    );

    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      scriptLoadPromise = null;
      reject(new Error('Timed out loading Sign in with Apple.'));
    }, APPLE_LOAD_TIMEOUT_MS);

    const finishOk = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      if (
        typeof window.AppleID?.auth?.init === 'function' &&
        typeof window.AppleID?.auth?.signIn === 'function'
      ) {
        resolve();
      } else {
        scriptLoadPromise = null;
        reject(new Error('Sign in with Apple JS failed to initialize.'));
      }
    };

    const finishErr = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      scriptLoadPromise = null;
      reject(new Error('Unable to load Sign in with Apple script.'));
    };

    if (existing) {
      existing.addEventListener('load', finishOk, { once: true });
      existing.addEventListener('error', finishErr, { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = APPLE_AUTH_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.setAttribute('data-apple-auth-loader', '1');
    script.addEventListener('load', finishOk, { once: true });
    script.addEventListener('error', finishErr, { once: true });
    document.head.appendChild(script);
  });

  return scriptLoadPromise;
}

function initAppleWithNonce(
  clientId: string,
  rawNonce: string,
  hashedNonce: string,
): void {
  const appleAuth = window.AppleID?.auth;
  if (!appleAuth) return;
  activeRawNonce = rawNonce;
  readyClientId = clientId;
  appleAuth.init({
    clientId,
    scope: 'name email',
    redirectURI: `${window.location.origin}/auth/callback`,
    state: generateStateHex(),
    nonce: hashedNonce,
    usePopup: true,
  });
}

async function rotateAppleNonceInBackground(clientId: string): Promise<void> {
  try {
    const { rawNonce, hashedNonce } = await generateNoncePair();
    initAppleWithNonce(clientId, rawNonce, hashedNonce);
  } catch {
    readyClientId = null;
    activeRawNonce = '';
    readyPromise = null;
  }
}

export async function ensureAppleIdentityReady(): Promise<void> {
  const clientId = getAppleClientId();
  if (!clientId || !canUseAppleIdentity()) {
    throw new Error('Sign in with Apple JS is unavailable in this environment.');
  }

  if (readyClientId === clientId && isAppleIdentityReady()) {
    return;
  }

  if (readyPromise) {
    return readyPromise;
  }

  readyPromise = (async () => {
    try {
      await loadAppleIdentityScript();
      const { rawNonce, hashedNonce } = await generateNoncePair();
      initAppleWithNonce(clientId, rawNonce, hashedNonce);
    } catch (err) {
      readyPromise = null;
      readyClientId = null;
      activeRawNonce = '';
      throw err;
    }
  })();

  return readyPromise;
}

export async function signInWithApplePopup(): Promise<AppleSignInResult> {
  const appleAuth = window.AppleID?.auth;
  const clientId = getAppleClientId();
  const usedRawNonce = activeRawNonce;

  if (!appleAuth?.signIn || !clientId || !usedRawNonce) {
    return {
      ok: false,
      cancelled: false,
      error: 'Sign in with Apple is not ready yet. Please try again.',
    };
  }

  // Call signIn() synchronously as the first action so Safari preserves the click gesture
  const popupPromise = appleAuth.signIn();

  let res: AppleSignInResponse;
  try {
    res = await popupPromise;
  } catch (err) {
    void rotateAppleNonceInBackground(clientId);
    if (isCancelledAppleError(err)) {
      return { ok: false, cancelled: true };
    }
    return {
      ok: false,
      cancelled: false,
      error: 'Unable to complete Apple sign-in. Please try again.',
    };
  }

  void rotateAppleNonceInBackground(clientId);

  const idToken = res?.authorization?.id_token;
  if (!idToken) {
    return {
      ok: false,
      cancelled: false,
      error: 'Apple did not return a valid sign-in token.',
    };
  }

  const client = getSupabaseBrowserAuthClient();
  if (!client) {
    return {
      ok: false,
      cancelled: false,
      error: 'Authentication is not configured on this environment.',
    };
  }

  try {
    const { data, error } = await client.auth.signInWithIdToken({
      provider: 'apple',
      token: idToken,
      nonce: usedRawNonce,
    });

    if (error) {
      return {
        ok: false,
        cancelled: false,
        error: error.message,
      };
    }

    const firstName = res.user?.name?.firstName?.trim() || '';
    const lastName = res.user?.name?.lastName?.trim() || '';
    const fullName = [firstName, lastName].filter(Boolean).join(' ').trim();
    if (fullName) {
      try {
        await client.auth.updateUser({
          data: {
            full_name: fullName,
            given_name: firstName || undefined,
            family_name: lastName || undefined,
          },
        });
      } catch {
        // Non-fatal: Apple only sends the name once on first authorization
      }
    }

    const accessToken = data.session?.access_token ?? '';
    if (accessToken) {
      try {
        await fetch('/api/profile?login=1', {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
      } catch {
        // Profile sync will retry on destination page mount
      }
    }

    return { ok: true, accessToken };
  } catch {
    return {
      ok: false,
      cancelled: false,
      error: 'Unable to complete Apple sign-in. Please try again.',
    };
  }
}

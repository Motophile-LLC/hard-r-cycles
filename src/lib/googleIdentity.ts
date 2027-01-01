import { getSupabaseBrowserAuthClient } from '@/lib/supabaseClient';

const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';
const GIS_LOAD_TIMEOUT_MS = 10_000;

interface GoogleCredentialResponse {
  credential?: string;
  select_by?: string;
}

interface GoogleIdInitializeConfig {
  client_id: string;
  callback: (response: GoogleCredentialResponse) => void;
  nonce?: string;
  ux_mode?: 'popup' | 'redirect';
  context?: 'signin' | 'signup' | 'use';
  itp_support?: boolean;
  use_fedcm_for_prompt?: boolean;
}

interface GsiButtonConfiguration {
  type?: 'standard' | 'icon';
  theme?: 'outline' | 'filled_blue' | 'filled_black';
  size?: 'large' | 'medium' | 'small';
  text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
  shape?: 'rectangular' | 'pill' | 'circle' | 'square';
  logo_alignment?: 'left' | 'center';
  width?: number;
}

interface GoogleAccountsId {
  initialize: (config: GoogleIdInitializeConfig) => void;
  renderButton: (parent: HTMLElement, options: GsiButtonConfiguration) => void;
}

interface GoogleNamespace {
  accounts?: {
    id?: GoogleAccountsId;
  };
}

declare global {
  interface Window {
    google?: GoogleNamespace;
  }
}

export interface GoogleSignInState {
  busy: boolean;
  error: string | null;
  completedNextPath: string | null;
}

type StateListener = (state: GoogleSignInState) => void;

const listeners = new Set<StateListener>();
let scriptLoadPromise: Promise<void> | null = null;
let readyPromise: Promise<void> | null = null;
let initializedClientId: string | null = null;
let activeRawNonce = '';
let activeNextPath = '/';
let exchangeInFlight = false;

function broadcast(state: GoogleSignInState): void {
  listeners.forEach((listener) => {
    listener(state);
  });
}

function sanitizeNextPath(nextPath: string): string {
  return nextPath.startsWith('/') && !nextPath.startsWith('//') ? nextPath : '/';
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function getGoogleClientId(): string {
  return process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() || '';
}

export function canUseGoogleIdentity(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    getGoogleClientId() &&
      window.isSecureContext &&
      window.crypto &&
      window.crypto.subtle,
  );
}

export async function generateNoncePair(): Promise<{
  rawNonce: string;
  hashedNonce: string;
}> {
  const randomBytes = new Uint8Array(32);
  window.crypto.getRandomValues(randomBytes);
  const rawNonce = bytesToHex(randomBytes);
  const encodedNonce = new TextEncoder().encode(rawNonce);
  const hashBuffer = await window.crypto.subtle.digest('SHA-256', encodedNonce);
  const hashedNonce = bytesToHex(new Uint8Array(hashBuffer));
  return { rawNonce, hashedNonce };
}

export function setPendingGoogleNextPath(nextPath: string): void {
  activeNextPath = sanitizeNextPath(nextPath);
}

export function subscribeGoogleSignInState(listener: StateListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Identity Services requires a browser.'));
  }

  if (window.google?.accounts?.id) {
    return Promise.resolve();
  }

  if (scriptLoadPromise) {
    return scriptLoadPromise;
  }

  scriptLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-gis-loader="1"]',
    );

    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      scriptLoadPromise = null;
      reject(new Error('Timed out loading Google Sign-In.'));
    }, GIS_LOAD_TIMEOUT_MS);

    const finishOk = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      if (window.google?.accounts?.id) {
        resolve();
      } else {
        scriptLoadPromise = null;
        reject(new Error('Google Identity Services failed to initialize.'));
      }
    };

    const finishErr = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      scriptLoadPromise = null;
      reject(new Error('Unable to load Google Sign-In script.'));
    };

    if (existing) {
      existing.addEventListener('load', finishOk, { once: true });
      existing.addEventListener('error', finishErr, { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.setAttribute('data-gis-loader', '1');
    script.addEventListener('load', finishOk, { once: true });
    script.addEventListener('error', finishErr, { once: true });
    document.head.appendChild(script);
  });

  return scriptLoadPromise;
}

function initializeWithNonce(clientId: string, rawNonce: string, hashedNonce: string): void {
  const gis = window.google?.accounts?.id;
  if (!gis) return;
  activeRawNonce = rawNonce;
  initializedClientId = clientId;
  gis.initialize({
    client_id: clientId,
    callback: (response) => {
      void handleGlobalCredentialResponse(response);
    },
    nonce: hashedNonce,
    ux_mode: 'popup',
    context: 'signin',
    itp_support: true,
    use_fedcm_for_prompt: true,
  });
}

async function rotateNonceInBackground(clientId: string): Promise<void> {
  try {
    const { rawNonce, hashedNonce } = await generateNoncePair();
    initializeWithNonce(clientId, rawNonce, hashedNonce);
  } catch {
    // Next sign-in will re-initialize cleanly if rotation fails
    initializedClientId = null;
    readyPromise = null;
  }
}

async function handleGlobalCredentialResponse(
  response: GoogleCredentialResponse,
): Promise<void> {
  if (exchangeInFlight) return;
  const credential = response?.credential;
  if (!credential) {
    broadcast({
      busy: false,
      error: 'Google did not return a valid sign-in credential.',
      completedNextPath: null,
    });
    return;
  }

  const client = getSupabaseBrowserAuthClient();
  if (!client) {
    broadcast({
      busy: false,
      error: 'Authentication is not configured on this environment.',
      completedNextPath: null,
    });
    return;
  }

  const usedRawNonce = activeRawNonce;
  const clientId = getGoogleClientId();
  const targetNextPath = activeNextPath;

  exchangeInFlight = true;
  broadcast({ busy: true, error: null, completedNextPath: null });

  try {
    const { data, error } = await client.auth.signInWithIdToken({
      provider: 'google',
      token: credential,
      nonce: usedRawNonce,
    });

    if (clientId) {
      void rotateNonceInBackground(clientId);
    }

    if (error) {
      broadcast({
        busy: false,
        error: error.message,
        completedNextPath: null,
      });
      return;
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

    broadcast({
      busy: false,
      error: null,
      completedNextPath: targetNextPath,
    });
  } catch {
    broadcast({
      busy: false,
      error: 'Unable to complete Google sign-in. Please try again.',
      completedNextPath: null,
    });
  } finally {
    exchangeInFlight = false;
  }
}

export async function ensureGoogleIdentityReady(): Promise<void> {
  const clientId = getGoogleClientId();
  if (!clientId || !canUseGoogleIdentity()) {
    throw new Error('Google Identity Services is unavailable in this environment.');
  }

  if (initializedClientId === clientId && window.google?.accounts?.id) {
    return;
  }

  if (readyPromise) {
    return readyPromise;
  }

  readyPromise = (async () => {
    try {
      await loadGoogleIdentityScript();
      const { rawNonce, hashedNonce } = await generateNoncePair();
      initializeWithNonce(clientId, rawNonce, hashedNonce);
    } catch (err) {
      readyPromise = null;
      initializedClientId = null;
      throw err;
    }
  })();

  return readyPromise;
}

export function renderGoogleSignInButton(
  container: HTMLElement,
  widthPx: number,
): void {
  const gis = window.google?.accounts?.id;
  if (!gis) return;
  const clampedWidth = Math.max(200, Math.min(400, Math.floor(widthPx)));
  container.innerHTML = '';
  gis.renderButton(container, {
    type: 'standard',
    theme: 'outline',
    size: 'large',
    text: 'continue_with',
    shape: 'pill',
    logo_alignment: 'center',
    width: clampedWidth,
  });
}

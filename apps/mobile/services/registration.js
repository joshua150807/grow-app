import { supabase } from './supabaseClient';

const REQUEST_TIMEOUT_MS = 15_000;

// Account that was created in this app session but has no profile yet, because the last step
// failed. A retry with the same credentials continues there instead of ending in "email taken".
let pendingAccount = null;

function registrationError(code) {
  const error = new Error(`Registration failed: ${code}`);
  error.code = code;
  return error;
}

async function postRegistration(path, body, accessToken) {
  const base = (process.env.EXPO_PUBLIC_API_URL || '').replace(/\/+$/, '');
  const target = new URL(`${base}/v1/auth/registration/${path}`);
  if (target.protocol !== 'https:' || target.username || target.password) {
    throw registrationError('API_NOT_CONFIGURED');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(target.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (response.ok) return;

    const payload = await response.json().catch(() => null);
    throw registrationError(payload?.error?.code ?? 'UNKNOWN');
  } finally {
    clearTimeout(timer);
  }
}

function getSignUpErrorCode(error) {
  const message = error?.message?.toLowerCase() || '';

  if (message.includes('already registered') || message.includes('already been registered')) {
    return 'EMAIL_TAKEN';
  }
  if (message.includes('password')) return 'WEAK_PASSWORD';
  if (message.includes('rate limit')) return 'RATE_LIMITED';
  return 'SIGN_UP_FAILED';
}

async function getPendingAccessToken(email, password) {
  if (pendingAccount?.email !== email || pendingAccount.password !== password) return null;

  const { data } = await supabase.auth.getSession();
  return data?.session?.user?.id === pendingAccount.userId ? data.session.access_token : null;
}

/** Creates the auth account and its profile. Throws an error with a `code` when a step fails. */
export async function registerAccount({ username, email, password }) {
  let accessToken = await getPendingAccessToken(email, password);

  if (!accessToken) {
    await postRegistration('check', { username, email });

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { username } },
    });

    if (error || !data?.user) throw registrationError(getSignUpErrorCode(error));
    if (!data.session?.access_token) throw registrationError('SESSION_MISSING');

    accessToken = data.session.access_token;
    pendingAccount = { email, password, userId: data.user.id };
  }

  await postRegistration('complete', { username }, accessToken);
  pendingAccount = null;
}

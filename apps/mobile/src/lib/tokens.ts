// What the phone remembers about signing in, in expo-secure-store (encrypted
// with an Android Keystore key, excluded from backups):
//   - the last email, so a trusted phone opens on "Welcome back"
//   - one device token per email (dev and prod users can both stay trusted)
//   - the session token (30 days; the app lock gates using it)
// Tokens are read once at launch and kept in memory for the API client.
import * as SecureStore from "expo-secure-store";

const EMAIL_KEY = "kh_email";
const SESSION_KEY = "kh_session";
/** Secure-store keys allow only [A-Za-z0-9._-]. */
const deviceKey = (email: string) => `kh_device_${email.replace(/[^A-Za-z0-9._-]/g, "_")}`;

interface Tokens {
  email: string | null;
  session: string | null;
  device: string | null;
}

const mem: Tokens = { email: null, session: null, device: null };

/** For the API client's headers. */
export const currentTokens = () => ({
  session: mem.session ?? undefined,
  device: mem.device ?? undefined,
});

export const rememberedEmail = () => mem.email;
export const hasSession = () => !!mem.session;

/** At launch: everything into memory. */
export async function loadTokens(): Promise<Tokens> {
  const [email, session] = await Promise.all([
    SecureStore.getItemAsync(EMAIL_KEY),
    SecureStore.getItemAsync(SESSION_KEY),
  ]);
  mem.email = email;
  mem.session = session;
  mem.device = email ? await SecureStore.getItemAsync(deviceKey(email)) : null;
  return { ...mem };
}

/** Before /auth/start or /auth/pin: present this email's device token, if the phone has one. */
export async function presentDeviceFor(email: string) {
  mem.device = await SecureStore.getItemAsync(deviceKey(email));
}

/** After /auth/pin or /auth/pin/reset. */
export async function saveSignIn(email: string, tokens: { device: string; session: string }) {
  mem.email = email;
  mem.device = tokens.device;
  mem.session = tokens.session;
  await Promise.all([
    SecureStore.setItemAsync(EMAIL_KEY, email),
    SecureStore.setItemAsync(deviceKey(email), tokens.device),
    SecureStore.setItemAsync(SESSION_KEY, tokens.session),
  ]);
}

/** Signed out or expired. The device stays trusted ("Welcome back" next time). */
export async function clearSession() {
  mem.session = null;
  await SecureStore.deleteItemAsync(SESSION_KEY);
}

/** This phone was revoked or lost trust: next sign-in starts from the email. */
export async function forgetDevice() {
  const email = mem.email;
  mem.session = null;
  mem.device = null;
  mem.email = null;
  await Promise.all([
    SecureStore.deleteItemAsync(SESSION_KEY),
    SecureStore.deleteItemAsync(EMAIL_KEY),
    email ? SecureStore.deleteItemAsync(deviceKey(email)) : Promise.resolve(),
  ]);
}

/** "Not you?" on Welcome back: forget the email but keep its device trusted. */
export async function forgetEmail() {
  mem.email = null;
  await SecureStore.deleteItemAsync(EMAIL_KEY);
}

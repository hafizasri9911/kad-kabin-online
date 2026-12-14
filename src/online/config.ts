const apiKey = import.meta.env.VITE_FIREBASE_API_KEY as string | undefined;
const authDomain = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined;
const databaseURL = import.meta.env.VITE_FIREBASE_DATABASE_URL as string | undefined;
const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined;
const appId = import.meta.env.VITE_FIREBASE_APP_ID as string | undefined;

export const USE_FIREBASE_EMULATOR =
  import.meta.env.VITE_USE_FIREBASE_EMULATOR === 'true';

export const FIREBASE_CONFIG = {
  apiKey: apiKey ?? '',
  authDomain: authDomain ?? '',
  databaseURL: databaseURL ?? '',
  projectId: projectId ?? '',
  appId: appId ?? '',
};

export const isFirebaseConfigured = Boolean(
  apiKey && databaseURL && projectId
);

export function getIceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ];

  const turnUrl = import.meta.env.VITE_TURN_URL as string | undefined;
  const turnUsername = import.meta.env.VITE_TURN_USERNAME as string | undefined;
  const turnCredential = import.meta.env.VITE_TURN_CREDENTIAL as string | undefined;

  if (turnUrl) {
    const urls = turnUrl
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (urls.length > 0) {
      servers.push({
        urls: urls.length === 1 ? urls[0] : urls,
        ...(turnUsername ? { username: turnUsername } : {}),
        ...(turnCredential ? { credential: turnCredential } : {}),
      });
    }
  }

  return servers;
}

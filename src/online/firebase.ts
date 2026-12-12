import { getApps, initializeApp } from 'firebase/app';
import {
  browserSessionPersistence,
  connectAuthEmulator,
  getAuth,
  setPersistence,
  signInAnonymously,
} from 'firebase/auth';
import {
  connectDatabaseEmulator,
  getDatabase,
  type Database,
} from 'firebase/database';
import { FIREBASE_CONFIG, isFirebaseConfigured, USE_FIREBASE_EMULATOR } from './config';

export interface FirebaseContext {
  db: Database;
  uid: string;
}

let cachedPromise: Promise<FirebaseContext> | null = null;

export function getFirebase(): Promise<FirebaseContext> {
  if (cachedPromise) return cachedPromise;

  cachedPromise = (async () => {
    if (!isFirebaseConfigured) {
      throw new Error('Firebase belum dikonfigurasi.');
    }

    const app = getApps()[0] ?? initializeApp(FIREBASE_CONFIG);
    const auth = getAuth(app);
    const db = getDatabase(app);

    if (USE_FIREBASE_EMULATOR) {
      try {
        connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
      } catch {
        // Already connected
      }
      try {
        connectDatabaseEmulator(db, '127.0.0.1', 9000);
      } catch {
        // Already connected
      }
    }

    await setPersistence(auth, browserSessionPersistence);

    if (!auth.currentUser) {
      const cred = await signInAnonymously(auth);
      return { db, uid: cred.user.uid };
    }

    return { db, uid: auth.currentUser.uid };
  })().catch((err) => {
    cachedPromise = null;
    throw err;
  });

  return cachedPromise;
}

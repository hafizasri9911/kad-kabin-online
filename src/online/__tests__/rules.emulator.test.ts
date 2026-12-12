import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { connectDatabaseEmulator, get, getDatabase, push, ref, set } from 'firebase/database';
import { afterAll, describe, expect, it } from 'vitest';
import { BOT_PROFILES } from '../../engine/rules';
import type { SeatInfo } from '../../engine/types';
import { createRoom, joinRoom, setBotCount, startGame } from '../roomApi';

const hasEmulator = Boolean(process.env.FIREBASE_DATABASE_EMULATOR_HOST);

describe.skipIf(!hasEmulator)('Firebase RTDB Security Rules', () => {
  const apps: FirebaseApp[] = [];

  function makeApp(name: string) {
    const app = initializeApp(
      {
        apiKey: 'demo-key',
        authDomain: 'demo-kabin.firebaseapp.com',
        databaseURL: 'https://demo-kabin-default-rtdb.firebaseio.com',
        projectId: 'demo-kabin',
        appId: 'demo-app',
      },
      name
    );
    apps.push(app);
    const auth = getAuth(app);
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    const db = getDatabase(app);
    connectDatabaseEmulator(db, '127.0.0.1', 9000);
    return { auth, db };
  }

  afterAll(async () => {
    await Promise.all(apps.map((app) => deleteApp(app)));
  });

  it('enforces room, hand, hostPrivate, state, and action permissions', async () => {
    const host = makeApp('test-host');
    const guest = makeApp('test-guest');

    const hostCred = await signInAnonymously(host.auth);
    const guestCred = await signInAnonymously(guest.auth);
    const hostUid = hostCred.user.uid;
    const guestUid = guestCred.user.uid;

    const code = await createRoom(host.db, hostUid, 'Ali');
    await setBotCount(host.db, code, 1);
    await joinRoom(guest.db, code, guestUid, 'Budi');

    const seats: SeatInfo[] = [
      { id: hostUid, name: 'Ali', isHuman: true, avatarColor: '#10b981' },
      { id: guestUid, name: 'Budi', isHuman: true, avatarColor: '#38bdf8' },
      {
        id: 'bot-1',
        name: BOT_PROFILES[0].name,
        isHuman: false,
        avatarColor: BOT_PROFILES[0].avatarColor,
      },
    ];

    await startGame(host.db, code, seats, 1);

    // Guest CAN read public state and own hand
    const stateSnap = await get(ref(guest.db, `rooms/${code}/state`));
    expect(stateSnap.exists()).toBe(true);

    const guestHandSnap = await get(ref(guest.db, `rooms/${code}/hands/${guestUid}`));
    expect(guestHandSnap.exists()).toBe(true);

    // Guest CANNOT read host's hand, hostPrivate, or actions
    await expect(get(ref(guest.db, `rooms/${code}/hands/${hostUid}`))).rejects.toThrow();
    await expect(get(ref(guest.db, `rooms/${code}/hostPrivate`))).rejects.toThrow();
    await expect(get(ref(guest.db, `rooms/${code}/actions`))).rejects.toThrow();

    // Guest CANNOT write state
    await expect(set(ref(guest.db, `rooms/${code}/state`), { json: '{}', version: 99 })).rejects.toThrow();

    // Guest CAN push action with own uid, CANNOT push action with host uid
    await expect(
      push(ref(guest.db, `rooms/${code}/actions`), { uid: guestUid, cardId: 'spades-14', ts: 1 })
    ).resolves.toBeTruthy();

    await expect(
      push(ref(guest.db, `rooms/${code}/actions`), { uid: hostUid, cardId: 'spades-14', ts: 1 })
    ).rejects.toThrow();
  }, 20000);
});

import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { connectDatabaseEmulator, get, getDatabase, push, ref, remove, set } from 'firebase/database';
import { afterAll, describe, expect, it } from 'vitest';
import { BOT_PROFILES } from '../../engine/rules';
import type { SeatInfo } from '../../engine/types';
import {
  adminDeleteRoom,
  createRoom,
  joinRoom,
  kickMember,
  loginAdmin,
  recordOnlineGameResult,
  returnRoomToLobby,
  RoomPasswordRequiredError,
  sendChatMessage,
  sendEmojiReaction,
  setBotCount,
  setRoomPassword,
  setRoomRandomSeats,
  setupInitialAdminPin,
  startGame,
} from '../roomApi';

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

    // Empty name is rejected before creating or joining rooms
    await expect(createRoom(host.db, hostUid, '   ')).rejects.toThrow();
    await expect(joinRoom(guest.db, code, guestUid, '   ')).rejects.toThrow();

    // Random seat toggle: Host CAN change randomSeats, Guest CANNOT
    await expect(setRoomRandomSeats(host.db, code, false)).resolves.toBeUndefined();
    await expect(setRoomRandomSeats(guest.db, code, true)).rejects.toThrow();

    // Mid-game spectator join: allowed when status === 'playing', sees state, cannot see host/guest hands or hostPrivate
    const spectator = makeApp('test-spectator');
    const spectatorCred = await signInAnonymously(spectator.auth);
    const spectatorUid = spectatorCred.user.uid;

    await expect(joinRoom(spectator.db, code, spectatorUid, 'Haziq')).resolves.toBe(code);
    const specStateSnap = await get(ref(spectator.db, `rooms/${code}/state`));
    expect(specStateSnap.exists()).toBe(true);
    await expect(get(ref(spectator.db, `rooms/${code}/hands/${hostUid}`))).rejects.toThrow();
    await expect(get(ref(spectator.db, `rooms/${code}/hostPrivate`))).rejects.toThrow();

    // Host can return room to lobby (preserving members including mid-game spectator)
    await expect(returnRoomToLobby(host.db, code)).resolves.toBeUndefined();
    const metaAfterReturn = await get(ref(host.db, `rooms/${code}/meta/status`));
    expect(metaAfterReturn.val()).toBe('lobby');
    const specMemberSnap = await get(ref(spectator.db, `rooms/${code}/members/${spectatorUid}`));
    expect(specMemberSnap.exists()).toBe(true);

    // Non-host CANNOT join using the online host's exact name
    const impostor = makeApp('test-impostor');
    const impostorCred = await signInAnonymously(impostor.auth);
    await expect(joinRoom(impostor.db, code, impostorCred.user.uid, 'ali')).rejects.toThrow();

    // Non-host CANNOT kick another member, Host CAN kick a member
    await expect(kickMember(guest.db, code, spectatorUid)).rejects.toThrow();
    await expect(kickMember(host.db, code, spectatorUid)).resolves.toBeUndefined();
    const kickedSnap = await get(ref(host.db, `rooms/${code}/members/${spectatorUid}`));
    expect(kickedSnap.exists()).toBe(false);

    // Room list directory is readable by signed-in users (without leaking hands/hostPrivate)
    const listSnap = await get(ref(impostor.db, `roomList/${code}`));
    expect(listSnap.exists()).toBe(true);
    expect(listSnap.val().hostName).toBe('Ali');

    // Emojis: member CAN write own emoji slot, CANNOT write another uid's slot; non-member CANNOT read/write
    await expect(sendEmojiReaction(guest.db, code, guestUid, 'Budi', '🔥')).resolves.toBeUndefined();
    await expect(
      set(ref(guest.db, `rooms/${code}/emojis/${hostUid}`), { id: 'e1', uid: hostUid, name: 'Ali', emoji: '😂', ts: 1 })
    ).rejects.toThrow();
    await expect(get(ref(impostor.db, `rooms/${code}/emojis`))).rejects.toThrow();

    // Chat: member CAN send & read messages, CANNOT forge another uid, empty/oversized rejected, non-member blocked
    await expect(
      sendChatMessage(guest.db, code, guestUid, 'Budi', '#38bdf8', 'Jangan kabin!')
    ).resolves.toBeUndefined();
    const chatSnap = await get(ref(host.db, `rooms/${code}/chat`));
    expect(chatSnap.exists()).toBe(true);
    await expect(
      push(ref(guest.db, `rooms/${code}/chat`), { uid: hostUid, name: 'Ali', avatarColor: '#10b981', text: 'palsu', ts: 1 })
    ).rejects.toThrow();
    await expect(
      push(ref(guest.db, `rooms/${code}/chat`), { uid: guestUid, name: 'Budi', avatarColor: '#38bdf8', text: '', ts: 1 })
    ).rejects.toThrow();
    await expect(
      push(ref(guest.db, `rooms/${code}/chat`), { uid: guestUid, name: 'Budi', avatarColor: '#38bdf8', text: 'a'.repeat(205), ts: 1 })
    ).rejects.toThrow();
    await expect(get(ref(impostor.db, `rooms/${code}/chat`))).rejects.toThrow();

    // Admin PIN & Delete Rules: first setup succeeds, PIN cannot be read or overwritten,
    // wrong PIN fails, non-admin (even Host!) cannot delete room, Admin CAN delete room
    const adminApp = makeApp('test-admin');
    const adminCred = await signInAnonymously(adminApp.auth);
    const adminUid = adminCred.user.uid;

    await expect(setupInitialAdminPin(adminApp.db, adminUid, '9988')).resolves.toBeUndefined();
    await expect(get(ref(guest.db, 'adminConfig'))).rejects.toThrow();
    await expect(get(ref(adminApp.db, 'adminConfig'))).rejects.toThrow();
    await expect(set(ref(guest.db, 'adminConfig'), { pin: '1111' })).rejects.toThrow();
    await expect(loginAdmin(guest.db, guestUid, '0000')).rejects.toThrow();

    // Even room Host cannot permanently delete rooms/$code tree without Admin access
    await expect(remove(ref(host.db, `rooms/${code}`))).rejects.toThrow();

    // Password-protected rooms: block missing/wrong password, protect secret, allow correct password
    const lockedCode = await createRoom(host.db, hostUid, 'Ali', 'rahsia123');
    const guest2 = makeApp('test-locked-guest');
    const guest2Cred = await signInAnonymously(guest2.auth);
    const guest2Uid = guest2Cred.user.uid;

    await expect(get(ref(guest2.db, `rooms/${lockedCode}/secret`))).rejects.toThrow();
    await expect(joinRoom(guest2.db, lockedCode, guest2Uid, 'Zaki')).rejects.toThrow(
      RoomPasswordRequiredError
    );
    await expect(joinRoom(guest2.db, lockedCode, guest2Uid, 'Zaki', 'salah999')).rejects.toThrow(
      'Kata laluan bilik salah.'
    );
    await expect(
      joinRoom(guest2.db, lockedCode, guest2Uid, 'Zaki', 'rahsia123')
    ).resolves.toBe(lockedCode);

    // Host can disable room password later, allowing open join without password
    await expect(setRoomPassword(host.db, lockedCode, null)).resolves.toBeUndefined();
    const guest3 = makeApp('test-unlocked-guest');
    const guest3Cred = await signInAnonymously(guest3.auth);
    await expect(joinRoom(guest3.db, lockedCode, guest3Cred.user.uid, 'Farah')).resolves.toBe(
      lockedCode
    );

    // Player stats tracking with aliases across name changes + Admin-only leaderboard read
    const finishedMockState = {
      ...(await startGame(host.db, code, seats, 2)),
      gameId: 'stat-g1',
      phase: 'game_over' as const,
      players: [
        { id: hostUid, name: 'Ali', isHuman: true, avatarColor: '#10b981', hand: [], status: 'safe' as const, safeOrder: 1 },
        { id: guestUid, name: 'BudiBaru', isHuman: true, avatarColor: '#38bdf8', hand: [], status: 'kabin' as const, safeOrder: null },
      ],
    };
    const memSnap = await get(ref(host.db, `rooms/${code}/members`));
    await expect(
      recordOnlineGameResult(host.db, code, finishedMockState, memSnap.val() ?? {}, null)
    ).resolves.toBeTruthy();

    // Non-admin CANNOT read full /playerStats leaderboard; Admin CAN read it
    await expect(get(ref(guest.db, 'playerStats'))).rejects.toThrow();
    const adminStatsSnap = await get(ref(adminApp.db, 'playerStats'));
    expect(adminStatsSnap.exists()).toBe(true);

    // Admin CAN permanently delete rooms/$code and roomList/$code
    await expect(adminDeleteRoom(adminApp.db, code)).resolves.toBeUndefined();
    await expect(adminDeleteRoom(adminApp.db, lockedCode)).resolves.toBeUndefined();
    const deletedMetaSnap = await get(ref(adminApp.db, `rooms/${code}/meta`));
    const deletedListSnap = await get(ref(adminApp.db, `roomList/${code}`));
    expect(deletedMetaSnap.exists()).toBe(false);
    expect(deletedListSnap.exists()).toBe(false);
  }, 25000);
});

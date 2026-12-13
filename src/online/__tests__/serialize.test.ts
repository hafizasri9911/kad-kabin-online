import { describe, expect, it } from 'vitest';
import { BOT_PROFILES, createGameFromSeats, getValidCards, playCard, resolveRound } from '../../engine/rules';
import type { SeatInfo } from '../../engine/types';
import { dedupeRoomMembers, findRedundantMemberIds, shuffleSeats, type RoomMember } from '../roomApi';
import { buildViewState, toPublicState } from '../serialize';

describe('Online State Serialization', () => {
  const seats: SeatInfo[] = [
    { id: 'uid-ali', name: 'Ali', isHuman: true, avatarColor: '#10b981' },
    { id: 'uid-budi', name: 'Budi', isHuman: true, avatarColor: '#38bdf8' },
    { id: 'bot-1', name: BOT_PROFILES[0].name, isHuman: false, avatarColor: BOT_PROFILES[0].avatarColor },
  ];

  it('strips opponent hands while preserving my hand and matching getValidCards', () => {
    const full = createGameFromSeats(seats);
    const opener = full.players[full.currentTurnIndex];
    const pub = toPublicState(full, 1);

    expect(pub.version).toBe(1);
    for (const p of pub.players) {
      expect(p.revealedHand).toBeUndefined();
      expect(p.handCount).toBeGreaterThan(0);
    }

    const myHand = opener.hand;
    const view = buildViewState(pub, opener.id, myHand);

    // My hand is real
    const viewMe = view.players.find((p) => p.id === opener.id)!;
    expect(viewMe.hand).toEqual(myHand);

    // Opponents only have hidden placeholders matching handCount
    for (const p of view.players) {
      if (p.id !== opener.id) {
        expect(p.hand.every((c) => c.id.startsWith(`hidden-${p.id}-`))).toBe(true);
      }
    }

    // getValidCards on view matches getValidCards on full state
    expect(getValidCards(view, opener.id)).toEqual(getValidCards(full, opener.id));
  });

  it('reveals all hands in public state when phase is game_over', () => {
    let state = createGameFromSeats(seats);
    while (state.phase !== 'game_over') {
      if (state.phase === 'round_resolving') {
        state = resolveRound(state);
      } else {
        const cur = state.players[state.currentTurnIndex];
        const valid = getValidCards(state, cur.id);
        state = playCard(state, cur.id, valid[0].id);
      }
    }

    const pub = toPublicState(state, 99);
    for (let i = 0; i < pub.players.length; i++) {
      expect(pub.players[i].revealedHand).toEqual(state.players[i].hand);
    }

    const view = buildViewState(pub, 'uid-ali', state.players[0].hand);
    expect(view.players.map((p) => p.hand)).toEqual(state.players.map((p) => p.hand));
  });

  it('builds a clean spectator view without a seated hand and reveals cards at game_over', () => {
    const full = createGameFromSeats(seats);
    const pubPlaying = toPublicState(full, 1);
    const spectatorView = buildViewState(pubPlaying, 'uid-spectator', []);

    expect(spectatorView.players.find((p) => p.id === 'uid-spectator')).toBeUndefined();
    expect(spectatorView.players).toHaveLength(3);
    for (const p of spectatorView.players) {
      expect(p.hand.every((c) => c.id.startsWith(`hidden-${p.id}-`))).toBe(true);
    }

    let state = full;
    while (state.phase !== 'game_over') {
      if (state.phase === 'round_resolving') {
        state = resolveRound(state);
      } else {
        const cur = state.players[state.currentTurnIndex];
        const valid = getValidCards(state, cur.id);
        state = playCard(state, cur.id, valid[0].id);
      }
    }
    const pubOver = toPublicState(state, 50);
    const spectatorOver = buildViewState(pubOver, 'uid-spectator', []);
    expect(spectatorOver.players.map((p) => p.hand)).toEqual(state.players.map((p) => p.hand));
  });

  it('shuffleSeats preserves all seats and avoids repeating previous order when >= 3 seats', () => {
    const fourSeats: SeatInfo[] = [
      { id: 'u1', name: 'Ali', isHuman: true, avatarColor: '#10b981' },
      { id: 'u2', name: 'Budi', isHuman: true, avatarColor: '#38bdf8' },
      { id: 'u3', name: 'Aina', isHuman: true, avatarColor: '#ec4899' },
      { id: 'bot-1', name: 'Amir', isHuman: false, avatarColor: '#f59e0b' },
    ];
    const prevIds = fourSeats.map((s) => s.id);
    // Use constant rng returning 0.9999 so pure Fisher-Yates without swap would keep original order
    const shuffled = shuffleSeats(fourSeats, prevIds, () => 0.9999);

    expect(shuffled).toHaveLength(4);
    expect(new Set(shuffled.map((s) => s.id))).toEqual(new Set(prevIds));
    expect(shuffled.map((s) => s.id)).not.toEqual(prevIds);
  });

  it('dedupeRoomMembers & findRedundantMemberIds collapse same clientId or same name while keeping host and newest online entry', () => {
    const members: Record<string, RoomMember> = {
      'uid-host': { name: 'Faizal', avatarColor: '#10b981', joinedAt: 100, online: true, clientId: 'cid-host' },
      'uid-aina-old': { name: 'Aina', avatarColor: '#38bdf8', joinedAt: 200, online: false, clientId: 'cid-aina' },
      'uid-aina-new': { name: 'Aina', avatarColor: '#38bdf8', joinedAt: 500, online: true, clientId: 'cid-aina' },
      'uid-budi-wa': { name: 'budi', avatarColor: '#f59e0b', joinedAt: 300, online: true, clientId: 'cid-wa' },
      'uid-budi-safari': { name: 'Budi', avatarColor: '#f59e0b', joinedAt: 600, online: true, clientId: 'cid-safari' },
      'uid-faizal-clone': { name: 'faizal', avatarColor: '#ec4899', joinedAt: 700, online: true, clientId: 'cid-other' },
    };

    const kept = dedupeRoomMembers(members, 'uid-host');
    expect(kept.map(([id]) => id)).toEqual(['uid-host', 'uid-aina-new', 'uid-budi-safari']);

    const redundant = findRedundantMemberIds(members, 'uid-host');
    expect(new Set(redundant)).toEqual(new Set(['uid-aina-old', 'uid-budi-wa', 'uid-faizal-clone']));
  });
});

import { describe, expect, it } from 'vitest';
import { BOT_PROFILES, createGameFromSeats, getValidCards, playCard, resolveRound } from '../../engine/rules';
import type { SeatInfo } from '../../engine/types';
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
});

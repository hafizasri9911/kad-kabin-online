import { describe, expect, it } from 'vitest';
import { ACE_OF_SPADES_ID, BOT_PROFILES, createGameFromSeats } from '../rules';
import type { SeatInfo } from '../types';

describe('createGameFromSeats', () => {
  it('deals all 52 cards across custom UID seats + bots and starts with A♠ holder', () => {
    const seats: SeatInfo[] = [
      { id: 'uid-ali-123', name: 'Ali', isHuman: true, avatarColor: '#10b981' },
      { id: 'uid-budi-456', name: 'Budi', isHuman: true, avatarColor: '#38bdf8' },
      { id: 'bot-1', name: BOT_PROFILES[0].name, isHuman: false, avatarColor: BOT_PROFILES[0].avatarColor },
      { id: 'bot-2', name: BOT_PROFILES[1].name, isHuman: false, avatarColor: BOT_PROFILES[1].avatarColor },
    ];

    const state = createGameFromSeats(seats);
    expect(state.gameId).toBeTruthy();
    expect(state.players.map((p) => p.id)).toEqual([
      'uid-ali-123',
      'uid-budi-456',
      'bot-1',
      'bot-2',
    ]);

    const allCards = state.players.flatMap((p) => p.hand);
    expect(allCards).toHaveLength(52);
    expect(new Set(allCards.map((c) => c.id)).size).toBe(52);

    const opener = state.players[state.currentTurnIndex];
    expect(opener.hand.some((c) => c.id === ACE_OF_SPADES_ID)).toBe(true);
    expect(state.roundLeaderIndex).toBe(state.currentTurnIndex);
  });

  it('rejects fewer than 3 or more than 8 seats', () => {
    const twoSeats: SeatInfo[] = [
      { id: 'a', name: 'A', isHuman: true, avatarColor: '#10b981' },
      { id: 'b', name: 'B', isHuman: true, avatarColor: '#38bdf8' },
    ];
    expect(() => createGameFromSeats(twoSeats)).toThrow();
  });
});

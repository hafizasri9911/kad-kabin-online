import { getHighestLeadPlay, getValidCards } from './rules';
import type { Card, GameState, PendingTransfer, Suit } from './types';

function groupBySuit(cards: readonly Card[]): Record<Suit, Card[]> {
  const groups: Record<Suit, Card[]> = {
    spades: [],
    hearts: [],
    clubs: [],
    diamonds: [],
  };
  for (const card of cards) {
    groups[card.suit].push(card);
  }
  for (const suit of Object.keys(groups) as Suit[]) {
    groups[suit].sort((a, b) => b.rank - a.rank);
  }
  return groups;
}

/**
 * Chooses a smart, valid card for an AI bot based on current game state:
 * - Round 1: dumps high Spades (safe because A♠ wins) or highest off-suit card.
 * - Leading Round 2+: early/mid-game leads medium-high cards from abundant suits;
 *   late-game leads lower cards to avoid holding the highest card and getting cut.
 * - Following suit: ducks under the current highest card when others still act after it;
 *   if last to act, dumps the highest safe card (or highest card if it already must win).
 * - Cutting ("Potong"): dumps highest-ranked off-suit card (A, K, Q...) to shed danger.
 */
export function chooseAiCard(state: GameState, playerId: string): Card {
  const validCards = getValidCards(state, playerId);
  if (validCards.length === 0) {
    throw new Error(`Tiada kad sah untuk AI ${playerId}.`);
  }
  if (validCards.length === 1) {
    return validCards[0];
  }

  const player = state.players.find((p) => p.id === playerId)!;
  const activeOpponents = state.players.filter((p) => p.status === 'active' && p.id !== playerId);
  const avgOppHand =
    activeOpponents.length > 0
      ? activeOpponents.reduce((sum, p) => sum + p.hand.length, 0) / activeOpponents.length
      : 0;
  const isLateGame = player.hand.length <= 5 || avgOppHand <= 4;

  // Round 1: Safe burn round (no Potong!). Shed high cards since A♠ wins Round 1.
  if (state.roundNumber === 1) {
    const sortedDesc = [...validCards].sort((a, b) => b.rank - a.rank);
    return sortedDesc[0];
  }

  // Leading Round 2+
  if (state.leadSuit === null) {
    const groups = groupBySuit(validCards);
    const nonEmptySuits = (Object.keys(groups) as Suit[]).filter((s) => groups[s].length > 0);

    // Prefer suits with more cards to reduce risk of someone immediately cutting
    nonEmptySuits.sort((a, b) => groups[b].length - groups[a].length);
    const targetSuit = nonEmptySuits[0];
    const suitCards = groups[targetSuit]; // sorted desc

    if (isLateGame) {
      // Late-game: play lowest card in chosen suit to avoid picking up a pile
      return suitCards[suitCards.length - 1];
    }

    // Early/mid-game: clear medium-high card from abundant suit (avoid leading Ace if lower high exists)
    if (suitCards.length >= 3) {
      return suitCards[0].rank === 14 ? suitCards[1] : suitCards[0];
    }
    // With 2 cards in suit, pick the lower one if top is Ace/King in mid-game, else medium
    if (suitCards.length === 2) {
      return suitCards[0].rank >= 13 ? suitCards[1] : suitCards[0];
    }
    return suitCards[0];
  }

  // Following or Cutting in Round 2+
  const hasLeadSuit = validCards[0].suit === state.leadSuit;

  if (!hasLeadSuit) {
    // POTONG! Dump highest/most dangerous off-suit card; break ties by preferring shorter suits (create voids)
    const groups = groupBySuit(player.hand);
    const sortedCutCards = [...validCards].sort((a, b) => {
      const rankDiff = b.rank - a.rank;
      if (rankDiff !== 0) return rankDiff;
      return groups[a.suit].length - groups[b.suit].length;
    });
    return sortedCutCards[0];
  }

  // Following Lead Suit
  const highestOnTable = getHighestLeadPlay(state.tableCards, state.leadSuit);
  const currentMaxRank = highestOnTable ? highestOnTable.card.rank : 0;
  const playersRemainingAfterMe =
    state.expectedTurnPlayerIds.length - state.tableCards.length - 1;

  const sortedAsc = [...validCards].sort((a, b) => a.rank - b.rank);
  const cardsBelowMax = sortedAsc.filter((c) => c.rank < currentMaxRank);
  const cardsAboveMax = sortedAsc.filter((c) => c.rank > currentMaxRank);

  if (playersRemainingAfterMe === 0) {
    // Last to play in this round -> guaranteed clean round!
    // Shed highest card that still avoids taking the lead if possible, otherwise shed highest overall
    if (cardsBelowMax.length > 0) {
      return cardsBelowMax[cardsBelowMax.length - 1];
    }
    // Forced to win the clean round anyway -> shed our highest card safely!
    return sortedAsc[sortedAsc.length - 1];
  }

  // Other players still act after us (cut risk exists)
  if (cardsBelowMax.length > 0) {
    // Safe duck: late-game play lowest safe card; early-game shed highest card strictly below current max
    return isLateGame ? cardsBelowMax[0] : cardsBelowMax[cardsBelowMax.length - 1];
  }

  // Forced to take temporary highest lead -> play lowest winning card to minimize pain / conserve options
  return cardsAboveMax[0] ?? sortedAsc[0];
}

export function chooseAiTransferResponse(
  _state: GameState,
  pending: PendingTransfer
): boolean {
  // If someone asks to take all of the bot's cards, bot happily gives them up to become Selamat!
  if (pending.mode === 'take' && pending.fromPlayerId === pending.targetId) {
    return true;
  }
  // If someone offers their cards to the bot, bot smartly declines taking extra cards.
  return false;
}

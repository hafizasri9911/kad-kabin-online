import { getHighestLeadPlay, getValidCards } from './rules';
import type { BotDifficulty, Card, GameState, PendingTransfer, Suit } from './types';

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

function getUnseenSuitInfo(state: GameState, ownHand: readonly Card[]) {
  const seenIds = new Set<string>();
  for (const c of ownHand) seenIds.add(c.id);
  for (const c of state.discardPile) seenIds.add(c.id);
  for (const tp of state.tableCards) seenIds.add(tp.card.id);

  const unseenRanksBySuit: Record<Suit, number[]> = {
    spades: [],
    hearts: [],
    clubs: [],
    diamonds: [],
  };

  for (const suit of ['spades', 'hearts', 'clubs', 'diamonds'] as const) {
    for (let rank = 2; rank <= 14; rank++) {
      if (!seenIds.has(`${suit}-${rank}`)) {
        unseenRanksBySuit[suit].push(rank);
      }
    }
  }

  return unseenRanksBySuit;
}

function isPlayerVoidIn(state: GameState, playerId: string, suit: Suit): boolean {
  const voids = state.knownVoidSuits?.[playerId];
  return Boolean(voids && voids.includes(suit));
}

function pickMediumCard(state: GameState, playerId: string, validCards: Card[]): Card {
  const player = state.players.find((p) => p.id === playerId)!;
  const activeOpponents = state.players.filter((p) => p.status === 'active' && p.id !== playerId);
  const avgOppHand =
    activeOpponents.length > 0
      ? activeOpponents.reduce((sum, p) => sum + p.hand.length, 0) / activeOpponents.length
      : 0;
  const isLateGame = player.hand.length <= 5 || avgOppHand <= 4;

  if (state.roundNumber === 1) {
    return [...validCards].sort((a, b) => b.rank - a.rank)[0];
  }

  if (state.leadSuit === null) {
    const groups = groupBySuit(validCards);
    const nonEmptySuits = (Object.keys(groups) as Suit[]).filter((s) => groups[s].length > 0);
    nonEmptySuits.sort((a, b) => groups[b].length - groups[a].length);
    const suitCards = groups[nonEmptySuits[0]];

    if (isLateGame) {
      return suitCards[suitCards.length - 1];
    }
    if (suitCards.length >= 3) {
      return suitCards[0].rank === 14 ? suitCards[1] : suitCards[0];
    }
    if (suitCards.length === 2) {
      return suitCards[0].rank >= 13 ? suitCards[1] : suitCards[0];
    }
    return suitCards[0];
  }

  const hasLeadSuit = validCards[0].suit === state.leadSuit;
  if (!hasLeadSuit) {
    const groups = groupBySuit(player.hand);
    return [...validCards].sort((a, b) => {
      const rankDiff = b.rank - a.rank;
      if (rankDiff !== 0) return rankDiff;
      return groups[a.suit].length - groups[b.suit].length;
    })[0];
  }

  const highestOnTable = getHighestLeadPlay(state.tableCards, state.leadSuit);
  const currentMaxRank = highestOnTable ? highestOnTable.card.rank : 0;
  const playersRemainingAfterMe =
    state.expectedTurnPlayerIds.length - state.tableCards.length - 1;

  const sortedAsc = [...validCards].sort((a, b) => a.rank - b.rank);
  const cardsBelowMax = sortedAsc.filter((c) => c.rank < currentMaxRank);
  const cardsAboveMax = sortedAsc.filter((c) => c.rank > currentMaxRank);

  if (playersRemainingAfterMe === 0) {
    if (cardsBelowMax.length > 0) return cardsBelowMax[cardsBelowMax.length - 1];
    return sortedAsc[sortedAsc.length - 1];
  }

  if (cardsBelowMax.length > 0) {
    return isLateGame ? cardsBelowMax[0] : cardsBelowMax[cardsBelowMax.length - 1];
  }
  return cardsAboveMax[0] ?? sortedAsc[0];
}

function pickHardOrHigherCard(
  state: GameState,
  playerId: string,
  validCards: Card[],
  difficulty: 'hard' | 'very_hard' | 'hardcore'
): Card {
  const player = state.players.find((p) => p.id === playerId)!;
  const activeOpponents = state.players.filter((p) => p.status === 'active' && p.id !== playerId);
  const groups = groupBySuit(player.hand);
  const unseenBySuit = getUnseenSuitInfo(state, player.hand);
  const avgOppHand =
    activeOpponents.length > 0
      ? activeOpponents.reduce((sum, p) => sum + p.hand.length, 0) / activeOpponents.length
      : 0;
  const isLateGame = player.hand.length <= 5 || avgOppHand <= 4;

  // Round 1: Safe burn round (Sakk Spade always wins Round 1).
  // Prioritize emptying singleton high/medium off-suit cards to create future voids, or shedding top danger.
  if (state.roundNumber === 1) {
    const isOffSuit = validCards[0].suit !== 'spades';
    if (isOffSuit) {
      return [...validCards].sort((a, b) => {
        const aSingle = groups[a.suit].length === 1 && a.rank >= 8 ? 1 : 0;
        const bSingle = groups[b.suit].length === 1 && b.rank >= 8 ? 1 : 0;
        if (bSingle !== aSingle) return bSingle - aSingle;
        return b.rank - a.rank;
      })[0];
    }
    return [...validCards].sort((a, b) => b.rank - a.rank)[0];
  }

  const upcomingIds = state.expectedTurnPlayerIds.slice(state.tableCards.length + 1);
  const lowCardThreats = activeOpponents.filter((p) => p.hand.length <= 3);

  // Leading Round 2+
  if (state.leadSuit === null) {
    const nonEmptySuits = (Object.keys(groups) as Suit[]).filter((s) => groups[s].length > 0);
    const otherExpectedIds = state.expectedTurnPlayerIds.filter((id) => id !== playerId);

    const suitScores = nonEmptySuits.map((suit) => {
      const suitCards = groups[suit]; // sorted desc
      const unseenCount = unseenBySuit[suit].length;
      const voidOppCount = otherExpectedIds.filter((id) => isPlayerVoidIn(state, id, suit)).length;
      const hasVoidAfter = difficulty !== 'hard' && voidOppCount > 0;

      // Hardcore trap detection: a low-card opponent (1-3 cards) is NOT void,
      // and someone acting later in rotation IS void (or suit is very scarce)
      let trapBonus = 0;
      if (difficulty === 'hardcore' && lowCardThreats.length > 0 && suitCards.length >= 2) {
        const threatNotVoid = lowCardThreats.some((t) => !isPlayerVoidIn(state, t.id, suit));
        if (threatNotVoid && (voidOppCount > 0 || unseenCount <= activeOpponents.length)) {
          trapBonus = 40;
        }
      }

      // Safety score: prefer abundant unseen cards, no known void opponents, and more cards in hand
      const safetyScore =
        trapBonus +
        (hasVoidAfter ? -60 * voidOppCount : 25) +
        unseenCount * 4 +
        suitCards.length * 5 -
        (unseenCount === 0 ? 120 : 0);

      return { suit, suitCards, unseenCount, hasVoidAfter, trapBonus, safetyScore };
    });

    suitScores.sort((a, b) => b.safetyScore - a.safetyScore);
    const best = suitScores[0];
    const suitCards = best.suitCards;

    // If someone is known void or hardcore trap triggered or suit is scarce -> lead lowest card!
    const scarceSuit = best.unseenCount < Math.max(2, activeOpponents.length * 1.4);
    if (best.hasVoidAfter || best.trapBonus > 0 || scarceSuit || isLateGame) {
      return suitCards[suitCards.length - 1];
    }

    // Safe abundant suit early/mid-game: shed medium-high (2nd highest if top is Sakk/K)
    if (suitCards.length >= 3) {
      return suitCards[0].rank >= 13 ? suitCards[1] : suitCards[0];
    }
    if (suitCards.length === 2) {
      return suitCards[0].rank >= 12 ? suitCards[1] : suitCards[0];
    }
    return suitCards[0];
  }

  // Following or Cutting ("Kabin!!") in Round 2+
  const hasLeadSuit = validCards[0].suit === state.leadSuit;

  if (!hasLeadSuit) {
    // KABIN!! Prioritise creating a dangerous singleton void while dumping max rank (Sakk, K, Q...)
    return [...validCards].sort((a, b) => {
      if (difficulty === 'hardcore') {
        const aCreateVoid = groups[a.suit].length === 1 && a.rank >= 9 ? 1 : 0;
        const bCreateVoid = groups[b.suit].length === 1 && b.rank >= 9 ? 1 : 0;
        if (bCreateVoid !== aCreateVoid) return bCreateVoid - aCreateVoid;
      }
      const rankDiff = b.rank - a.rank;
      if (rankDiff !== 0) return rankDiff;
      return groups[a.suit].length - groups[b.suit].length;
    })[0];
  }

  // Following Lead Suit
  const highestOnTable = getHighestLeadPlay(state.tableCards, state.leadSuit);
  const currentMaxRank = highestOnTable ? highestOnTable.card.rank : 0;
  const playersRemainingAfterMe = upcomingIds.length;
  const voidUpcoming =
    difficulty !== 'hard' &&
    upcomingIds.some((id) => isPlayerVoidIn(state, id, state.leadSuit!));

  const sortedAsc = [...validCards].sort((a, b) => a.rank - b.rank);
  const cardsBelowMax = sortedAsc.filter((c) => c.rank < currentMaxRank);
  const cardsAboveMax = sortedAsc.filter((c) => c.rank > currentMaxRank);

  // If last to play in the round -> clean round guaranteed!
  if (playersRemainingAfterMe === 0) {
    if (cardsBelowMax.length > 0) {
      return cardsBelowMax[cardsBelowMax.length - 1];
    }
    return sortedAsc[sortedAsc.length - 1];
  }

  const threatCurrentlyHighest =
    difficulty === 'hardcore' &&
    highestOnTable !== null &&
    lowCardThreats.some((t) => t.id === highestOnTable.playerId);

  if (cardsBelowMax.length > 0) {
    // Duck below current highest!
    if (threatCurrentlyHighest || voidUpcoming || isLateGame) {
      // Keep low cards if we want to conserve options, or shed highest safe duck early when no threat
      return threatCurrentlyHighest ? cardsBelowMax[cardsBelowMax.length - 1] : cardsBelowMax[0];
    }
    // Check if unseen higher cards exist above our highest safe duck
    const highestSafe = cardsBelowMax[cardsBelowMax.length - 1];
    return highestSafe;
  }

  // Forced to beat currentMaxRank!
  // If someone after us is known void, play the smallest winning card so another non-void player might still overtake it
  if (voidUpcoming) {
    return cardsAboveMax[0] ?? sortedAsc[0];
  }

  // If Hard/Hardcore and all unseen cards of this suit are LOWER than our card (we hold the boss anyway),
  // shed highest boss only if nobody after is void and unseen count >= remaining players
  const unseenLead = unseenBySuit[state.leadSuit!];
  const someoneAfterHasHigher =
    cardsAboveMax.length > 0 &&
    unseenLead.some((r) => r > cardsAboveMax[0].rank);

  if (someoneAfterHasHigher) {
    return cardsAboveMax[0];
  }

  return cardsAboveMax[0] ?? sortedAsc[0];
}

/**
 * Chooses a valid card for an AI bot according to the configured difficulty:
 * `easy`, `medium`, `hard`, `very_hard`, or `hardcore`.
 */
export function chooseAiCard(
  state: GameState,
  playerId: string,
  difficultyOverride?: BotDifficulty
): Card {
  const validCards = getValidCards(state, playerId);
  if (validCards.length === 0) {
    throw new Error(`Tiada kad sah untuk AI ${playerId}.`);
  }
  if (validCards.length === 1) {
    return validCards[0];
  }

  const difficulty: BotDifficulty = difficultyOverride ?? state.botDifficulty ?? 'medium';

  if (difficulty === 'easy') {
    if (Math.random() < 0.7) {
      return validCards[Math.floor(Math.random() * validCards.length)];
    }
    return pickMediumCard(state, playerId, validCards);
  }

  if (difficulty === 'medium') {
    return pickMediumCard(state, playerId, validCards);
  }

  return pickHardOrHigherCard(state, playerId, validCards, difficulty);
}

export function chooseAiTransferResponse(
  state: GameState,
  pending: PendingTransfer
): boolean {
  const difficulty: BotDifficulty = state.botDifficulty ?? 'medium';

  // If someone asks to take all of the bot's cards, bot happily gives them up to become Selamat!
  if (pending.mode === 'take' && pending.fromPlayerId === pending.targetId) {
    return true;
  }

  // Easy bots occasionally make a naive mistake and accept a small offer
  if (difficulty === 'easy' && pending.cardCount <= 3 && Math.random() < 0.2) {
    return true;
  }

  // Otherwise bot smartly declines taking extra cards.
  return false;
}

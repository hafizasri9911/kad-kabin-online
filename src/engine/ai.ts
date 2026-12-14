import { getHighestLeadPlay, getValidCards } from './rules';
import type { BotDifficulty, Card, GameState, PendingTransfer, Rank, Suit } from './types';

const ALL_SUITS: readonly Suit[] = ['spades', 'hearts', 'clubs', 'diamonds'];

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

  const upcomingIds = state.expectedTurnPlayerIds.slice(state.tableCards.length + 1);
  const lowCardThreats = activeOpponents.filter((p) => p.hand.length <= 3);

  // Leading Round 2+
  if (state.leadSuit === null) {
    const nonEmptySuits = (Object.keys(groups) as Suit[]).filter((s) => groups[s].length > 0);
    const otherExpectedIds = state.expectedTurnPlayerIds.slice(1);
    const immediateNextId = otherExpectedIds[0];

    const suitScores = nonEmptySuits.map((suit) => {
      const suitCards = groups[suit]; // sorted desc
      const unseenCount = unseenBySuit[suit].length;
      const immediateNextVoid =
        difficulty !== 'hard' && Boolean(immediateNextId && isPlayerVoidIn(state, immediateNextId, suit));
      const firstVoidIdx = otherExpectedIds.findIndex((id) => isPlayerVoidIn(state, id, suit));
      const voidOppCount = otherExpectedIds.filter((id) => isPlayerVoidIn(state, id, suit)).length;
      const hasVoidAfter = difficulty !== 'hard' && voidOppCount > 0;

      // Hardcore trap detection: a low-card opponent (1-3 cards) sits BEFORE any void player!
      // Never set a "trap" if the immediate next player is void (that self-traps the bot!).
      let trapBonus = 0;
      if (difficulty === 'hardcore' && lowCardThreats.length > 0 && suitCards.length >= 2 && !immediateNextVoid) {
        const threatBeforeVoid = lowCardThreats.some((t) => {
          if (isPlayerVoidIn(state, t.id, suit)) return false;
          const tIdx = otherExpectedIds.indexOf(t.id);
          return tIdx !== -1 && (firstVoidIdx === -1 || tIdx < firstVoidIdx);
        });
        if (threatBeforeVoid && (voidOppCount > 0 || unseenCount <= activeOpponents.length)) {
          trapBonus = 40;
        }
      }

      // Safety score: heavily penalize immediate next void (guaranteed self-cut!)
      const safetyScore =
        trapBonus +
        (immediateNextVoid ? -180 : 0) +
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

function parseCardId(id: string): Card | null {
  const dash = id.indexOf('-');
  if (dash === -1) return null;
  const suit = id.slice(0, dash) as Suit;
  const rank = Number(id.slice(dash + 1)) as Rank;
  if (!ALL_SUITS.includes(suit) || rank < 2 || rank > 14) return null;
  return { id, suit, rank };
}

function pickExtremeHardcoreCard(state: GameState, playerId: string, validCards: Card[]): Card {
  const player = state.players.find((p) => p.id === playerId)!;
  const activeOpponents = state.players.filter((p) => p.status === 'active' && p.id !== playerId);
  const oppMap = new Map(activeOpponents.map((p) => [p.id, p]));
  const groups = groupBySuit(player.hand);
  const unseenBySuit = getUnseenSuitInfo(state, player.hand);

  // Build unseen pool of cards (anything not in ownHand, discardPile, or tableCards)
  const unseenCardsById = new Map<string, Card>();
  for (const suit of ALL_SUITS) {
    for (const rank of unseenBySuit[suit]) {
      const card: Card = { id: `${suit}-${rank}`, suit, rank: rank as Rank };
      unseenCardsById.set(card.id, card);
    }
  }

  // 1. Seed known opponent holdings from public pickup memory (knownHeldCards)
  const knownByOpp = new Map<string, Card[]>();
  const claimedIds = new Set<string>();
  for (const opp of activeOpponents) {
    const rawIds = state.knownHeldCards?.[opp.id] ?? [];
    const cards: Card[] = [];
    for (const cid of rawIds) {
      if (claimedIds.has(cid)) continue;
      const c = unseenCardsById.get(cid) ?? parseCardId(cid);
      if (c && unseenCardsById.has(c.id)) {
        cards.push(c);
        claimedIds.add(c.id);
      }
    }
    knownByOpp.set(opp.id, cards);
  }

  // Remaining unknown pool
  const unknownPoolBySuit: Record<Suit, Card[]> = {
    spades: [],
    hearts: [],
    clubs: [],
    diamonds: [],
  };
  for (const card of unseenCardsById.values()) {
    if (!claimedIds.has(card.id)) {
      unknownPoolBySuit[card.suit].push(card);
    }
  }

  const getUnknownSlots = (oppId: string): number => {
    const opp = oppMap.get(oppId);
    if (!opp) return 0;
    const knownCount = knownByOpp.get(oppId)?.length ?? 0;
    return Math.max(0, opp.hand.length - knownCount);
  };

  // 2. Pigeonhole Solver: if only 1 opponent is not void in suit S and has unknown slots,
  // all remaining unknown cards of suit S MUST be in that opponent's hand!
  let changed = true;
  while (changed) {
    changed = false;
    for (const suit of ALL_SUITS) {
      const suitPool = unknownPoolBySuit[suit];
      if (suitPool.length === 0) continue;
      const eligible = activeOpponents.filter(
        (opp) => !isPlayerVoidIn(state, opp.id, suit) && getUnknownSlots(opp.id) > 0
      );
      if (eligible.length === 1) {
        const onlyHolder = eligible[0];
        const slots = getUnknownSlots(onlyHolder.id);
        if (suitPool.length <= slots) {
          const list = knownByOpp.get(onlyHolder.id) ?? [];
          for (const c of suitPool) {
            list.push(c);
            claimedIds.add(c.id);
          }
          knownByOpp.set(onlyHolder.id, list);
          unknownPoolBySuit[suit] = [];
          changed = true;
        }
      }
    }
  }

  const unknownSlotsByOpp = new Map<string, number>();
  let totalUnknownSlots = 0;
  for (const opp of activeOpponents) {
    const slots = getUnknownSlots(opp.id);
    unknownSlotsByOpp.set(opp.id, slots);
    totalUnknownSlots += slots;
  }

  // Hypergeometric void probability: P(opp holds 0 unknown cards of suit)
  const estimateVoidProb = (oppId: string, suit: Suit): number => {
    if (isPlayerVoidIn(state, oppId, suit)) return 1.0;
    const known = knownByOpp.get(oppId) ?? [];
    if (known.some((c) => c.suit === suit)) return 0.0;
    const slots = unknownSlotsByOpp.get(oppId) ?? 0;
    if (slots === 0) return 1.0;

    const uSuit = unknownPoolBySuit[suit].length;
    if (uSuit === 0) return 1.0;

    const eligibleTotalSlots = activeOpponents
      .filter((o) => !isPlayerVoidIn(state, o.id, suit))
      .reduce((sum, o) => sum + (unknownSlotsByOpp.get(o.id) ?? 0), 0);
    if (eligibleTotalSlots <= slots) return 0.0;

    let probVoid = 1.0;
    for (let k = 0; k < uSuit; k++) {
      const denom = Math.max(1, eligibleTotalSlots - k);
      const step = Math.max(0, 1 - slots / denom);
      probVoid *= step;
    }
    return Math.min(1, Math.max(0, probVoid));
  };

  const countUnknownHigherThan = (suit: Suit, rank: number): number =>
    unknownPoolBySuit[suit].filter((c) => c.rank > rank).length;

  const oppHasKnownHigherThan = (oppId: string, suit: Suit, rank: number): boolean => {
    if ((knownByOpp.get(oppId) ?? []).some((c) => c.suit === suit && c.rank > rank)) {
      return true;
    }
    const minInferred = state.inferredMinRank?.[oppId]?.[suit];
    return typeof minInferred === 'number' && minInferred > rank && !isPlayerVoidIn(state, oppId, suit);
  };

  const getOppMaxOffSuitRank = (oppId: string): number =>
    state.inferredMaxOffSuitRank?.[oppId] ?? 14;

  const avgOppHand =
    activeOpponents.length > 0
      ? activeOpponents.reduce((sum, p) => sum + p.hand.length, 0) / activeOpponents.length
      : 0;
  const isLateGame = player.hand.length <= 5 || avgOppHand <= 4;
  const upcomingIds = state.expectedTurnPlayerIds.slice(state.tableCards.length + 1);
  const botHasKnownVoid = ALL_SUITS.some((s) => groups[s].length === 0 && unseenBySuit[s].length > 0);
  const immediateNextGlobalId = state.expectedTurnPlayerIds[1] ?? activeOpponents[0]?.id;

  // Mixed-strategy pro selector: blends top candidates within a small score band
  const selectWithDeception = (scored: Array<{ card: Card; score: number }>): Card => {
    scored.sort((a, b) => b.score - a.score);
    const bestScore = scored[0].score;
    const band = scored.filter((item) => bestScore - item.score <= 9);
    if (band.length <= 1) return scored[0].card;
    const weights = band.map((item) => Math.exp((item.score - bestScore) / 4));
    const total = weights.reduce((s, w) => s + w, 0);
    let r = Math.random() * total;
    for (let i = 0; i < band.length; i++) {
      r -= weights[i];
      if (r <= 0) return band[i].card;
    }
    return band[0].card;
  };

  // Next-round lead outlook if bot wins lead after playing `card`
  const nextRoundControlBonus = (playedCard: Card): number => {
    const remaining = player.hand.filter((c) => c.id !== playedCard.id);
    if (remaining.length === 0) return 450; // Guaranteed Selamat!
    let bonus = 0;
    if (remaining.length === 1) bonus += 130;
    else if (remaining.length === 2) bonus += 45;

    if (immediateNextGlobalId) {
      const hasSafeSuitLeft = remaining.some(
        (c) => estimateVoidProb(immediateNextGlobalId, c.suit) < 0.45
      );
      if (!hasSafeSuitLeft) {
        bonus -= 75; // Winning lead traps bot with only suits next player cuts!
      }
    }
    return bonus;
  };

  // Leading in Round 1 or Round 2+
  if (state.leadSuit === null) {
    const turnOpps = state.expectedTurnPlayerIds.slice(1);
    const immediateNextId = turnOpps[0];
    const isOneVsOne = activeOpponents.length === 1;

    const scoredLeads: Array<{ card: Card; score: number }> = [];

    for (const card of validCards) {
      const suit = card.suit;
      const suitCards = groups[suit];
      const uHigherTotal = countUnknownHigherThan(suit, card.rank);
      const voidAfterImmediate = turnOpps
        .slice(1)
        .some((id) => estimateVoidProb(id, suit) > 0.72);

      let score = 0;

      // Exact turn-order simulation of who holds the highest card when each player acts
      let probLeadStillMine = 1.0;
      let probCutOntoBot = 0.0;
      let probTrapSuccess = 0.0;

      for (let i = 0; i < turnOpps.length; i++) {
        const oppId = turnOpps[i];
        const opp = oppMap.get(oppId);
        if (!opp) continue;

        const voidP = estimateVoidProb(oppId, suit);
        const followP = 1 - voidP;

        // Cut risk onto current highest
        probCutOntoBot += probLeadStillMine * voidP;
        if (i > 0) {
          // If an earlier opponent overtook us and this later player cuts -> target gets buried!
          const earlierOvertakeProb = 1 - probLeadStillMine;
          const prevOppLen = oppMap.get(turnOpps[i - 1])?.hand.length ?? 4;
          const maxOff = getOppMaxOffSuitRank(turnOpps[i - 1]);
          const threatMult = prevOppLen <= 3 || maxOff <= 8 ? 1.6 : 1.0;
          probTrapSuccess += earlierOvertakeProb * voidP * threatMult;
        }

        // Probability this opponent has a card higher than ours given they follow suit
        let overtakeGivenFollow = 0;
        if (oppHasKnownHigherThan(oppId, suit, card.rank)) {
          overtakeGivenFollow = 1.0;
        } else if (uHigherTotal > 0 && totalUnknownSlots > 0) {
          const slots = unknownSlotsByOpp.get(oppId) ?? 0;
          const share = Math.min(1, slots / Math.max(1, totalUnknownSlots));
          overtakeGivenFollow = 1 - Math.pow(Math.max(0, 1 - share), uHigherTotal);
        }

        probLeadStillMine *= followP * (1 - overtakeGivenFollow);
      }

      const pickupCost = 115 + turnOpps.length * 24;
      score -= probCutOntoBot * pickupCost;
      score += probTrapSuccess * 80;
      score += probLeadStillMine * nextRoundControlBonus(card) * 0.35;

      // Ambush bonus: forcing a rival to win the round when bot holds a void suit to KABIN!! next
      if (botHasKnownVoid && probLeadStillMine < 0.35 && probCutOntoBot < 0.15) {
        score += 35;
      }

      // Penalize feeding clean rounds to 1-2 card opponents or inferred all-low hands
      for (const opp of activeOpponents) {
        const isEscapeDanger = opp.hand.length <= 2 || (opp.hand.length <= 4 && getOppMaxOffSuitRank(opp.id) <= 8);
        if (isEscapeDanger && estimateVoidProb(opp.id, suit) < 0.5) {
          const immediateVoidFollow =
            opp.id !== immediateNextId && voidAfterImmediate;
          if (!immediateVoidFollow) {
            score -= opp.hand.length === 1 ? 260 : opp.hand.length === 2 ? 95 : 40;
          }
        }
      }

      // 1v1 precision endgame logic
      if (isOneVsOne && immediateNextId) {
        const opp = oppMap.get(immediateNextId)!;
        const oppVoid = estimateVoidProb(opp.id, suit);
        if (oppVoid > 0.75) {
          score -= 220;
        } else if (
          uHigherTotal === 0 &&
          !oppHasKnownHigherThan(opp.id, suit, card.rank)
        ) {
          // Bot holds absolute boss: wins lead cleanly without giving opponent control of next lead
          if (suitCards.length >= 2) {
            score += opp.hand.length <= 3 ? 110 : 65;
          } else if (player.hand.length === 1) {
            score += 320;
          }
        } else if (oppHasKnownHigherThan(opp.id, suit, card.rank) && botHasKnownVoid) {
          // Force opponent to take lead with high card when bot holds a void suit!
          score += 75;
        }
      }

      // Suit depletion & rank management
      if (suitCards.length >= 3) {
        score += 18;
      }
      if (suitCards.length === 1 && !isLateGame && uHigherTotal === 0) {
        score -= 18;
      }
      if (probCutOntoBot > 0.18 || isLateGame) {
        score += (15 - card.rank) * 2.4;
      } else {
        score += card.rank * 1.4;
      }

      scoredLeads.push({ card, score });
    }

    return selectWithDeception(scoredLeads);
  }

  // Cutting ("KABIN!!")
  const hasLeadSuit = validCards[0].suit === state.leadSuit;
  if (!hasLeadSuit) {
    const highestPlay = getHighestLeadPlay(state.tableCards, state.leadSuit);
    const victimId = highestPlay?.playerId;
    const scoredCuts = validCards.map((card) => {
      let score = card.rank * 3;
      if (groups[card.suit].length === 1) {
        score += 40; // Creating a new singleton void is premium
      }
      if (victimId && isPlayerVoidIn(state, victimId, card.suit) && (oppMap.get(victimId)?.hand.length ?? 6) <= 4) {
        score -= 35; // Avoid feeding a low-card victim a suit they are already void in
      }
      score -= groups[card.suit].length * 2;
      if (player.hand.length === 1) score += 400;
      return { card, score };
    });
    return selectWithDeception(scoredCuts);
  }

  // Following Lead Suit
  const leadSuit = state.leadSuit;
  const highestOnTable = getHighestLeadPlay(state.tableCards, leadSuit);
  const currentMaxRank = highestOnTable ? highestOnTable.card.rank : 0;
  const sortedAsc = [...validCards].sort((a, b) => a.rank - b.rank);
  const cardsBelowMax = sortedAsc.filter((c) => c.rank < currentMaxRank);
  const cardsAboveMax = sortedAsc.filter((c) => c.rank > currentMaxRank);

  let probAllUpcomingFollow = 1.0;
  for (const upId of upcomingIds) {
    probAllUpcomingFollow *= 1 - estimateVoidProb(upId, leadSuit);
  }
  const upcomingVoidProb = 1 - probAllUpcomingFollow;

  // Last seat in the round -> 0% cut hazard!
  if (upcomingIds.length === 0) {
    const leaderOpp = highestOnTable ? oppMap.get(highestOnTable.playerId) : undefined;
    if (
      leaderOpp &&
      leaderOpp.hand.length <= 2 &&
      cardsAboveMax.length > 0 &&
      (botHasKnownVoid || player.hand.length <= 3)
    ) {
      return cardsAboveMax[cardsAboveMax.length - 1];
    }
    if (cardsBelowMax.length > 0) {
      // Check if bot holds guaranteed exit by stealing lead now
      const topWin = cardsAboveMax[cardsAboveMax.length - 1];
      if (topWin && nextRoundControlBonus(topWin) >= 130 && upcomingVoidProb === 0) {
        return topWin;
      }
      return cardsBelowMax[cardsBelowMax.length - 1];
    }
    return sortedAsc[sortedAsc.length - 1];
  }

  // Upcoming cut hazard or ducking options
  if (cardsBelowMax.length > 0) {
    if (upcomingVoidProb >= 0.2 || !isLateGame) {
      return cardsBelowMax[cardsBelowMax.length - 1];
    }
    return cardsBelowMax[0];
  }

  // Forced to overtake currentMaxRank!
  const anyUpcomingCanOvertake = upcomingIds.some((upId) => {
    if (oppHasKnownHigherThan(upId, leadSuit, cardsAboveMax[0]?.rank ?? 14)) return true;
    return unknownPoolBySuit[leadSuit].some((c) => c.rank > (cardsAboveMax[0]?.rank ?? 14));
  });

  if (upcomingVoidProb >= 0.2 || anyUpcomingCanOvertake) {
    return cardsAboveMax[0] ?? sortedAsc[0];
  }

  const topCard = cardsAboveMax[cardsAboveMax.length - 1];
  const anyUnseenHigherThanTop =
    topCard && unseenBySuit[leadSuit].some((r) => r > topCard.rank);
  if (!anyUnseenHigherThanTop && upcomingVoidProb < 0.08 && topCard) {
    return topCard;
  }

  return cardsAboveMax[0] ?? sortedAsc[0];
}

/**
 * Chooses a valid card for an AI bot according to the configured difficulty:
 * `easy`, `medium`, `hard`, `very_hard`, `hardcore`, or `extreme_hardcore`.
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

  if (difficulty === 'extreme_hardcore') {
    return pickExtremeHardcoreCard(state, playerId, validCards);
  }

  return pickHardOrHigherCard(state, playerId, validCards, difficulty);
}

export function chooseAiThinkDelay(
  state: GameState,
  playerId: string,
  isFast = false
): number {
  if (isFast) return 200;
  const valid = getValidCards(state, playerId);
  if (valid.length <= 1) {
    return 460 + Math.floor(Math.random() * 160);
  }
  const difficulty: BotDifficulty = state.botDifficulty ?? 'medium';
  const isPro = difficulty === 'hardcore' || difficulty === 'extreme_hardcore';
  const isCutting = Boolean(state.leadSuit && valid[0].suit !== state.leadSuit);
  const player = state.players.find((p) => p.id === playerId);
  const isLateOrComplex =
    isPro && (valid.length >= 3 || isCutting || state.leadSuit === null || (player?.hand.length ?? 9) <= 4);

  if (isLateOrComplex) {
    return 980 + Math.floor(Math.random() * 400);
  }
  return 680 + Math.floor(Math.random() * 240);
}

export function chooseAiTransferResponse(
  state: GameState,
  pending: PendingTransfer
): boolean {
  const difficulty: BotDifficulty = state.botDifficulty ?? 'medium';
  const bot = state.players.find((p) => p.id === pending.targetId);
  const activePlayers = state.players.filter((p) => p.status === 'active');

  // If someone asks to take all of the bot's cards -> accept to clear hand!
  if (pending.mode === 'take' && pending.fromPlayerId === pending.targetId) {
    return true;
  }

  // Handling incoming 'offer' from another player
  if (!bot || activePlayers.length <= 2) {
    return false;
  }

  // Easy bots occasionally make a naive mistake on small offers
  if (difficulty === 'easy') {
    return pending.cardCount <= 2 && Math.random() < 0.25;
  }

  const maxOtherRivalHand = Math.max(
    0,
    ...activePlayers
      .filter((p) => p.id !== bot.id && p.id !== pending.initiatorId)
      .map((p) => p.hand.length)
  );

  // 1. Cut-Trap Counter-Play (Hardcore / Extreme Hardcore):
  // If offerer holds the highest lead card on the table right now AND someone after can KABIN!! them,
  // accept so offerer stays at 0 cards (giverAtCutRisk) and eats the entire pile!
  if (
    (difficulty === 'hardcore' || difficulty === 'extreme_hardcore') &&
    state.leadSuit &&
    pending.cardCount <= 2
  ) {
    const highestLead = getHighestLeadPlay(state.tableCards, state.leadSuit);
    if (highestLead?.playerId === pending.initiatorId) {
      const botActsStill =
        state.expectedTurnPlayerIds.slice(state.tableCards.length).includes(bot.id) &&
        !bot.hand.some((c) => c.suit === state.leadSuit);
      const upcomingAfterBot = state.expectedTurnPlayerIds.slice(state.tableCards.length);
      const someoneCanCut =
        botActsStill ||
        upcomingAfterBot.some(
          (id) => id !== pending.initiatorId && isPlayerVoidIn(state, id, state.leadSuit!)
        );
      if (someoneCanCut) {
        return true;
      }
    }
  }

  // 2. Calculated Tactical Absorption: evaluate card count, known held cards, and rival buffer
  const maxAcceptCount =
    difficulty === 'extreme_hardcore' && activePlayers.length >= 4 && bot.hand.length <= 2
      ? 3
      : 2;

  if (pending.cardCount > maxAcceptCount) {
    return false;
  }

  if (bot.hand.length + pending.cardCount > 5) {
    return false;
  }

  // Must have at least one other active rival sitting with noticeably more cards
  if (maxOtherRivalHand < bot.hand.length + pending.cardCount + 2) {
    return false;
  }

  const knownInitiatorCards = (state.knownHeldCards?.[pending.initiatorId] ?? [])
    .map(parseCardId)
    .filter((c): c is Card => c !== null);
  const inferredMax = state.inferredMaxOffSuitRank?.[pending.initiatorId] ?? 14;
  const hasKnownHighBombs = knownInitiatorCards.some((c) => c.rank >= 12);

  if (hasKnownHighBombs && (bot.hand.length > 2 || pending.cardCount > 1)) {
    return false;
  }

  if (difficulty === 'extreme_hardcore') {
    const botSuits = new Set(bot.hand.map((c) => c.suit));
    const sharesKnownSuits =
      knownInitiatorCards.length === 0 ||
      knownInitiatorCards.some((c) => botSuits.has(c.suit));
    const lowRiskProfile = inferredMax <= 9 || knownInitiatorCards.every((c) => c.rank <= 9);

    if (pending.cardCount === 1 && (maxOtherRivalHand >= 6 || lowRiskProfile)) {
      return true;
    }
    if (pending.cardCount === 2 && sharesKnownSuits && lowRiskProfile && bot.hand.length <= 2) {
      return true;
    }
    return false;
  }

  if (difficulty === 'hardcore' || difficulty === 'very_hard') {
    return pending.cardCount === 1 && bot.hand.length <= 2 && maxOtherRivalHand >= 6 && inferredMax <= 10;
  }

  if (difficulty === 'medium') {
    return pending.cardCount === 1 && bot.hand.length <= 2 && maxOtherRivalHand >= 7 && Math.random() < 0.3;
  }

  return false;
}

export function chooseAiTransferProposal(
  state: GameState,
  botId: string
): { targetId: string; mode: 'take' | 'offer' } | null {
  if (state.phase !== 'playing' || state.pendingTransfer) return null;
  const difficulty: BotDifficulty = state.botDifficulty ?? 'medium';
  if (difficulty !== 'hardcore' && difficulty !== 'extreme_hardcore') return null;

  if (state.roundNumber < 3) return null;
  if ((state.aiTransferProposedBy ?? []).includes(botId)) return null;
  if (state.roundNumber - (state.lastAiTransferRound ?? -10) < 5) return null;

  const bot = state.players.find((p) => p.id === botId);
  if (!bot || bot.status !== 'active' || bot.hand.length === 0) return null;

  const activeOpponents = state.players.filter((p) => p.id !== botId && p.status === 'active');
  if (activeOpponents.length < 2) return null; // Never propose in 1v1

  // 1. Pro Sabotage (Extreme Hardcore): if an opponent currently holds highest Lead card on table
  // with 1 card left AND bot acting right now is void in leadSuit (about to KABIN!!),
  // take their 1 card so they stay active at 0 cards (giverAtCutRisk) and immediately get buried!
  if (difficulty === 'extreme_hardcore' && state.leadSuit) {
    const botHasLead = bot.hand.some((c) => c.suit === state.leadSuit);
    const highestLead = getHighestLeadPlay(state.tableCards, state.leadSuit);
    if (!botHasLead && highestLead && highestLead.playerId !== botId) {
      const victim = activeOpponents.find(
        (o) => o.id === highestLead.playerId && o.hand.length === 1
      );
      if (victim) {
        return { targetId: victim.id, mode: 'take' };
      }
    }
  }

  // 2. Strategic Offer: when buried with many high cards or 1-card psychological probe
  const highCardsCount = bot.hand.filter((c) => c.rank >= 12).length;
  const maxOppCards = Math.max(...activeOpponents.map((o) => o.hand.length));
  const shouldProbeOffer =
    (bot.hand.length >= 8 && highCardsCount >= 3) ||
    (bot.hand.length === 1 && maxOppCards >= 6);

  if (!shouldProbeOffer || Math.random() > 0.3) return null;

  const rankedTargets = [...activeOpponents].sort((a, b) => {
    const humanDiff = Number(b.isHuman) - Number(a.isHuman);
    if (humanDiff !== 0) return humanDiff;
    return a.hand.length - b.hand.length;
  });

  return { targetId: rankedTargets[0].id, mode: 'offer' };
}

export function chooseSmartBotEmoji(params: {
  event: 'cut' | 'safe' | 'human_emoji';
  players: readonly GameState['players'][number][];
  roundNumber: number;
  actorId?: string;
  pickupPlayerId?: string;
  pickupCount?: number;
  safeOrder?: number | null;
  lastBotEmojiAt: number;
  botEmojiCount: number;
  now?: number;
  rng?: () => number;
}): { botId: string; botName: string; emoji: string } | null {
  const now = params.now ?? Date.now();
  const rng = params.rng ?? Math.random;

  if (params.botEmojiCount >= 4) return null;
  if (now - params.lastBotEmojiAt < 20000) return null;

  if (params.event === 'cut') {
    const count = params.pickupCount ?? 0;
    const victim = params.players.find((p) => p.id === params.pickupPlayerId);
    const cutter = params.players.find((p) => p.id === params.actorId);
    const finishLineDenied = Boolean(victim && victim.hand.length === 0);

    // Stay focused on routine 2-4 card cuts!
    if (count < 5 && !finishLineDenied) return null;
    if (rng() > 0.45) return null;

    if (victim && !victim.isHuman && (rng() < 0.6 || !cutter || cutter.isHuman)) {
      const pool = finishLineDenied ? ['😱', '💀'] : ['😭', '💀', '😱'];
      return {
        botId: victim.id,
        botName: victim.name,
        emoji: pool[Math.floor(rng() * pool.length)],
      };
    }
    if (cutter && !cutter.isHuman) {
      const pool = ['🔥', '😎', '😂'];
      return {
        botId: cutter.id,
        botName: cutter.name,
        emoji: pool[Math.floor(rng() * pool.length)],
      };
    }
    return null;
  }

  if (params.event === 'safe') {
    const winner = params.players.find((p) => p.id === params.actorId);
    if (!winner || winner.isHuman) return null;
    if ((params.safeOrder ?? 99) !== 1 || params.roundNumber < 6) return null;
    if (rng() > 0.3) return null;
    return {
      botId: winner.id,
      botName: winner.name,
      emoji: rng() < 0.5 ? '🫡' : '🎉',
    };
  }

  // Human sent an emoji -> occasionally one active bot replies
  const activeBots = params.players.filter((p) => !p.isHuman && p.status === 'active');
  if (activeBots.length === 0 || rng() > 0.25) return null;
  const responder = activeBots[Math.floor(rng() * activeBots.length)];
  const pool = ['🔥', '👀', '😎', '🫡'];
  return {
    botId: responder.id,
    botName: responder.name,
    emoji: pool[Math.floor(rng() * pool.length)],
  };
}

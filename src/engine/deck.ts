import type { Card, Rank, Suit } from './types';

export const SUITS: readonly Suit[] = ['spades', 'hearts', 'clubs', 'diamonds'];

export const RANKS: readonly Rank[] = [14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2];

export const SUIT_ORDER: Record<Suit, number> = {
  spades: 0,
  hearts: 1,
  clubs: 2,
  diamonds: 3,
};

export const SUIT_SYMBOL: Record<Suit, string> = {
  spades: '♠',
  hearts: '♥',
  clubs: '♣',
  diamonds: '♦',
};

export const SUIT_LABEL_MS: Record<Suit, string> = {
  spades: 'Spade',
  hearts: 'Lekok',
  clubs: 'Kete',
  diamonds: 'Diamond',
};

const API_SUIT_CODE: Record<Suit, string> = {
  spades: 'S',
  hearts: 'H',
  clubs: 'C',
  diamonds: 'D',
};

const API_RANK_CODE: Record<Rank, string> = {
  2: '2',
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: '0',
  11: 'J',
  12: 'Q',
  13: 'K',
  14: 'A',
};

export function getCardCode(card: Pick<Card, 'suit' | 'rank'>): string {
  return `${API_RANK_CODE[card.rank]}${API_SUIT_CODE[card.suit]}`;
}

export function getCardImageUrl(card: Pick<Card, 'suit' | 'rank'>): string {
  return `https://deckofcardsapi.com/static/img/${getCardCode(card)}.png`;
}

export const RANK_LABEL: Record<Rank, string> = {
  2: '2',
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: '10',
  11: 'J',
  12: 'Q',
  13: 'K',
  14: 'A',
};

export function isRedSuit(suit: Suit): boolean {
  return suit === 'hearts' || suit === 'diamonds';
}

export function formatCard(card: Pick<Card, 'suit' | 'rank'>): string {
  const rankText = card.rank === 14 ? 'Sakk' : RANK_LABEL[card.rank];
  return `${rankText}${SUIT_SYMBOL[card.suit]}`;
}

export function formatCardFull(card: Pick<Card, 'suit' | 'rank'>): string {
  const rankText = card.rank === 14 ? 'Sakk' : RANK_LABEL[card.rank];
  return `${rankText} ${SUIT_LABEL_MS[card.suit]}`;
}

export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({
        id: `${suit}-${rank}`,
        suit,
        rank,
      });
    }
  }
  return deck;
}

export function shuffleDeck(cards: readonly Card[]): Card[] {
  const copy = [...cards];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function dealCards(deck: readonly Card[], playerCount: number): Card[][] {
  const hands: Card[][] = Array.from({ length: playerCount }, () => []);
  deck.forEach((card, index) => {
    hands[index % playerCount].push(card);
  });
  return hands.map(sortHand);
}

export function sortHand(cards: readonly Card[]): Card[] {
  return [...cards].sort((a, b) => {
    const suitDiff = SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit];
    if (suitDiff !== 0) return suitDiff;
    return b.rank - a.rank;
  });
}

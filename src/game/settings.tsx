import { createContext, useContext, useState, type ReactNode } from 'react';
import type { BotDifficulty, TurnDirection } from '../engine/types';
import { sound } from '../utils/sound';

export type CardBackId = 'merah' | 'biru' | 'emerald' | 'hitam' | 'songket';

export const CARD_BACK_OPTIONS: ReadonlyArray<{ id: CardBackId; label: string }> = [
  { id: 'merah', label: 'Merah Klasik' },
  { id: 'biru', label: 'Biru Klasik' },
  { id: 'emerald', label: 'Emerald Emas' },
  { id: 'hitam', label: 'Hitam Mewah' },
  { id: 'songket', label: 'Songket Ungu' },
];

export const BOT_DIFFICULTY_OPTIONS: ReadonlyArray<{
  id: BotDifficulty;
  label: string;
  desc: string;
}> = [
  { id: 'easy', label: 'Easy', desc: 'Santai & rawak — sesuai untuk belajar.' },
  { id: 'medium', label: 'Medium', desc: 'Seimbang — elak kad tertinggi pada lewat pusingan.' },
  { id: 'hard', label: 'Hard', desc: 'Kira kad dibuang & cepat kosongkan bunga tunggal.' },
  { id: 'very_hard', label: 'Very Hard', desc: 'Ingat pemain yang sudah habis bunga untuk elak Kabin!!.' },
  { id: 'hardcore', label: 'Hardcore', desc: 'Kira kad penuh, perangkap pemain kad sikit & taktik kejam.' },
  {
    id: 'extreme_hardcore',
    label: 'Extreme Hardcore',
    desc: 'Baca rentak setiap pusingan, ingat kad dikutip, kira kebarangkalian & perangkap maut.',
  },
];

const CARD_BACK_KEY = 'kabin_card_back';
const BOT_DIFFICULTY_KEY = 'kabin_bot_difficulty';
const TURN_DIRECTION_KEY = 'kabin_turn_direction';

interface SettingsContextValue {
  cardBack: CardBackId;
  setCardBack: (id: CardBackId) => void;
  botDifficulty: BotDifficulty;
  setBotDifficulty: (level: BotDifficulty) => void;
  turnDirection: TurnDirection;
  setTurnDirection: (dir: TurnDirection) => void;
  soundEnabled: boolean;
  setSoundEnabled: (enabled: boolean) => void;
  toggleSound: () => void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

function readSavedCardBack(): CardBackId {
  try {
    const val = localStorage.getItem(CARD_BACK_KEY);
    if (val && CARD_BACK_OPTIONS.some((o) => o.id === val)) {
      return val as CardBackId;
    }
  } catch {
    // ignore storage errors
  }
  return 'merah';
}

function readSavedDifficulty(): BotDifficulty {
  try {
    const val = localStorage.getItem(BOT_DIFFICULTY_KEY);
    if (val && BOT_DIFFICULTY_OPTIONS.some((o) => o.id === val)) {
      return val as BotDifficulty;
    }
  } catch {
    // ignore storage errors
  }
  return 'medium';
}

function readSavedDirection(): TurnDirection {
  try {
    const val = localStorage.getItem(TURN_DIRECTION_KEY);
    if (val === 'kanan' || val === 'kiri') {
      return val;
    }
  } catch {
    // ignore storage errors
  }
  return 'kiri';
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [cardBack, setCardBackState] = useState<CardBackId>(readSavedCardBack);
  const [botDifficulty, setBotDifficultyState] = useState<BotDifficulty>(readSavedDifficulty);
  const [turnDirection, setTurnDirectionState] = useState<TurnDirection>(readSavedDirection);
  const [soundEnabled, setSoundEnabledState] = useState<boolean>(() => sound.isEnabled());

  const setCardBack = (id: CardBackId) => {
    setCardBackState(id);
    try {
      localStorage.setItem(CARD_BACK_KEY, id);
    } catch {
      // ignore storage errors
    }
  };

  const setBotDifficulty = (level: BotDifficulty) => {
    setBotDifficultyState(level);
    try {
      localStorage.setItem(BOT_DIFFICULTY_KEY, level);
    } catch {
      // ignore storage errors
    }
  };

  const setTurnDirection = (dir: TurnDirection) => {
    setTurnDirectionState(dir);
    try {
      localStorage.setItem(TURN_DIRECTION_KEY, dir);
    } catch {
      // ignore storage errors
    }
  };

  const setSoundEnabled = (enabled: boolean) => {
    sound.setEnabled(enabled);
    setSoundEnabledState(enabled);
  };

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    if (next) sound.select();
  };

  return (
    <SettingsContext.Provider
      value={{
        cardBack,
        setCardBack,
        botDifficulty,
        setBotDifficulty,
        turnDirection,
        setTurnDirection,
        soundEnabled,
        setSoundEnabled,
        toggleSound,
      }}
    >
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) {
    throw new Error('useSettings mesti digunakan di dalam SettingsProvider.');
  }
  return ctx;
}

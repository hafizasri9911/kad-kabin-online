import { createContext, useContext, useState, type ReactNode } from 'react';
import { sound } from '../utils/sound';

export type CardBackId = 'merah' | 'biru' | 'emerald' | 'hitam' | 'songket';

export const CARD_BACK_OPTIONS: ReadonlyArray<{ id: CardBackId; label: string }> = [
  { id: 'merah', label: 'Merah Klasik' },
  { id: 'biru', label: 'Biru Klasik' },
  { id: 'emerald', label: 'Emerald Emas' },
  { id: 'hitam', label: 'Hitam Mewah' },
  { id: 'songket', label: 'Songket Ungu' },
];

const CARD_BACK_KEY = 'kabin_card_back';

interface SettingsContextValue {
  cardBack: CardBackId;
  setCardBack: (id: CardBackId) => void;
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

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [cardBack, setCardBackState] = useState<CardBackId>(readSavedCardBack);
  const [soundEnabled, setSoundEnabledState] = useState<boolean>(() => sound.isEnabled());

  const setCardBack = (id: CardBackId) => {
    setCardBackState(id);
    try {
      localStorage.setItem(CARD_BACK_KEY, id);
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
      value={{ cardBack, setCardBack, soundEnabled, setSoundEnabled, toggleSound }}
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

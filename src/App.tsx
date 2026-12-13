import { lazy, Suspense, useEffect, useState } from 'react';
import { preloadCardImages } from './components/PlayingCard';
import { RulesModal } from './components/RulesModal';
import { SettingsModal } from './components/SettingsModal';
import { MainMenu } from './screens/MainMenu';
import { SoloGame } from './screens/SoloGame';

const OnlineFlow = lazy(() => import('./online/OnlineFlow'));

const PLAYER_NAME_KEY = 'kabin_player_name';

function getInitialRoomCode(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('room')?.trim().toUpperCase();
    return code && code.length >= 4 ? code : null;
  } catch {
    return null;
  }
}

export function App() {
  const [initialRoomCode, setInitialRoomCode] = useState<string | null>(getInitialRoomCode);
  const [mode, setMode] = useState<'menu' | 'solo' | 'online'>(() =>
    getInitialRoomCode() ? 'online' : 'menu'
  );

  const [playerName, setPlayerName] = useState<string>(() => {
    try {
      const saved = (localStorage.getItem(PLAYER_NAME_KEY) ?? '').trim();
      return saved === 'Anda' ? '' : saved;
    } catch {
      return '';
    }
  });
  const [totalPlayers, setTotalPlayers] = useState<number>(4);
  const [showRules, setShowRules] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  useEffect(() => {
    preloadCardImages();
  }, []);

  const handleNameChange = (name: string) => {
    setPlayerName(name);
    try {
      localStorage.setItem(PLAYER_NAME_KEY, name);
    } catch {
      // ignore storage failures
    }
  };

  const exitOnline = () => {
    setInitialRoomCode(null);
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('room')) {
        url.searchParams.delete('room');
        window.history.replaceState({}, '', url.pathname + url.search);
      }
    } catch {
      // ignore
    }
    setMode('menu');
  };

  if (mode === 'solo') {
    return (
      <SoloGame
        playerName={playerName}
        totalPlayers={totalPlayers}
        onExit={() => setMode('menu')}
      />
    );
  }

  if (mode === 'online') {
    return (
      <Suspense
        fallback={
          <div className="felt-surface min-h-[100dvh] w-full flex items-center justify-center text-emerald-100 font-bold text-sm">
            Menyambung...
          </div>
        }
      >
        <OnlineFlow
          playerName={playerName}
          initialRoomCode={initialRoomCode}
          onChangeName={handleNameChange}
          onExit={exitOnline}
        />
      </Suspense>
    );
  }

  return (
    <>
      <MainMenu
        playerName={playerName}
        totalPlayers={totalPlayers}
        onChangeName={handleNameChange}
        onChangePlayers={setTotalPlayers}
        onStartSolo={() => setMode('solo')}
        onOpenOnline={() => setMode('online')}
        onOpenRules={() => setShowRules(true)}
        onOpenSettings={() => setShowSettings(true)}
      />
      <RulesModal open={showRules} onClose={() => setShowRules(false)} />
      <SettingsModal open={showSettings} onClose={() => setShowSettings(false)} />
    </>
  );
}

export default App;

import { get, ref } from 'firebase/database';
import { useCallback, useEffect, useRef, useState } from 'react';
import { GameTable } from '../components/GameTable';
import { VoiceControls } from '../components/VoiceControls';
import { getFirebase, type FirebaseContext } from './firebase';
import { createRoom, joinRoom, RoomPasswordRequiredError } from './roomApi';
import { RoomEntry } from './RoomEntry';
import { RoomLobby } from './RoomLobby';
import { useOnlineRoom } from './useOnlineRoom';
import { useVoiceChat } from './voiceChat';

export interface OnlineFlowProps {
  playerName: string;
  initialRoomCode: string | null;
  onChangeName: (name: string) => void;
  onExit: () => void;
}

function updateRoomUrl(code: string | null) {
  try {
    const url = new URL(window.location.href);
    if (code) {
      url.searchParams.set('room', code);
    } else {
      url.searchParams.delete('room');
    }
    window.history.replaceState({}, '', url.pathname + url.search);
  } catch {
    // ignore
  }
}

export default function OnlineFlow({
  playerName,
  initialRoomCode,
  onChangeName,
  onExit,
}: OnlineFlowProps) {
  const [fb, setFb] = useState<FirebaseContext | null>(null);
  const [initError, setInitError] = useState<string | null>(null);
  const [activeCode, setActiveCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [checkingRejoin, setCheckingRejoin] = useState(false);
  const [entryError, setEntryError] = useState<string | null>(null);
  const [pendingPasswordCode, setPendingPasswordCode] = useState<string | null>(null);
  const checkedRejoinCodeRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getFirebase()
      .then((ctx) => {
        if (!cancelled) setFb(ctx);
      })
      .catch((err) => {
        if (!cancelled) {
          setInitError(err instanceof Error ? err.message : 'Gagal menyambung ke Firebase.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Auto-rejoin ONLY if user has a saved name AND is already a member of ?room=CODE (e.g. tab refresh)
  useEffect(() => {
    if (!fb || !initialRoomCode || activeCode) return;
    if (checkedRejoinCodeRef.current === initialRoomCode) return;
    checkedRejoinCodeRef.current = initialRoomCode;

    const trimmedName = playerName.trim();
    if (!trimmedName) {
      // Force user to enter their name in RoomEntry first
      return;
    }

    let cancelled = false;
    setCheckingRejoin(true);
    get(ref(fb.db, `rooms/${initialRoomCode}/members/${fb.uid}`))
      .then((snap) => {
        if (cancelled) return;
        if (!snap.exists()) {
          // New visitor via invite link -> let them confirm name and press Sertai in RoomEntry
          return;
        }
        return joinRoom(fb.db, initialRoomCode, fb.uid, trimmedName).then((joinedCode) => {
          if (cancelled) return;
          setActiveCode(joinedCode);
          updateRoomUrl(joinedCode);
        });
      })
      .catch((err) => {
        if (!cancelled) {
          setEntryError(err instanceof Error ? err.message : 'Gagal menyertai bilik.');
        }
      })
      .finally(() => {
        if (!cancelled) setCheckingRejoin(false);
      });

    return () => {
      cancelled = true;
    };
  }, [fb, initialRoomCode, activeCode, playerName]);

  const handleCreateRoom = useCallback(
    async (password?: string) => {
      if (!fb) return;
      setBusy(true);
      setEntryError(null);
      try {
        const code = await createRoom(fb.db, fb.uid, playerName, password);
        setPendingPasswordCode(null);
        updateRoomUrl(code);
        setActiveCode(code);
      } catch (err) {
        setEntryError(err instanceof Error ? err.message : 'Gagal mencipta bilik.');
      } finally {
        setBusy(false);
      }
    },
    [fb, playerName]
  );

  const handleJoinRoom = useCallback(
    async (rawCode: string, password?: string) => {
      if (!fb) return;
      setBusy(true);
      setEntryError(null);
      try {
        const code = await joinRoom(fb.db, rawCode, fb.uid, playerName, password);
        setPendingPasswordCode(null);
        updateRoomUrl(code);
        setActiveCode(code);
      } catch (err) {
        if (err instanceof RoomPasswordRequiredError) {
          setPendingPasswordCode(err.roomCode);
        } else {
          setEntryError(err instanceof Error ? err.message : 'Gagal menyertai bilik.');
        }
      } finally {
        setBusy(false);
      }
    },
    [fb, playerName]
  );

  if (initError) {
    return (
      <div className="felt-surface min-h-[100dvh] w-full flex flex-col items-center justify-center p-4 text-center gap-4">
        <p className="text-sm font-bold text-rose-200 max-w-xs">{initError}</p>
        <button
          type="button"
          onClick={onExit}
          className="px-4 py-2 rounded-xl bg-emerald-800 text-white text-xs font-bold cursor-pointer"
        >
          Kembali ke Menu
        </button>
      </div>
    );
  }

  if (!fb || checkingRejoin) {
    return (
      <div className="felt-surface min-h-[100dvh] w-full flex items-center justify-center text-emerald-100 font-bold text-sm">
        Menyambung ke pelayan...
      </div>
    );
  }

  if (!activeCode) {
    return (
      <RoomEntry
        db={fb.db}
        uid={fb.uid}
        playerName={playerName}
        initialCode={initialRoomCode ?? ''}
        pendingPasswordCode={pendingPasswordCode}
        busy={busy}
        error={entryError}
        onChangeName={onChangeName}
        onCreateRoom={handleCreateRoom}
        onJoinRoom={handleJoinRoom}
        onClearPendingPassword={() => setPendingPasswordCode(null)}
        onBack={onExit}
      />
    );
  }

  return (
    <ActiveRoomView
      fb={fb}
      code={activeCode}
      onClosedByHost={() => {
        updateRoomUrl(null);
        setActiveCode(null);
        setEntryError('Bilik telah ditutup oleh host');
      }}
      onKickedByHost={() => {
        updateRoomUrl(null);
        setActiveCode(null);
        setEntryError('Anda telah dikeluarkan dari bilik oleh hos.');
      }}
      onRoomDeleted={() => {
        updateRoomUrl(null);
        setActiveCode(null);
        setEntryError('Bilik telah dipadam atau tidak lagi wujud.');
      }}
      onLeaveToEntry={() => {
        updateRoomUrl(null);
        setActiveCode(null);
      }}
    />
  );
}

function ActiveRoomView({
  fb,
  code,
  onClosedByHost,
  onKickedByHost,
  onRoomDeleted,
  onLeaveToEntry,
}: {
  fb: FirebaseContext;
  code: string;
  onClosedByHost: () => void;
  onKickedByHost: () => void;
  onRoomDeleted: () => void;
  onLeaveToEntry: () => void;
}) {
  const room = useOnlineRoom(fb.db, code, fb.uid);
  const voice = useVoiceChat(fb.db, code, fb.uid);
  const { leave: leaveVoice } = voice;

  useEffect(() => {
    if (room.closedByHost) {
      leaveVoice().catch(() => {});
      onClosedByHost();
    }
  }, [room.closedByHost, onClosedByHost, leaveVoice]);

  useEffect(() => {
    if (room.kickedByHost) {
      leaveVoice().catch(() => {});
      onKickedByHost();
    }
  }, [room.kickedByHost, onKickedByHost, leaveVoice]);

  useEffect(() => {
    if (room.roomDeleted) {
      leaveVoice().catch(() => {});
      onRoomDeleted();
    }
  }, [room.roomDeleted, onRoomDeleted, leaveVoice]);

  const handleExit = async () => {
    await leaveVoice().catch(() => {});
    await room.exitRoom();
    onLeaveToEntry();
  };

  if (!room.meta) {
    return (
      <div className="felt-surface min-h-[100dvh] w-full flex items-center justify-center text-emerald-100 font-bold text-sm">
        Memuatkan bilik {code}...
      </div>
    );
  }

  if (room.meta.status === 'playing' && room.view) {
    const showSpectators = room.spectators.length > 0;
    const showVoiceInvite = voice.otherVoicePeers > 0 && !voice.joined;
    const hasBanner = room.hostOffline || showVoiceInvite || showSpectators;

    return (
      <GameTable
        view={room.view}
        myId={fb.uid}
        canRestart={room.isHost}
        handLocked={room.handLocked}
        presence={room.presence}
        speakingIds={voice.speakingIds}
        voiceIds={voice.voiceIds}
        emojiBursts={room.emojiBursts}
        chatMessages={room.chatMessages}
        scoreboard={room.scoreboard}
        roomMembers={room.members}
        onSendEmoji={room.sendEmoji}
        onSendChat={room.sendChat}
        exitLabel="Keluar Bilik"
        topBarExtra={<VoiceControls voice={voice} compact />}
        banner={
          hasBanner ? (
            <div className="w-full shrink-0 flex flex-col">
              {room.hostOffline && (
                <div className="w-full bg-amber-500/90 text-slate-950 text-[11px] font-black text-center py-1 px-3">
                  Host terputus sambungan — menunggu...
                </div>
              )}
              {showVoiceInvite && (
                <div className="w-full bg-emerald-900/90 border-b border-emerald-300/30 text-emerald-50 text-[11px] font-bold px-3 py-1.5 flex items-center justify-between gap-2">
                  <span className="truncate">
                    🔊 Kawan sedang buka Suara — Sertai untuk dengar &amp; bercakap
                  </span>
                  <button
                    type="button"
                    disabled={voice.joining}
                    onClick={() => voice.join().catch(() => {})}
                    className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-black shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    Sertai Suara
                  </button>
                </div>
              )}
              {showSpectators && (
                <div className="w-full bg-emerald-950/85 border-b border-emerald-400/20 text-emerald-100/90 text-[10px] font-bold px-3 py-1 flex items-center justify-center gap-1.5 truncate">
                  <span>
                    👁️ Penonton ({room.spectators.length}):{' '}
                    {room.spectators.map((s) => s.name).join(', ')}
                  </span>
                </div>
              )}
            </div>
          ) : null
        }
        onPlayCard={room.playMyCard}
        onRequestTransfer={room.requestTransfer}
        onRespondTransfer={room.respondTransfer}
        onCancelTransfer={room.cancelTransfer}
        onSurrender={room.surrender}
        onPlayAgain={() => {
          room.startOrRestartGame().catch(() => {});
        }}
        onReturnToRoomLobby={
          room.isHost
            ? () => {
                room.returnToLobby().catch(() => {});
              }
            : undefined
        }
        onExit={handleExit}
      />
    );
  }

  return (
    <RoomLobby
      code={code}
      uid={fb.uid}
      meta={room.meta}
      members={room.members}
      isHost={room.isHost}
      voice={voice}
      scoreboard={room.scoreboard}
      emojiBursts={room.emojiBursts}
      chatMessages={room.chatMessages}
      onSendEmoji={room.sendEmoji}
      onSendChat={room.sendChat}
      onChangeBots={room.updateBots}
      onChangeTurnDirection={room.updateTurnDirection}
      onChangeBotDifficulty={room.updateBotDifficulty}
      onChangeRandomSeats={room.updateRandomSeats}
      onChangeRoomPassword={room.updateRoomPassword}
      onKickMember={room.kickPlayer}
      onStartGame={() => {
        room.startOrRestartGame().catch(() => {});
      }}
      onLeave={handleExit}
    />
  );
}

import { useEffect, useRef, useState } from 'react';
import type { CardInstance, PlayerView, RoomSummary } from '@boomcats/shared';
import { socket, emitAck } from './socket.js';
import { Home } from './components/Home.js';
import { RoomLobby } from './components/RoomLobby.js';
import { GameBoard } from './components/GameBoard.js';

export interface Session {
  roomId: string;
  playerId: string;
  token: string;
}

const LS_KEY = 'boomcats.session';

function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(LS_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

export interface Peek {
  cards: CardInstance[];
  expiresAt: number;
}

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [room, setRoom] = useState<RoomSummary | null>(null);
  const [view, setView] = useState<PlayerView | null>(null);
  const [peek, setPeek] = useState<Peek | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const sessionRef = useRef<Session | null>(null);

  function persist(s: Session | null) {
    sessionRef.current = s;
    setSession(s);
    if (s) localStorage.setItem(LS_KEY, JSON.stringify(s));
    else localStorage.removeItem(LS_KEY);
  }

  function showToast(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  }

  useEffect(() => {
    socket.on('room:update', setRoom);
    socket.on('game:view', setView);
    socket.on('game:private', (reveal) => {
      if (reveal.kind === 'see_future') setPeek({ cards: reveal.cards, expiresAt: Date.now() + 8000 });
    });
    socket.on('error:msg', ({ message }) => showToast(message));

    // 断线重连后，尝试用 token 回到房间
    const onConnect = () => {
      const s = sessionRef.current ?? loadSession();
      if (s) {
        emitAck<{ playerId: string }>('room:rejoin', { roomId: s.roomId, token: s.token })
          .then(() => persist(s))
          .catch(() => persist(null));
      }
    };
    socket.on('connect', onConnect);
    if (socket.connected) onConnect();

    return () => {
      socket.off('room:update', setRoom);
      socket.off('game:view', setView);
      socket.off('game:private');
      socket.off('error:msg');
      socket.off('connect', onConnect);
    };
  }, []);

  async function handleCreate(name: string) {
    try {
      const data = await emitAck<{ roomId: string; playerId: string; token: string }>('room:create', { playerName: name });
      persist({ roomId: data.roomId, playerId: data.playerId, token: data.token });
    } catch (e) {
      showToast((e as Error).message);
    }
  }

  async function handleJoin(roomId: string, name: string) {
    try {
      const data = await emitAck<{ playerId: string; token: string }>('room:join', { roomId, playerName: name });
      persist({ roomId: roomId.toUpperCase(), playerId: data.playerId, token: data.token });
    } catch (e) {
      showToast((e as Error).message);
    }
  }

  function handleLeave() {
    socket.emit('room:leave');
    persist(null);
    setRoom(null);
    setView(null);
    setPeek(null);
  }

  async function handleStart() {
    try {
      await emitAck('game:start');
    } catch (e) {
      showToast((e as Error).message);
    }
  }

  // ── 画面路由 ──
  let screen: JSX.Element;
  if (!session) {
    screen = <Home onCreate={handleCreate} onJoin={handleJoin} />;
  } else if (room && !room.inGame) {
    screen = <RoomLobby room={room} session={session} onStart={handleStart} onLeave={handleLeave} />;
  } else if (view) {
    screen = (
      <GameBoard view={view} session={session} peek={peek} onToast={showToast} onLeave={handleLeave} />
    );
  } else {
    screen = <div className="center muted">连接中…</div>;
  }

  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">🐱💣 炸弹喵</span>
        {session && <span className="room-code">房间 {session.roomId}</span>}
      </header>
      {screen}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

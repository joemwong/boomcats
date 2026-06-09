import type { RoomSummary } from '@boomcats/shared';
import type { Session } from '../App.js';

interface Props {
  room: RoomSummary;
  session: Session;
  onStart: () => void;
  onLeave: () => void;
}

export function RoomLobby({ room, session, onStart, onLeave }: Props) {
  const isHost = session.playerId === room.hostId;
  const canStart = isHost && room.players.length >= 2;

  return (
    <div className="lobby">
      <div className="card-panel">
        <h2>等待玩家加入</h2>
        <div className="room-share">
          房间码：<strong className="big-code">{room.roomId}</strong>
        </div>

        <ul className="player-list">
          {room.players.map((p) => (
            <li key={p.id} className={p.connected ? '' : 'offline'}>
              <span className="seat-dot" />
              <span className="pname">{p.name}</span>
              {p.isHost && <span className="tag">房主</span>}
              {p.id === session.playerId && <span className="tag you">你</span>}
              {!p.connected && <span className="tag off">离线</span>}
            </li>
          ))}
        </ul>

        {isHost ? (
          <button className="btn primary" disabled={!canStart} onClick={onStart}>
            {canStart ? '开始游戏' : '至少需要 2 名玩家'}
          </button>
        ) : (
          <p className="muted">等待房主开始游戏…</p>
        )}
        <button className="btn ghost" onClick={onLeave}>
          离开房间
        </button>
      </div>
    </div>
  );
}

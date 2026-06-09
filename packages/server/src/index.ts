import { createServer } from 'node:http';
import express from 'express';
import cors from 'cors';
import { Server } from 'socket.io';
import {
  DEFAULT_RULES,
  type ClientToServerEvents,
  type GameState,
  type PrivateReveal,
  type ServerToClientEvents,
} from '@boomcats/shared';
import { RoomManager, type Room } from './rooms.js';

const PORT = Number(process.env.PORT ?? 8080);
const ORIGIN = process.env.CLIENT_ORIGIN ?? '*';

const app = express();
app.use(cors({ origin: ORIGIN }));
app.get('/health', (_req, res) => res.json({ ok: true, rules: DEFAULT_RULES }));

const httpServer = createServer(app);

interface SocketData {
  roomId?: string;
  playerId?: string;
}

const io = new Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>(
  httpServer,
  { cors: { origin: ORIGIN } },
);

const manager = new RoomManager();

// ───────────────────────── 广播辅助 ─────────────────────────

/** 向房间内所有已连接玩家推送各自的脱敏视图。 */
function broadcastViews(room: Room): void {
  if (!room.session) return;
  for (const player of room.players.values()) {
    if (!player.socketId) continue;
    const sock = io.sockets.sockets.get(player.socketId);
    sock?.emit('game:view', room.session.viewFor(player.id));
  }
}

function broadcastRoom(room: Room): void {
  io.to(room.id).emit('room:update', room.summary());
}

/** 创建 GameSession 时绑定的回调：状态变化广播视图，私密信息定向下发。 */
function sessionCallbacks(room: Room) {
  return {
    onChange: (state: GameState) => {
      broadcastViews(room);
      if (state.phase === 'game_over') {
        io.to(room.id).emit('game:ended', { winnerId: state.winnerId });
      }
    },
    onPrivate: (reveals: PrivateReveal[]) => {
      for (const reveal of reveals) {
        const player = room.players.get(reveal.playerId);
        if (player?.socketId) io.sockets.sockets.get(player.socketId)?.emit('game:private', reveal);
      }
    },
  };
}

// ───────────────────────── Socket 事件 ─────────────────────────

io.on('connection', (socket) => {
  socket.on('room:create', ({ playerName }, cb) => {
    const name = (playerName || '玩家').slice(0, 16);
    const room = manager.createRoom();
    const player = room.addPlayer(name);
    room.hostId = player.id; // 创建者即房主
    player.socketId = socket.id;
    player.connected = true;

    socket.data.roomId = room.id;
    socket.data.playerId = player.id;
    socket.join(room.id);

    cb({ ok: true, data: { roomId: room.id, playerId: player.id, token: player.token } });
    broadcastRoom(room);
  });

  socket.on('room:join', ({ roomId, playerName }, cb) => {
    const room = manager.getRoom(roomId);
    if (!room) return cb({ ok: false, error: '房间不存在' });
    if (room.inGame) return cb({ ok: false, error: '该房间已开始游戏' });
    if (room.players.size >= DEFAULT_RULES.maxPlayers) return cb({ ok: false, error: '房间已满' });

    const name = (playerName || '玩家').slice(0, 16);
    const player = room.addPlayer(name);
    player.socketId = socket.id;
    player.connected = true;

    socket.data.roomId = room.id;
    socket.data.playerId = player.id;
    socket.join(room.id);

    cb({ ok: true, data: { playerId: player.id, token: player.token } });
    broadcastRoom(room);
  });

  socket.on('room:rejoin', ({ roomId, token }, cb) => {
    const room = manager.getRoom(roomId);
    if (!room) return cb({ ok: false, error: '房间不存在或已解散' });
    const player = [...room.players.values()].find((p) => p.token === token);
    if (!player) return cb({ ok: false, error: '重连凭证无效' });

    player.socketId = socket.id;
    player.connected = true;
    socket.data.roomId = room.id;
    socket.data.playerId = player.id;
    socket.join(room.id);

    cb({ ok: true, data: { playerId: player.id } });
    broadcastRoom(room);
    if (room.session) {
      room.session.setConnected(player.id, true);
      // 单独把当前视图补给重连者
      socket.emit('game:view', room.session.viewFor(player.id));
    }
  });

  socket.on('game:start', (cb) => {
    const room = currentRoom(socket);
    if (!room) return cb({ ok: false, error: '你不在任何房间' });
    if (socket.data.playerId !== room.hostId) return cb({ ok: false, error: '只有房主能开始游戏' });
    if (room.inGame) return cb({ ok: false, error: '游戏已开始' });
    if (room.players.size < DEFAULT_RULES.minPlayers) {
      return cb({ ok: false, error: `至少需要 ${DEFAULT_RULES.minPlayers} 名玩家` });
    }

    room.startGame(sessionCallbacks(room));
    cb({ ok: true, data: {} });
    broadcastRoom(room);
  });

  socket.on('game:action', (action, cb) => {
    const room = currentRoom(socket);
    if (!room || !room.session) return cb({ ok: false, error: '游戏未开始' });
    const playerId = socket.data.playerId;
    if (!playerId) return cb({ ok: false, error: '未识别玩家' });

    // RESOLVE_PENDING 是服务端否决窗口定时器的内部动作，禁止客户端触发
    if (action.type === 'RESOLVE_PENDING') return cb({ ok: false, error: '非法操作' });

    // 强制动作里的 playerId 与连接身份一致，防止冒名顶替
    const safeAction = { ...action, playerId } as typeof action;
    const err = room.session.handleAction(safeAction);
    if (err) return cb({ ok: false, error: err });
    cb({ ok: true, data: {} });
  });

  socket.on('room:leave', () => handleDisconnect(socket));
  socket.on('disconnect', () => handleDisconnect(socket));
});

function currentRoom(socket: { data: SocketData }): Room | undefined {
  return socket.data.roomId ? manager.getRoom(socket.data.roomId) : undefined;
}

function handleDisconnect(socket: { data: SocketData }): void {
  const room = currentRoom(socket);
  if (!room) return;
  const playerId = socket.data.playerId;
  const player = playerId ? room.players.get(playerId) : undefined;
  if (player) {
    player.connected = false;
    player.socketId = null;
    room.session?.setConnected(player.id, false);
    broadcastRoom(room);
  }
  // 全员断线则回收房间（重连凭证也随之失效，简单可靠）
  manager.pruneIfEmpty(room);
}

httpServer.listen(PORT, () => {
  console.log(`🐱💣 BoomCats server listening on :${PORT}`);
});

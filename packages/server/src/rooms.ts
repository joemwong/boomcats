import { customAlphabet, nanoid } from 'nanoid';
import { DEFAULT_RULES, type RoomSummary } from '@boomcats/shared';
import { GameSession, type SessionCallbacks } from './gameSession.js';

const roomCode = customAlphabet('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 4);

export interface RoomPlayer {
  id: string;
  name: string;
  token: string; // 重连凭证
  socketId: string | null;
  connected: boolean;
}

export class Room {
  id: string;
  hostId: string;
  players: Map<string, RoomPlayer> = new Map();
  /** 加入顺序，决定座位/回合顺序 */
  order: string[] = [];
  session: GameSession | null = null;

  constructor(id: string, hostId: string) {
    this.id = id;
    this.hostId = hostId;
  }

  get inGame(): boolean {
    return this.session !== null;
  }

  addPlayer(name: string): RoomPlayer {
    const id = nanoid(10);
    const player: RoomPlayer = { id, name, token: nanoid(24), socketId: null, connected: false };
    this.players.set(id, player);
    this.order.push(id);
    return player;
  }

  summary(): RoomSummary {
    return {
      roomId: this.id,
      hostId: this.hostId,
      players: this.order
        .map((id) => this.players.get(id))
        .filter((p): p is RoomPlayer => !!p)
        .map((p) => ({ id: p.id, name: p.name, connected: p.connected, isHost: p.id === this.hostId })),
      inGame: this.inGame,
    };
  }

  startGame(cb: SessionCallbacks): void {
    const seeds = this.order
      .map((id) => this.players.get(id))
      .filter((p): p is RoomPlayer => !!p)
      .map((p) => ({ id: p.id, name: p.name, connected: p.connected }));
    this.session = new GameSession(this.id, seeds, DEFAULT_RULES, cb);
  }
}

export class RoomManager {
  private rooms: Map<string, Room> = new Map();

  createRoom(): Room {
    let id = roomCode();
    while (this.rooms.has(id)) id = roomCode();
    // hostId 占位，创建者加入后回填
    const room = new Room(id, '');
    this.rooms.set(id, room);
    return room;
  }

  getRoom(id: string): Room | undefined {
    return this.rooms.get(id.toUpperCase());
  }

  removeRoom(id: string): void {
    const room = this.rooms.get(id);
    room?.session?.dispose();
    this.rooms.delete(id);
  }

  /** 清理空房间（所有人都断线时调用） */
  pruneIfEmpty(room: Room): void {
    const anyConnected = [...room.players.values()].some((p) => p.connected);
    if (!anyConnected) this.removeRoom(room.id);
  }
}

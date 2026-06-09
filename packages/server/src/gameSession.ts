import {
  applyAction,
  createGame,
  toPlayerView,
  type GameAction,
  type GameState,
  type PrivateReveal,
  type RulesConfig,
} from '@boomcats/shared';

export interface SessionCallbacks {
  /** 状态变化后调用，server 据此向各玩家广播脱敏视图 */
  onChange: (state: GameState) => void;
  /** 有需要私密下发的信息（如洞察未来结果） */
  onPrivate: (reveals: PrivateReveal[]) => void;
}

/**
 * 一局游戏的会话封装：持有权威 GameState，处理否决窗口定时器，
 * 把引擎产出的状态变更/私密信息回调给 server 层广播。
 */
export class GameSession {
  state: GameState;
  private nopeTimer: NodeJS.Timeout | null = null;
  private cb: SessionCallbacks;

  constructor(
    roomId: string,
    players: { id: string; name: string; connected: boolean }[],
    rules: RulesConfig,
    cb: SessionCallbacks,
  ) {
    const seed = (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0;
    this.state = createGame(roomId, players, rules, seed);
    this.cb = cb;
    this.cb.onChange(this.state);
  }

  /** 处理一个玩家动作。返回错误信息（成功时为 null）。 */
  handleAction(action: GameAction): string | null {
    const result = applyAction(this.state, action, Date.now());
    if (!result.ok) return result.error ?? '非法操作';

    this.state = result.state;
    if (result.privateReveals?.length) this.cb.onPrivate(result.privateReveals);

    this.scheduleNopeResolution();
    this.cb.onChange(this.state);
    return null;
  }

  /** 标记某玩家连接状态（重连/掉线），并广播。 */
  setConnected(playerId: string, connected: boolean): void {
    const p = this.state.players.find((x) => x.id === playerId);
    if (p && p.connected !== connected) {
      p.connected = connected;
      this.cb.onChange(this.state);
    }
  }

  /** 否决窗口：在 deadline 触发 RESOLVE_PENDING；出否决会延长 deadline，需重排。 */
  private scheduleNopeResolution(): void {
    if (this.nopeTimer) {
      clearTimeout(this.nopeTimer);
      this.nopeTimer = null;
    }
    if (this.state.phase !== 'nope_window' || !this.state.pending) return;

    const delay = Math.max(0, this.state.pending.deadline - Date.now());
    this.nopeTimer = setTimeout(() => {
      this.nopeTimer = null;
      const result = applyAction(this.state, { type: 'RESOLVE_PENDING' }, Date.now());
      if (result.ok) {
        this.state = result.state;
        if (result.privateReveals?.length) this.cb.onPrivate(result.privateReveals);
        // 结算后可能再次进入需要等待的阶段（一般不会），保险起见重排
        this.scheduleNopeResolution();
        this.cb.onChange(this.state);
      }
    }, delay);
  }

  dispose(): void {
    if (this.nopeTimer) clearTimeout(this.nopeTimer);
    this.nopeTimer = null;
  }

  viewFor(playerId: string) {
    return toPlayerView(this.state, playerId);
  }
}

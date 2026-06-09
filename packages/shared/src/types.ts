/**
 * 全局共享类型定义。
 * 前端、后端、游戏引擎都依赖这里的类型，确保三端协议一致。
 */

// ───────────────────────── 卡牌配置 ─────────────────────────

/**
 * 卡牌效果类型。引擎内置一组效果处理器，配置文件通过 `effect` 字段
 * 把一张卡映射到某个内置效果。新增「已有效果」的卡 = 纯改配置；
 * 新增「全新机制」才需要写引擎代码。
 */
export type EffectKind =
  | 'exploding_kitten' // 炸弹猫：抽到即爆炸（除非拆弹）
  | 'defuse' // 拆弹：抵消一次炸弹猫
  | 'skip' // 跳过：结束回合且不抽牌
  | 'attack' // 攻击：结束回合且不抽牌，下家多承担回合
  | 'shuffle' // 洗牌：重洗牌堆
  | 'see_future' // 洞察未来：偷看牌堆顶若干张
  | 'favor' // 索取：指定一名玩家给你一张手牌
  | 'nope' // 否决：取消上一张待结算的卡（仅反应阶段可出）
  | 'collectible'; // 收集卡（猫卡/随机卡）：单出无效果，凑对可偷牌

/** 一张卡在牌堆中数量的计算方式 */
export type CountMode =
  | 'fixed' // 固定数量（取 count）
  | 'perPlayer' // 每名玩家 count 张
  | 'perPlayerMinusOne'; // (玩家数 - 1) * count 张（炸弹猫用）

/** 出牌时机 */
export type PlayTiming =
  | 'turn' // 仅在自己回合、等待行动时可出
  | 'reaction'; // 仅在否决窗口（反应阶段）可出

/** 卡牌定义（配置文件里编辑这个） */
export interface CardDef {
  /** 唯一 id，如 'skip'、'cat_taco' */
  id: string;
  /** 展示名 */
  name: string;
  /** 展示用 emoji / 图标字符 */
  emoji: string;
  /** 卡面说明 */
  description: string;
  /** 绑定到哪个内置效果 */
  effect: EffectKind;
  /** 牌堆数量计算方式 */
  countMode: CountMode;
  /** 数量参数（配合 countMode） */
  count: number;
  /** 是否可被「否决」打断 */
  nopeable: boolean;
  /** 出牌时机 */
  timing: PlayTiming;
}

/** 整局规则配置（配置文件里编辑这个） */
export interface RulesConfig {
  minPlayers: number;
  maxPlayers: number;
  /** 起手手牌数（不含发给每人的拆弹卡） */
  startingHandSize: number;
  /** 每名玩家起手获得的拆弹卡数 */
  defusesPerPlayer: number;
  /** 洞察未来查看的张数 */
  seeFutureCount: number;
  /** 否决窗口时长（毫秒）：出牌后留给其他人否决的时间 */
  nopeWindowMs: number;
  /** 单回合行动思考时限（毫秒），0 表示不限时 */
  turnTimerMs: number;
}

// ───────────────────────── 游戏运行时状态 ─────────────────────────

/** 牌堆/手牌中的一张实体卡（带唯一实例 id） */
export interface CardInstance {
  /** 实例唯一 id（区分同名卡的不同张） */
  uid: string;
  /** 对应 CardDef.id */
  defId: string;
}

export interface PlayerState {
  id: string; // 稳定玩家 id（与连接解耦，支持重连）
  name: string;
  /** 手牌（完整信息仅对本人可见，见 view 层脱敏） */
  hand: CardInstance[];
  /** 是否还在游戏中（false = 已被炸出局） */
  alive: boolean;
  connected: boolean;
}

export type GamePhase =
  | 'awaiting_action' // 当前玩家可出牌或抽牌
  | 'nope_window' // 一张可否决的卡待结算，开放否决
  | 'awaiting_favor' // 等待被索取者选一张牌给出
  | 'awaiting_defuse_placement' // 拆弹后，等待玩家选择把炸弹猫插回的位置
  | 'game_over';

/** 待结算的卡（用于否决窗口） */
export interface PendingPlay {
  /** 出牌者 */
  playerId: string;
  /** 触发的效果 */
  effect: EffectKind;
  /** 本次打出的卡实例（凑对时为 2 张） */
  cards: CardInstance[];
  /** 效果目标玩家（favor / collectible 需要） */
  targetId?: string;
  /** 被否决次数：奇数 = 最终被取消 */
  nopeCount: number;
  /** 否决窗口截止时间戳（ms），server 用 */
  deadline: number;
}

export interface GameState {
  roomId: string;
  phase: GamePhase;
  rules: RulesConfig;
  players: PlayerState[];
  /** 牌堆（堆顶 = 数组末尾） */
  deck: CardInstance[];
  /** 弃牌堆（堆顶 = 数组末尾） */
  discard: CardInstance[];
  /** 当前回合玩家在 players 中的下标 */
  turnIndex: number;
  /** 当前玩家本回合段还需完成的「抽牌次数」（攻击会叠加） */
  turnsRemaining: number;
  /** 待结算的卡（仅 nope_window / awaiting_favor 阶段有值） */
  pending: PendingPlay | null;
  /** 拆弹插入待办：需要插回炸弹猫的玩家 id */
  defuserId: string | null;
  /** 拆弹期间暂存的炸弹猫卡，等待玩家选位置插回牌堆 */
  pendingKitten: CardInstance | null;
  /** 操作日志（给所有人看的公共信息） */
  log: LogEntry[];
  /** 胜者 id（game_over 时有值） */
  winnerId: string | null;
  /** 随机种子（保证 shuffle 可复现/可测试） */
  seed: number;
}

export interface LogEntry {
  ts: number;
  text: string;
}

// ───────────────────────── 玩家动作（客户端 → 引擎） ─────────────────────────

export type GameAction =
  | { type: 'PLAY_CARD'; playerId: string; cardUid: string; targetId?: string }
  | { type: 'PLAY_PAIR'; playerId: string; cardUids: [string, string]; targetId: string }
  | { type: 'PLAY_NOPE'; playerId: string; cardUid: string }
  | { type: 'DRAW_CARD'; playerId: string }
  | { type: 'GIVE_FAVOR'; playerId: string; cardUid: string }
  | { type: 'PLACE_KITTEN'; playerId: string; index: number }
  // server 内部触发：否决窗口超时结算
  | { type: 'RESOLVE_PENDING' };

/** 引擎应用动作的结果 */
export interface ApplyResult {
  ok: boolean;
  /** 失败原因（ok=false 时） */
  error?: string;
  state: GameState;
  /** 需要私密下发给某玩家的信息（如洞察未来的结果） */
  privateReveals?: PrivateReveal[];
}

export interface PrivateReveal {
  playerId: string;
  kind: 'see_future';
  cards: CardInstance[];
}

// ───────────────────────── 视图层（脱敏后发给客户端） ─────────────────────────

/** 其他玩家的公开信息（隐藏具体手牌） */
export interface PublicPlayer {
  id: string;
  name: string;
  handCount: number;
  alive: boolean;
  connected: boolean;
  isCurrentTurn: boolean;
}

/** 发给某一名玩家的个性化视图 */
export interface PlayerView {
  roomId: string;
  phase: GamePhase;
  you: { id: string; hand: CardInstance[]; alive: boolean };
  players: PublicPlayer[];
  deckCount: number;
  discardTop: CardInstance | null;
  turnsRemaining: number;
  currentTurnPlayerId: string | null;
  pending: {
    playerId: string;
    effect: EffectKind;
    cardDefIds: string[];
    targetId?: string;
    nopeCount: number;
    deadline: number;
  } | null;
  awaitingFavorFrom: string | null; // 需要你给牌时 = 你的 id
  awaitingDefuseFrom: string | null; // 需要你插炸弹时 = 你的 id
  log: LogEntry[];
  winnerId: string | null;
}

// ───────────────────────── 房间 / 大厅 ─────────────────────────

export interface RoomPlayerInfo {
  id: string;
  name: string;
  connected: boolean;
  isHost: boolean;
}

export interface RoomSummary {
  roomId: string;
  hostId: string;
  players: RoomPlayerInfo[];
  inGame: boolean;
}

// ───────────────────────── Socket.IO 事件协议 ─────────────────────────

export interface ClientToServerEvents {
  'room:create': (p: { playerName: string }, cb: (r: AckResult<{ roomId: string; playerId: string; token: string }>) => void) => void;
  'room:join': (p: { roomId: string; playerName: string }, cb: (r: AckResult<{ playerId: string; token: string }>) => void) => void;
  'room:rejoin': (p: { roomId: string; token: string }, cb: (r: AckResult<{ playerId: string }>) => void) => void;
  'room:leave': () => void;
  'game:start': (cb: (r: AckResult<{}>) => void) => void;
  'game:action': (action: GameAction, cb: (r: AckResult<{}>) => void) => void;
}

export interface ServerToClientEvents {
  'room:update': (summary: RoomSummary) => void;
  'game:view': (view: PlayerView) => void;
  'game:private': (reveal: PrivateReveal) => void;
  'game:ended': (p: { winnerId: string | null }) => void;
  'error:msg': (p: { message: string }) => void;
}

export type AckResult<T> = { ok: true; data: T } | { ok: false; error: string };

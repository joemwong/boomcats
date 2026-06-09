import type {
  ApplyResult,
  CardInstance,
  GameAction,
  GameState,
  PendingPlay,
  PlayerState,
  PrivateReveal,
  RulesConfig,
} from '../types.js';
import { getCardDef } from '../config/cards.js';
import { mulberry32, nextSeed, shuffleInPlace } from '../util/rng.js';
import { setupGame } from './deck.js';

/**
 * 权威游戏引擎：纯函数式 reducer。
 * server 持有 GameState，收到玩家动作后调用 applyAction，得到新 state +
 * 需要私密下发的信息。引擎不做任何 I/O，便于测试与复用。
 *
 * 约定：deck 数组「末尾 = 牌堆顶」（下一张要抽的牌）。
 */

// ───────────────────────── 初始化 ─────────────────────────

export function createGame(
  roomId: string,
  playerSeeds: { id: string; name: string; connected: boolean }[],
  rules: RulesConfig,
  seed: number,
): GameState {
  const { deck, players } = setupGame(playerSeeds, rules, seed);
  const state: GameState = {
    roomId,
    phase: 'awaiting_action',
    rules,
    players,
    deck,
    discard: [],
    turnIndex: 0,
    turnsRemaining: 1,
    pending: null,
    defuserId: null,
    pendingKitten: null,
    log: [],
    winnerId: null,
    seed,
  };
  pushLog(state, `游戏开始，共 ${players.length} 名玩家。轮到 ${players[0]!.name}。`);
  return state;
}

// ───────────────────────── 工具函数 ─────────────────────────

function pushLog(state: GameState, text: string): void {
  state.log.push({ ts: Date.now(), text });
  if (state.log.length > 100) state.log.shift();
}

function cardName(defId: string): string {
  return getCardDef(defId).name;
}

function currentPlayer(state: GameState): PlayerState {
  return state.players[state.turnIndex]!;
}

function findPlayer(state: GameState, id: string): PlayerState | undefined {
  return state.players.find((p) => p.id === id);
}

function aliveCount(state: GameState): number {
  return state.players.filter((p) => p.alive).length;
}

/** 从 fromIndex 之后找下一个存活玩家的下标（环形）。 */
function nextAliveIndex(state: GameState, fromIndex: number): number {
  const n = state.players.length;
  for (let step = 1; step <= n; step++) {
    const idx = (fromIndex + step) % n;
    if (state.players[idx]!.alive) return idx;
  }
  return fromIndex;
}

/** 推进到下一名存活玩家，并设定其本回合段需完成的行动数。 */
function advanceTurn(state: GameState, turnsForNext: number): void {
  state.turnIndex = nextAliveIndex(state, state.turnIndex);
  state.turnsRemaining = turnsForNext;
  pushLog(state, `轮到 ${currentPlayer(state).name}${turnsForNext > 1 ? `（需行动 ${turnsForNext} 次）` : ''}。`);
}

/** 检查是否只剩一名玩家，若是则结束游戏。返回是否已结束。 */
function checkGameOver(state: GameState): boolean {
  if (aliveCount(state) <= 1) {
    const winner = state.players.find((p) => p.alive) ?? null;
    state.phase = 'game_over';
    state.winnerId = winner?.id ?? null;
    state.pending = null;
    pushLog(state, winner ? `🏆 ${winner.name} 获胜！` : '游戏结束。');
    return true;
  }
  return false;
}

function fail(state: GameState, error: string): ApplyResult {
  return { ok: false, error, state };
}

// ───────────────────────── 主入口 ─────────────────────────

export function applyAction(state: GameState, action: GameAction, now: number): ApplyResult {
  if (state.phase === 'game_over') return fail(state, '游戏已结束');

  switch (action.type) {
    case 'PLAY_CARD':
      return handlePlayCard(state, action, now);
    case 'PLAY_PAIR':
      return handlePlayPair(state, action, now);
    case 'PLAY_NOPE':
      return handlePlayNope(state, action, now);
    case 'RESOLVE_PENDING':
      return handleResolvePending(state);
    case 'GIVE_FAVOR':
      return handleGiveFavor(state, action);
    case 'DRAW_CARD':
      return handleDraw(state, action);
    case 'PLACE_KITTEN':
      return handlePlaceKitten(state, action);
    default:
      return fail(state, '未知动作');
  }
}

// ───────────────────────── 出牌（单张） ─────────────────────────

function handlePlayCard(state: GameState, action: Extract<GameAction, { type: 'PLAY_CARD' }>, now: number): ApplyResult {
  if (state.phase !== 'awaiting_action') return fail(state, '当前不是出牌阶段');
  const player = currentPlayer(state);
  if (player.id !== action.playerId) return fail(state, '还没轮到你');
  if (!player.alive) return fail(state, '你已出局');

  const idx = player.hand.findIndex((c) => c.uid === action.cardUid);
  if (idx < 0) return fail(state, '你没有这张牌');
  const card = player.hand[idx]!;
  const def = getCardDef(card.defId);

  if (def.timing !== 'turn') return fail(state, `${def.name} 不能在此时主动打出`);
  if (def.effect === 'collectible') return fail(state, '收集卡需凑成对打出');
  if (def.effect === 'defuse' || def.effect === 'exploding_kitten') return fail(state, '这张牌不能主动打出');

  // favor 需要合法目标
  if (def.effect === 'favor') {
    const target = action.targetId ? findPlayer(state, action.targetId) : undefined;
    if (!target || !target.alive || target.id === player.id) return fail(state, '请选择一名有效的对手');
    if (target.hand.length === 0) return fail(state, '该玩家没有手牌可给');
  }

  // 移出手牌 → 弃牌堆
  player.hand.splice(idx, 1);
  state.discard.push(card);
  pushLog(state, `${player.name} 打出【${def.name}】。`);

  // 进入否决窗口（所有 turn 卡均可被否决）
  openNopeWindow(state, {
    playerId: player.id,
    effect: def.effect,
    cards: [card],
    targetId: action.targetId,
    nopeCount: 0,
    deadline: now + state.rules.nopeWindowMs,
  });
  return { ok: true, state };
}

// ───────────────────────── 出牌（凑对偷牌） ─────────────────────────

function handlePlayPair(state: GameState, action: Extract<GameAction, { type: 'PLAY_PAIR' }>, now: number): ApplyResult {
  if (state.phase !== 'awaiting_action') return fail(state, '当前不是出牌阶段');
  const player = currentPlayer(state);
  if (player.id !== action.playerId) return fail(state, '还没轮到你');
  if (!player.alive) return fail(state, '你已出局');

  const [uidA, uidB] = action.cardUids;
  if (uidA === uidB) return fail(state, '需要两张不同的卡');
  const a = player.hand.find((c) => c.uid === uidA);
  const b = player.hand.find((c) => c.uid === uidB);
  if (!a || !b) return fail(state, '你没有这些牌');
  if (a.defId !== b.defId) return fail(state, '凑对需要两张相同的猫卡');
  const def = getCardDef(a.defId);
  if (def.effect !== 'collectible') return fail(state, '这张牌不能凑对');

  const target = findPlayer(state, action.targetId);
  if (!target || !target.alive || target.id === player.id) return fail(state, '请选择一名有效的对手');
  if (target.hand.length === 0) return fail(state, '该玩家没有手牌可偷');

  player.hand = player.hand.filter((c) => c.uid !== uidA && c.uid !== uidB);
  state.discard.push(a, b);
  pushLog(state, `${player.name} 打出一对【${def.name}】，企图从 ${target.name} 处偷牌。`);

  openNopeWindow(state, {
    playerId: player.id,
    effect: 'collectible',
    cards: [a, b],
    targetId: target.id,
    nopeCount: 0,
    deadline: now + state.rules.nopeWindowMs,
  });
  return { ok: true, state };
}

function openNopeWindow(state: GameState, pending: PendingPlay): void {
  state.pending = pending;
  state.phase = 'nope_window';
}

// ───────────────────────── 否决 ─────────────────────────

function handlePlayNope(state: GameState, action: Extract<GameAction, { type: 'PLAY_NOPE' }>, now: number): ApplyResult {
  if (state.phase !== 'nope_window' || !state.pending) return fail(state, '当前没有可否决的牌');
  const player = findPlayer(state, action.playerId);
  if (!player || !player.alive) return fail(state, '你不能否决');

  const idx = player.hand.findIndex((c) => c.uid === action.cardUid);
  if (idx < 0) return fail(state, '你没有这张牌');
  const card = player.hand[idx]!;
  if (getCardDef(card.defId).effect !== 'nope') return fail(state, '这不是否决卡');

  player.hand.splice(idx, 1);
  state.discard.push(card);
  state.pending.nopeCount += 1;
  // 重置窗口，给其他人反否决的机会
  state.pending.deadline = now + state.rules.nopeWindowMs;
  const willCancel = state.pending.nopeCount % 2 === 1;
  pushLog(state, `${player.name} 打出【否决】（当前${willCancel ? '将取消' : '已抵消'}该效果）。`);
  return { ok: true, state };
}

// ───────────────────────── 结算待定牌（窗口超时） ─────────────────────────

function handleResolvePending(state: GameState): ApplyResult {
  if (state.phase !== 'nope_window' || !state.pending) return fail(state, '没有待结算的牌');
  const pending = state.pending;

  // 奇数次否决 = 取消
  if (pending.nopeCount % 2 === 1) {
    pushLog(state, `【${cardName(pending.cards[0]!.defId)}】被否决，效果取消。`);
    state.pending = null;
    state.phase = 'awaiting_action';
    return { ok: true, state };
  }

  state.pending = null;
  state.phase = 'awaiting_action';
  return executeEffect(state, pending);
}

// ───────────────────────── 效果执行 ─────────────────────────

function executeEffect(state: GameState, pending: PendingPlay): ApplyResult {
  const actor = findPlayer(state, pending.playerId);
  if (!actor) return fail(state, '出牌者已不存在');
  const privateReveals: PrivateReveal[] = [];

  switch (pending.effect) {
    case 'skip': {
      state.turnsRemaining -= 1;
      pushLog(state, `${actor.name} 跳过，无需抽牌。`);
      if (state.turnsRemaining <= 0) advanceTurn(state, 1);
      break;
    }
    case 'attack': {
      const carry = Math.max(0, state.turnsRemaining - 1); // 自己尚欠的额外回合一并转嫁
      pushLog(state, `${actor.name} 发动攻击！`);
      advanceTurn(state, 2 + carry);
      break;
    }
    case 'shuffle': {
      state.seed = nextSeed(state.seed);
      shuffleInPlace(state.deck, mulberry32(state.seed));
      pushLog(state, `${actor.name} 洗了牌堆。`);
      break;
    }
    case 'see_future': {
      const n = Math.min(state.rules.seeFutureCount, state.deck.length);
      // 牌堆顶 = 数组末尾；按「从顶往下」顺序取
      const top: CardInstance[] = [];
      for (let i = 0; i < n; i++) top.push(state.deck[state.deck.length - 1 - i]!);
      privateReveals.push({ playerId: actor.id, kind: 'see_future', cards: top });
      pushLog(state, `${actor.name} 洞察了未来。`);
      break;
    }
    case 'favor': {
      const target = pending.targetId ? findPlayer(state, pending.targetId) : undefined;
      if (!target || !target.alive || target.hand.length === 0) {
        pushLog(state, `索取失败：目标无牌可给。`);
        break;
      }
      // 进入等待目标给牌阶段
      state.pending = pending;
      state.phase = 'awaiting_favor';
      pushLog(state, `${actor.name} 向 ${target.name} 索取一张牌，等待对方选择。`);
      break;
    }
    case 'collectible': {
      const target = pending.targetId ? findPlayer(state, pending.targetId) : undefined;
      if (!target || !target.alive || target.hand.length === 0) {
        pushLog(state, `偷牌失败：目标无牌可偷。`);
        break;
      }
      // 随机偷一张
      const rng = mulberry32((state.seed = nextSeed(state.seed)));
      const stealIdx = Math.floor(rng() * target.hand.length);
      const [stolen] = target.hand.splice(stealIdx, 1);
      if (stolen) {
        actor.hand.push(stolen);
        pushLog(state, `${actor.name} 从 ${target.name} 处偷走了一张牌。`);
      }
      break;
    }
    default:
      pushLog(state, `效果 ${pending.effect} 暂未实现。`);
  }

  return { ok: true, state, privateReveals: privateReveals.length ? privateReveals : undefined };
}

// ───────────────────────── 索取：目标给牌 ─────────────────────────

function handleGiveFavor(state: GameState, action: Extract<GameAction, { type: 'GIVE_FAVOR' }>): ApplyResult {
  if (state.phase !== 'awaiting_favor' || !state.pending || state.pending.effect !== 'favor') {
    return fail(state, '当前无需给牌');
  }
  if (state.pending.targetId !== action.playerId) return fail(state, '不该由你给牌');
  const giver = findPlayer(state, action.playerId);
  const receiver = findPlayer(state, state.pending.playerId);
  if (!giver || !receiver) return fail(state, '玩家不存在');

  const idx = giver.hand.findIndex((c) => c.uid === action.cardUid);
  if (idx < 0) return fail(state, '你没有这张牌');
  const [card] = giver.hand.splice(idx, 1);
  if (card) receiver.hand.push(card);
  pushLog(state, `${giver.name} 把一张牌给了 ${receiver.name}。`);

  state.pending = null;
  state.phase = 'awaiting_action';
  return { ok: true, state };
}

// ───────────────────────── 抽牌（结束回合段） ─────────────────────────

function handleDraw(state: GameState, action: Extract<GameAction, { type: 'DRAW_CARD' }>): ApplyResult {
  if (state.phase !== 'awaiting_action') return fail(state, '当前不能抽牌');
  const player = currentPlayer(state);
  if (player.id !== action.playerId) return fail(state, '还没轮到你');
  if (!player.alive) return fail(state, '你已出局');
  if (state.deck.length === 0) return fail(state, '牌堆已空');

  const card = state.deck.pop()!;
  const def = getCardDef(card.defId);

  if (def.effect === 'exploding_kitten') {
    const defuseIdx = player.hand.findIndex((c) => getCardDef(c.defId).effect === 'defuse');
    if (defuseIdx >= 0) {
      const [defuse] = player.hand.splice(defuseIdx, 1);
      if (defuse) state.discard.push(defuse);
      state.pendingKitten = card;
      state.defuserId = player.id;
      state.phase = 'awaiting_defuse_placement';
      pushLog(state, `💥 ${player.name} 抽到炸弹喵，用拆弹卡化解！请选择把炸弹塞回的位置。`);
      return { ok: true, state };
    }
    // 没有拆弹 → 出局
    player.alive = false;
    state.discard.push(card);
    pushLog(state, `💥💀 ${player.name} 抽到炸弹喵且无法拆除，出局！`);
    if (checkGameOver(state)) return { ok: true, state };
    advanceTurn(state, 1);
    return { ok: true, state };
  }

  // 普通牌：进手牌，完成一次抽牌
  player.hand.push(card);
  pushLog(state, `${player.name} 抽了一张牌。`);
  state.turnsRemaining -= 1;
  if (state.turnsRemaining <= 0) advanceTurn(state, 1);
  return { ok: true, state };
}

// ───────────────────────── 拆弹后插回炸弹 ─────────────────────────

function handlePlaceKitten(state: GameState, action: Extract<GameAction, { type: 'PLACE_KITTEN' }>): ApplyResult {
  if (state.phase !== 'awaiting_defuse_placement' || !state.pendingKitten) return fail(state, '当前无需插回炸弹');
  if (state.defuserId !== action.playerId) return fail(state, '不该由你操作');

  // index = 距牌堆顶的张数（0 = 下一张就抽到）。换算成数组下标。
  const fromTop = Math.max(0, Math.min(action.index, state.deck.length));
  const insertPos = state.deck.length - fromTop;
  state.deck.splice(insertPos, 0, state.pendingKitten);
  state.pendingKitten = null;
  state.defuserId = null;
  pushLog(state, `炸弹喵被偷偷塞回了牌堆。`);

  // 拆弹即完成本次抽牌，结束这一回合段
  state.phase = 'awaiting_action';
  state.turnsRemaining -= 1;
  if (state.turnsRemaining <= 0) advanceTurn(state, 1);
  return { ok: true, state };
}

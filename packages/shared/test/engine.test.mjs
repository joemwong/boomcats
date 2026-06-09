import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createGame,
  applyAction,
  toPlayerView,
  DEFAULT_RULES,
  getCardDef,
} from '../dist/index.js';

const seeds = [
  { id: 'p1', name: 'Alice', connected: true },
  { id: 'p2', name: 'Bob', connected: true },
];

function findCard(state, playerId, effect) {
  const p = state.players.find((x) => x.id === playerId);
  return p.hand.find((c) => getCardDef(c.defId).effect === effect);
}

test('setup: 每人发到拆弹卡，炸弹数 = 玩家数-1', () => {
  const s = createGame('r', seeds, DEFAULT_RULES, 12345);
  for (const p of s.players) {
    const defuses = p.hand.filter((c) => getCardDef(c.defId).effect === 'defuse').length;
    assert.equal(defuses, DEFAULT_RULES.defusesPerPlayer);
    assert.equal(p.hand.length, DEFAULT_RULES.startingHandSize + DEFAULT_RULES.defusesPerPlayer);
  }
  const kittens = s.deck.filter((c) => getCardDef(c.defId).effect === 'exploding_kitten').length;
  assert.equal(kittens, seeds.length - 1);
});

test('draw 普通牌后回合轮转', () => {
  let s = createGame('r', seeds, DEFAULT_RULES, 999);
  // 确保牌堆顶不是炸弹猫：把炸弹移到底部
  const ki = s.deck.findIndex((c) => getCardDef(c.defId).effect === 'exploding_kitten');
  if (ki >= 0) {
    const [k] = s.deck.splice(ki, 1);
    s.deck.unshift(k);
  }
  assert.equal(s.turnIndex, 0);
  const r = applyAction(s, { type: 'DRAW_CARD', playerId: 'p1' }, Date.now());
  assert.ok(r.ok, r.error);
  assert.equal(r.state.turnIndex, 1, '抽完应轮到下家');
});

test('skip 经否决窗口结算后结束回合', () => {
  let s = createGame('r', seeds, DEFAULT_RULES, 42);
  // 给 p1 塞一张 skip
  s.players[0].hand.push({ uid: 'skipX', defId: 'skip' });
  let r = applyAction(s, { type: 'PLAY_CARD', playerId: 'p1', cardUid: 'skipX' }, 1000);
  assert.ok(r.ok, r.error);
  assert.equal(r.state.phase, 'nope_window');
  r = applyAction(r.state, { type: 'RESOLVE_PENDING' }, 2000);
  assert.ok(r.ok, r.error);
  assert.equal(r.state.turnIndex, 1, 'skip 后应轮到下家');
});

test('否决会取消效果', () => {
  let s = createGame('r', seeds, DEFAULT_RULES, 77);
  s.players[0].hand.push({ uid: 'attackX', defId: 'attack' });
  s.players[1].hand.push({ uid: 'nopeX', defId: 'nope' });
  let r = applyAction(s, { type: 'PLAY_CARD', playerId: 'p1', cardUid: 'attackX' }, 0);
  assert.ok(r.ok, r.error);
  r = applyAction(r.state, { type: 'PLAY_NOPE', playerId: 'p2', cardUid: 'nopeX' }, 10);
  assert.ok(r.ok, r.error);
  assert.equal(r.state.pending.nopeCount, 1);
  r = applyAction(r.state, { type: 'RESOLVE_PENDING' }, 20);
  assert.ok(r.ok, r.error);
  // 攻击被否决：仍是 p1 的回合
  assert.equal(r.state.turnIndex, 0, '攻击被否决，回合不应转移');
  assert.equal(r.state.phase, 'awaiting_action');
});

test('抽到炸弹猫且有拆弹 → 进入插回阶段，之后牌堆含炸弹', () => {
  let s = createGame('r', seeds, DEFAULT_RULES, 555);
  // 强制牌堆顶为炸弹猫，并确保 p1 有拆弹
  s.deck.push({ uid: 'boom', defId: 'exploding_kitten' });
  if (!findCard(s, 'p1', 'defuse')) s.players[0].hand.push({ uid: 'def', defId: 'defuse' });
  let r = applyAction(s, { type: 'DRAW_CARD', playerId: 'p1' }, 0);
  assert.ok(r.ok, r.error);
  assert.equal(r.state.phase, 'awaiting_defuse_placement');
  assert.equal(r.state.defuserId, 'p1');
  r = applyAction(r.state, { type: 'PLACE_KITTEN', playerId: 'p1', index: 0 }, 0);
  assert.ok(r.ok, r.error);
  const kittens = r.state.deck.filter((c) => c.defId === 'exploding_kitten').length;
  assert.ok(kittens >= 1, '炸弹应被插回牌堆');
  assert.equal(r.state.turnIndex, 1, '拆弹完成结束回合');
});

test('抽到炸弹猫且无拆弹 → 出局并判定胜负（2人局）', () => {
  let s = createGame('r', seeds, DEFAULT_RULES, 222);
  // 清掉 p1 的拆弹，顶牌设为炸弹
  s.players[0].hand = s.players[0].hand.filter((c) => getCardDef(c.defId).effect !== 'defuse');
  s.deck.push({ uid: 'boom2', defId: 'exploding_kitten' });
  const r = applyAction(s, { type: 'DRAW_CARD', playerId: 'p1' }, 0);
  assert.ok(r.ok, r.error);
  assert.equal(r.state.phase, 'game_over');
  assert.equal(r.state.winnerId, 'p2');
});

test('视图脱敏：看不到他人手牌明细', () => {
  const s = createGame('r', seeds, DEFAULT_RULES, 1);
  const view = toPlayerView(s, 'p1');
  assert.ok(Array.isArray(view.you.hand) && view.you.hand.length > 0);
  const bob = view.players.find((p) => p.id === 'p2');
  assert.equal(typeof bob.handCount, 'number');
  assert.ok(!('hand' in bob), '他人对象不应包含 hand 明细');
});

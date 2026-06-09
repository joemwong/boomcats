import type { CardDef, CardInstance, PlayerState, RulesConfig } from '../types.js';
import { CARD_DEFS } from '../config/cards.js';
import { mulberry32, shuffleInPlace } from '../util/rng.js';

let uidCounter = 0;
function makeCard(defId: string): CardInstance {
  uidCounter += 1;
  return { uid: `c${uidCounter}_${defId}`, defId };
}

/** 按 countMode 计算某张卡在牌堆里要放多少张 */
function deckCountFor(def: CardDef, numPlayers: number): number {
  switch (def.countMode) {
    case 'fixed':
      return def.count;
    case 'perPlayer':
      return def.count * numPlayers;
    case 'perPlayerMinusOne':
      return def.count * (numPlayers - 1);
  }
}

export interface SetupResult {
  deck: CardInstance[];
  players: PlayerState[];
}

/**
 * 按《炸弹猫》标准流程构建一局：
 *  1. 先组「基础牌堆」：除炸弹猫、拆弹外的所有卡 + 配置里额外的拆弹卡。
 *  2. 给每名玩家发起手牌（startingHandSize 张）+ defusesPerPlayer 张拆弹。
 *  3. 把炸弹猫（玩家数 - 1 张）放回牌堆，洗匀。
 */
export function setupGame(
  playerSeeds: { id: string; name: string; connected: boolean }[],
  rules: RulesConfig,
  seed: number,
): SetupResult {
  const numPlayers = playerSeeds.length;
  const rng = mulberry32(seed);

  // 1. 组基础牌堆（不含炸弹猫；拆弹卡按配置的额外数量加入）
  const baseDeck: CardInstance[] = [];
  for (const def of CARD_DEFS) {
    if (def.effect === 'exploding_kitten') continue; // 炸弹猫稍后单独加
    const n = deckCountFor(def, numPlayers);
    for (let i = 0; i < n; i++) baseDeck.push(makeCard(def.id));
  }
  shuffleInPlace(baseDeck, rng);

  // 2. 发牌：每人 defusesPerPlayer 张拆弹 + startingHandSize 张普通牌
  const players: PlayerState[] = playerSeeds.map((p) => ({
    id: p.id,
    name: p.name,
    hand: [],
    alive: true,
    connected: p.connected,
  }));

  for (const player of players) {
    for (let i = 0; i < rules.defusesPerPlayer; i++) {
      player.hand.push(makeCard('defuse'));
    }
    for (let i = 0; i < rules.startingHandSize; i++) {
      const card = baseDeck.pop();
      if (card) player.hand.push(card);
    }
  }

  // 3. 放入炸弹猫（玩家数 - 1），整体洗匀
  const kittens = numPlayers - 1;
  for (let i = 0; i < kittens; i++) baseDeck.push(makeCard('exploding_kitten'));
  shuffleInPlace(baseDeck, rng);

  return { deck: baseDeck, players };
}

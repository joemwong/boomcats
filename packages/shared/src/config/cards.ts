import type { CardDef } from '../types.js';

/**
 * ╔══════════════════════════════════════════════════════════════╗
 * ║  卡牌配置 —— 这是「定制卡牌内容」的主入口                       ║
 * ╠══════════════════════════════════════════════════════════════╣
 * ║  · 改名字/说明/emoji：直接改对应字段                           ║
 * ║  · 调整某种卡的数量：改 count / countMode                      ║
 * ║  · 新增一张「复用已有效果」的卡：复制一项，换 id/名字即可       ║
 * ║    （例如再加一种猫卡，effect 仍用 'collectible'）             ║
 * ║  · 新增「全新机制」：需要先在 EffectKind 与 effects.ts 里实现   ║
 * ╚══════════════════════════════════════════════════════════════╝
 *
 * countMode 说明：
 *   fixed              → 牌堆放入 count 张
 *   perPlayer          → 每名玩家 count 张
 *   perPlayerMinusOne  → (玩家数 - 1) * count 张（炸弹猫专用）
 *
 * 注意：拆弹卡(defuse)和炸弹猫(exploding_kitten)的发放由引擎特殊处理
 *      （起手每人发 defusesPerPlayer 张拆弹；炸弹数 = 玩家数 - 1），
 *      其 count/countMode 仅用于「牌堆里额外」的部分。
 */
export const CARD_DEFS: CardDef[] = [
  {
    id: 'exploding_kitten',
    name: '炸弹喵',
    emoji: '💣🐱',
    description: '抽到它你就爆炸出局——除非手里有拆弹卡。',
    effect: 'exploding_kitten',
    countMode: 'perPlayerMinusOne',
    count: 1,
    nopeable: false,
    timing: 'turn',
  },
  {
    id: 'defuse',
    name: '拆弹',
    emoji: '✂️',
    description: '抽到炸弹喵时自动触发，化解爆炸，然后把炸弹偷偷塞回牌堆任意位置。',
    effect: 'defuse',
    // 牌堆里额外放 2 张（除了每人起手发的）
    countMode: 'fixed',
    count: 2,
    nopeable: false,
    timing: 'turn',
  },
  {
    id: 'nope',
    name: '否决',
    emoji: '🚫',
    description: '在别人出牌后的短暂窗口内打出，取消那张牌的效果。否决也能被否决！',
    effect: 'nope',
    countMode: 'fixed',
    count: 5,
    nopeable: false, // 否决本身通过「再出一张否决」来反制，不走常规否决窗口逻辑
    timing: 'reaction',
  },
  {
    id: 'attack',
    name: '攻击',
    emoji: '⚔️',
    description: '结束你的回合且不抽牌，强迫下一名玩家连续行动两次。',
    effect: 'attack',
    countMode: 'fixed',
    count: 4,
    nopeable: true,
    timing: 'turn',
  },
  {
    id: 'skip',
    name: '跳过',
    emoji: '⏭️',
    description: '结束你的回合且不用抽牌。',
    effect: 'skip',
    countMode: 'fixed',
    count: 4,
    nopeable: true,
    timing: 'turn',
  },
  {
    id: 'shuffle',
    name: '洗牌',
    emoji: '🔀',
    description: '把整个牌堆重新洗匀。怀疑下一张是炸弹时很有用。',
    effect: 'shuffle',
    countMode: 'fixed',
    count: 4,
    nopeable: true,
    timing: 'turn',
  },
  {
    id: 'see_future',
    name: '洞察未来',
    emoji: '🔮',
    description: '偷看牌堆顶的前 3 张（仅你可见）。',
    effect: 'see_future',
    countMode: 'fixed',
    count: 5,
    nopeable: true,
    timing: 'turn',
  },
  {
    id: 'favor',
    name: '索取',
    emoji: '🙏',
    description: '指定一名玩家，他必须从手牌中选一张给你。',
    effect: 'favor',
    countMode: 'fixed',
    count: 4,
    nopeable: true,
    timing: 'turn',
  },
  // ── 收集卡（猫卡）：单出无效果，凑两张相同可从指定玩家偷一张随机牌 ──
  {
    id: 'cat_taco',
    name: '塔可喵',
    emoji: '🌮🐱',
    description: '收集卡：两张相同的猫卡一起打出，可从指定玩家手中随机偷一张。',
    effect: 'collectible',
    countMode: 'fixed',
    count: 4,
    nopeable: true,
    timing: 'turn',
  },
  {
    id: 'cat_rainbow',
    name: '彩虹喵',
    emoji: '🌈🐱',
    description: '收集卡：两张相同的猫卡一起打出，可从指定玩家手中随机偷一张。',
    effect: 'collectible',
    countMode: 'fixed',
    count: 4,
    nopeable: true,
    timing: 'turn',
  },
  {
    id: 'cat_beard',
    name: '胡子喵',
    emoji: '🧔🐱',
    description: '收集卡：两张相同的猫卡一起打出，可从指定玩家手中随机偷一张。',
    effect: 'collectible',
    countMode: 'fixed',
    count: 4,
    nopeable: true,
    timing: 'turn',
  },
  {
    id: 'cat_potato',
    name: '土豆喵',
    emoji: '🥔🐱',
    description: '收集卡：两张相同的猫卡一起打出，可从指定玩家手中随机偷一张。',
    effect: 'collectible',
    countMode: 'fixed',
    count: 4,
    nopeable: true,
    timing: 'turn',
  },
];

/** 按 id 快速查表 */
export const CARD_BY_ID: Record<string, CardDef> = Object.fromEntries(
  CARD_DEFS.map((c) => [c.id, c]),
);

export function getCardDef(defId: string): CardDef {
  const def = CARD_BY_ID[defId];
  if (!def) throw new Error(`未知卡牌定义: ${defId}`);
  return def;
}

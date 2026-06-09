import type { RulesConfig } from '../types.js';

/**
 * ╔══════════════════════════════════════════════════════════════╗
 * ║  规则配置 —— 这是「定制玩法规则」的主入口                       ║
 * ╠══════════════════════════════════════════════════════════════╣
 * ║  想让游戏更刺激？试试：                                         ║
 * ║   · 调小 startingHandSize → 节奏更快、更危险                   ║
 * ║   · 调小 nopeWindowMs → 否决要手快                            ║
 * ║   · 调大 seeFutureCount → 洞察更强                            ║
 * ║   · 设置 turnTimerMs → 限时回合，逼出决策                      ║
 * ╚══════════════════════════════════════════════════════════════╝
 */
export const DEFAULT_RULES: RulesConfig = {
  minPlayers: 2,
  maxPlayers: 5,
  startingHandSize: 7,
  defusesPerPlayer: 1,
  seeFutureCount: 3,
  nopeWindowMs: 4000,
  turnTimerMs: 0, // 0 = 不限时
};

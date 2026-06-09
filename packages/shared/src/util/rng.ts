/**
 * 可复现的伪随机数生成器（mulberry32）。
 * 用确定性 RNG 而非 Math.random，是为了让洗牌可基于 seed 复现，
 * 便于单元测试与潜在的「回放/对局记录」功能。
 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 原地 Fisher–Yates 洗牌，使用传入的 rng。返回同一数组引用。 */
export function shuffleInPlace<T>(arr: T[], rng: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}

/** 推进 seed，得到下一个确定性 seed（用于每次洗牌后变更牌序）。 */
export function nextSeed(seed: number): number {
  // 简单的线性同余推进
  return (Math.imul(seed, 1664525) + 1013904223) >>> 0;
}

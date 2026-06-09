import type { GameState, PlayerView, PublicPlayer } from '../types.js';

/**
 * 把权威 GameState 脱敏成「发给某一名玩家」的个性化视图：
 *  · 只暴露本人的完整手牌；其他玩家仅给出手牌数量。
 *  · 不暴露牌堆顺序（洞察未来通过私密事件单独下发）。
 */
export function toPlayerView(state: GameState, viewerId: string): PlayerView {
  const me = state.players.find((p) => p.id === viewerId);
  const currentTurnPlayer = state.players[state.turnIndex];

  const players: PublicPlayer[] = state.players.map((p) => ({
    id: p.id,
    name: p.name,
    handCount: p.hand.length,
    alive: p.alive,
    connected: p.connected,
    isCurrentTurn: p.id === currentTurnPlayer?.id && state.phase !== 'game_over',
  }));

  return {
    roomId: state.roomId,
    phase: state.phase,
    you: {
      id: viewerId,
      hand: me ? me.hand : [],
      alive: me ? me.alive : false,
    },
    players,
    deckCount: state.deck.length,
    discardTop: state.discard.length ? state.discard[state.discard.length - 1]! : null,
    turnsRemaining: state.turnsRemaining,
    currentTurnPlayerId: state.phase === 'game_over' ? null : currentTurnPlayer?.id ?? null,
    pending: state.pending
      ? {
          playerId: state.pending.playerId,
          effect: state.pending.effect,
          cardDefIds: state.pending.cards.map((c) => c.defId),
          targetId: state.pending.targetId,
          nopeCount: state.pending.nopeCount,
          deadline: state.pending.deadline,
        }
      : null,
    awaitingFavorFrom: state.phase === 'awaiting_favor' ? state.pending?.targetId ?? null : null,
    awaitingDefuseFrom: state.phase === 'awaiting_defuse_placement' ? state.defuserId : null,
    log: state.log,
    winnerId: state.winnerId,
  };
}

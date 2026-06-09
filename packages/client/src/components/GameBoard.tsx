import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { CARD_BY_ID, type EffectKind, type GameAction, type PlayerView } from '@boomcats/shared';
import type { Peek, Session } from '../App.js';
import { emitAck } from '../socket.js';
import { CardView, CardBack } from './CardView.js';

interface Props {
  view: PlayerView;
  session: Session;
  peek: Peek | null;
  onToast: (msg: string) => void;
  onLeave: () => void;
}

const EFFECT_LABEL: Record<EffectKind, string> = {
  exploding_kitten: '炸弹喵',
  defuse: '拆弹',
  skip: '跳过',
  attack: '攻击',
  shuffle: '洗牌',
  see_future: '洞察未来',
  favor: '索取',
  nope: '否决',
  collectible: '偷牌',
};

export function GameBoard({ view, session, peek, onToast, onLeave }: Props) {
  const [selected, setSelected] = useState<string[]>([]);
  const [targetMode, setTargetMode] = useState<{ kind: 'favor' | 'pair'; cardUids: string[] } | null>(null);
  const [placeIndex, setPlaceIndex] = useState(0);
  const [, setTick] = useState(0);

  const me = view.you;
  const isMyTurn = view.currentTurnPlayerId === me.id && view.phase === 'awaiting_action';
  const amFavorGiver = view.awaitingFavorFrom === me.id;
  const amDefuser = view.awaitingDefuseFrom === me.id;
  const haveNope = me.hand.some((c) => CARD_BY_ID[c.defId]?.effect === 'nope');

  // 否决窗口倒计时刷新
  useEffect(() => {
    if (view.phase !== 'nope_window') return;
    const t = setInterval(() => setTick((n) => n + 1), 200);
    return () => clearInterval(t);
  }, [view.phase]);

  // 视图变化时清空本地选择，避免选中已不在手里的牌
  useEffect(() => {
    setSelected((sel) => sel.filter((uid) => me.hand.some((c) => c.uid === uid)));
  }, [view]); // eslint-disable-line react-hooks/exhaustive-deps

  async function send(action: GameAction) {
    try {
      await emitAck('game:action', action);
    } catch (e) {
      onToast((e as Error).message);
    }
  }

  function onHandClick(uid: string) {
    if (amFavorGiver) {
      void send({ type: 'GIVE_FAVOR', playerId: me.id, cardUid: uid });
      return;
    }
    if (!isMyTurn) return;
    setSelected((sel) => (sel.includes(uid) ? sel.filter((u) => u !== uid) : [...sel, uid]));
  }

  const selectedDefs = useMemo(
    () => selected.map((uid) => me.hand.find((c) => c.uid === uid)).filter(Boolean),
    [selected, me.hand],
  );

  const single = selected.length === 1 ? me.hand.find((c) => c.uid === selected[0]) : null;
  const singleEffect = single ? CARD_BY_ID[single.defId]?.effect : null;
  const canPlaySingle =
    !!single &&
    !!singleEffect &&
    ['skip', 'attack', 'shuffle', 'see_future', 'favor'].includes(singleEffect);

  const pairOk =
    selected.length === 2 &&
    selectedDefs.length === 2 &&
    selectedDefs[0]!.defId === selectedDefs[1]!.defId &&
    CARD_BY_ID[selectedDefs[0]!.defId]?.effect === 'collectible';

  function playSelected() {
    if (canPlaySingle && single) {
      if (singleEffect === 'favor') {
        setTargetMode({ kind: 'favor', cardUids: [single.uid] });
      } else {
        void send({ type: 'PLAY_CARD', playerId: me.id, cardUid: single.uid });
        setSelected([]);
      }
    } else if (pairOk) {
      setTargetMode({ kind: 'pair', cardUids: [...selected] });
    }
  }

  function chooseTarget(targetId: string) {
    if (!targetMode) return;
    if (targetMode.kind === 'favor') {
      void send({ type: 'PLAY_CARD', playerId: me.id, cardUid: targetMode.cardUids[0]!, targetId });
    } else {
      void send({
        type: 'PLAY_PAIR',
        playerId: me.id,
        cardUids: [targetMode.cardUids[0]!, targetMode.cardUids[1]!],
        targetId,
      });
    }
    setTargetMode(null);
    setSelected([]);
  }

  const targetable = view.players.filter((p) => p.alive && p.id !== me.id && p.handCount > 0);
  const pending = view.pending;
  const nopeRemain = pending ? Math.max(0, pending.deadline - Date.now()) : 0;

  return (
    <div className="board">
      {/* 对手区 */}
      <div className="opponents">
        {view.players
          .filter((p) => p.id !== me.id)
          .map((p) => (
            <div key={p.id} className={`opp ${p.isCurrentTurn ? 'active' : ''} ${p.alive ? '' : 'dead'}`}>
              <div className="opp-name">
                {p.name} {!p.connected && '📴'} {!p.alive && '💀'}
              </div>
              <CardBack count={p.handCount} />
              {p.isCurrentTurn && <div className="turn-flag">行动中</div>}
            </div>
          ))}
      </div>

      {/* 中央：牌堆 / 弃牌 / 状态 */}
      <div className="center-zone">
        <div className="pile">
          <CardBack count={view.deckCount} />
          <div className="pile-label">牌堆 {view.deckCount}</div>
        </div>
        <div className="pile">
          {view.discardTop ? <CardView defId={view.discardTop.defId} small /> : <div className="game-card empty" />}
          <div className="pile-label">弃牌堆</div>
        </div>
      </div>

      {/* 状态横幅 */}
      {view.phase === 'game_over' ? (
        <Banner kind="over">
          🏆 {view.players.find((p) => p.id === view.winnerId)?.name ?? '无人'} 获胜！
          <button className="btn ghost sm" onClick={onLeave}>
            返回大厅
          </button>
        </Banner>
      ) : view.phase === 'nope_window' && pending ? (
        <Banner kind="nope">
          <span>
            {view.players.find((p) => p.id === pending.playerId)?.name} 打出【
            {EFFECT_LABEL[pending.effect]}】
            {pending.nopeCount > 0 && `（已否决 ${pending.nopeCount} 次）`}
          </span>
          <div className="countbar">
            <div className="countbar-fill" style={{ width: `${(nopeRemain / 4000) * 100}%` }} />
          </div>
          {haveNope && me.alive && (
            <button
              className="btn warn sm"
              onClick={() => {
                const nope = me.hand.find((c) => CARD_BY_ID[c.defId]?.effect === 'nope');
                if (nope) void send({ type: 'PLAY_NOPE', playerId: me.id, cardUid: nope.uid });
              }}
            >
              🚫 否决
            </button>
          )}
        </Banner>
      ) : amFavorGiver ? (
        <Banner kind="action">被索取了！点击一张手牌交给对方。</Banner>
      ) : amDefuser ? (
        <Banner kind="action">
          <span>💣 拆弹成功！选择把炸弹喵塞回的位置（距牌堆顶 {placeIndex} 张）：</span>
          <input
            type="range"
            min={0}
            max={view.deckCount}
            value={Math.min(placeIndex, view.deckCount)}
            onChange={(e) => setPlaceIndex(Number(e.target.value))}
          />
          <button
            className="btn primary sm"
            onClick={() => send({ type: 'PLACE_KITTEN', playerId: me.id, index: placeIndex })}
          >
            塞回（顶部=0，越大越靠底）
          </button>
        </Banner>
      ) : isMyTurn ? (
        <Banner kind="turn">
          轮到你了{view.turnsRemaining > 1 ? `（需行动 ${view.turnsRemaining} 次）` : ''}
        </Banner>
      ) : (
        <Banner kind="wait">
          等待 {view.players.find((p) => p.id === view.currentTurnPlayerId)?.name} 行动…
        </Banner>
      )}

      {/* 洞察未来私密提示 */}
      {peek && peek.expiresAt > Date.now() && (
        <div className="peek">
          <span className="peek-title">🔮 牌堆顶（仅你可见）：</span>
          <div className="peek-cards">
            {peek.cards.map((c, i) => (
              <div key={i} className="peek-item">
                <span className="peek-rank">{i + 1}</span>
                <CardView defId={c.defId} small />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 我的手牌 + 操作 */}
      <div className="myzone">
        <div className="actions">
          {isMyTurn && (
            <>
              <button className="btn primary" disabled={!canPlaySingle && !pairOk} onClick={playSelected}>
                {pairOk ? '凑对偷牌' : '出这张牌'}
              </button>
              <button className="btn" onClick={() => send({ type: 'DRAW_CARD', playerId: me.id })}>
                抽牌结束回合
              </button>
            </>
          )}
        </div>
        <div className="hand">
          {me.hand.length === 0 && <span className="muted">（没有手牌）</span>}
          {me.hand.map((c) => (
            <CardView
              key={c.uid}
              defId={c.defId}
              selected={selected.includes(c.uid)}
              onClick={() => onHandClick(c.uid)}
            />
          ))}
        </div>
      </div>

      {/* 目标选择弹层 */}
      {targetMode && (
        <div className="overlay" onClick={() => setTargetMode(null)}>
          <div className="overlay-panel" onClick={(e) => e.stopPropagation()}>
            <h3>{targetMode.kind === 'favor' ? '向谁索取一张牌？' : '从谁那里偷牌？'}</h3>
            <div className="target-list">
              {targetable.length === 0 && <p className="muted">没有可选的目标</p>}
              {targetable.map((p) => (
                <button key={p.id} className="btn" onClick={() => chooseTarget(p.id)}>
                  {p.name}（{p.handCount} 张）
                </button>
              ))}
            </div>
            <button className="btn ghost sm" onClick={() => setTargetMode(null)}>
              取消
            </button>
          </div>
        </div>
      )}

      {/* 日志 */}
      <details className="log">
        <summary>对局日志</summary>
        <ul>
          {[...view.log].reverse().slice(0, 30).map((e, i) => (
            <li key={i}>{e.text}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}

function Banner({ kind, children }: { kind: string; children: ReactNode }) {
  return <div className={`banner ${kind}`}>{children}</div>;
}

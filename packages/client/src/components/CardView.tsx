import { CARD_BY_ID } from '@boomcats/shared';

interface Props {
  defId: string;
  selected?: boolean;
  onClick?: () => void;
  small?: boolean;
}

/** 一张卡的视觉呈现。未知 defId 时退化为占位卡背。 */
export function CardView({ defId, selected, onClick, small }: Props) {
  const def = CARD_BY_ID[defId];
  const cls = ['game-card', selected ? 'selected' : '', small ? 'small' : '', onClick ? 'clickable' : '']
    .filter(Boolean)
    .join(' ');

  if (!def) {
    return (
      <div className={cls} onClick={onClick}>
        <div className="card-emoji">🂠</div>
      </div>
    );
  }

  return (
    <div className={cls} onClick={onClick} title={def.description} data-effect={def.effect}>
      <div className="card-emoji">{def.emoji}</div>
      <div className="card-name">{def.name}</div>
      {!small && <div className="card-desc">{def.description}</div>}
    </div>
  );
}

/** 牌背（用于牌堆/对手手牌） */
export function CardBack({ count }: { count?: number }) {
  return (
    <div className="game-card back">
      <div className="card-emoji">🂠</div>
      {count !== undefined && <div className="card-count">{count}</div>}
    </div>
  );
}

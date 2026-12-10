import { CARD_BY_ID } from '@boomcats/shared';

interface Props {
  defId: string;
  selected?: boolean;
  onClick?: () => void;
  small?: boolean;
}

/**
 * 卡面切图：编译时把 assets/cards/*.svg 全部收集为 URL 映射，
 * 按 defId 查找对应插画；缺图时退化为 emoji。
 */
const cardArt = import.meta.glob<string>('../assets/cards/*.svg', {
  eager: true,
  query: '?url',
  import: 'default',
});

function artUrl(name: string): string | undefined {
  return cardArt[`../assets/cards/${name}.svg`];
}

const BACK_ART = artUrl('_back');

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

  const art = artUrl(def.id);

  return (
    <div className={cls} onClick={onClick} title={def.description} data-effect={def.effect}>
      {art ? (
        <img className="card-art" src={art} alt={def.name} draggable={false} />
      ) : (
        <div className="card-emoji">{def.emoji}</div>
      )}
      <div className="card-name">{def.name}</div>
      {!small && <div className="card-desc">{def.description}</div>}
    </div>
  );
}

/** 牌背（用于牌堆/对手手牌） */
export function CardBack({ count }: { count?: number }) {
  return (
    <div className="game-card back">
      {BACK_ART ? (
        <img className="card-art back-art" src={BACK_ART} alt="牌背" draggable={false} />
      ) : (
        <div className="card-emoji">🂠</div>
      )}
      {count !== undefined && <div className="card-count">{count}</div>}
    </div>
  );
}

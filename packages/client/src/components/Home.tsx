import { useState } from 'react';

interface Props {
  onCreate: (name: string) => void;
  onJoin: (roomId: string, name: string) => void;
}

export function Home({ onCreate, onJoin }: Props) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');

  const trimmed = name.trim();

  return (
    <div className="home">
      <h1 className="title">🐱💣 炸弹喵</h1>
      <p className="subtitle">参考《炸弹猫》的多人抽卡对战 · 卡牌与规则皆可配置</p>

      <div className="card-panel">
        <label className="field">
          <span>你的昵称</span>
          <input
            value={name}
            maxLength={16}
            placeholder="输入昵称"
            onChange={(e) => setName(e.target.value)}
          />
        </label>

        <button className="btn primary" disabled={!trimmed} onClick={() => onCreate(trimmed)}>
          创建房间
        </button>

        <div className="divider">或</div>

        <label className="field">
          <span>房间码</span>
          <input
            value={code}
            maxLength={4}
            placeholder="如 AB3K"
            style={{ textTransform: 'uppercase' }}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
          />
        </label>
        <button
          className="btn"
          disabled={!trimmed || code.length < 4}
          onClick={() => onJoin(code, trimmed)}
        >
          加入房间
        </button>
      </div>

      <p className="hint">提示：把房间码发给朋友，2–5 人即可开局。</p>
    </div>
  );
}

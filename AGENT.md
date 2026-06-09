# AGENT.md — 炸弹喵 / BoomCats 开发指南

> 面向 AI 编程助手与二次开发工程师。读完即可理解全貌，无需逐文件阅读。

---

## 一句话

Web 多人抽卡对战（参考《炸弹猫》）。三个 npm workspace：`shared`（纯引擎+配置）、`server`（Socket.IO）、`client`（React）。权威状态在服务端，引擎是纯函数 reducer。

---

## 技术决策 (ADR)

| 决策 | 选择 | 原因 |
|---|---|---|
| 整体语言 | 全 TypeScript（monorepo, npm workspaces） | 前后端共享类型与引擎，减少协议漂移 |
| 实时通信 | Socket.IO | 自带重连、房间、ack，比裸 WebSocket 省事 |
| 游戏引擎 | 纯函数 reducer，零依赖 | 可测试、可在任意端复用、便于回放 |
| 权威性 | 服务端单一可信状态 + 脱敏视图 | 防作弊；客户端拿不到他人手牌/牌堆顺序 |
| 前端构建 | Vite + React | 游戏是 SPA，无需 SSR，HMR 快 |
| 随机性 | 基于 seed 的 mulberry32 | 洗牌可复现，便于测试与日后回放 |
| 存储 | 内存（无数据库） | MVP 单实例足够；对局短暂、无需持久化 |

---

## 数据流（务必理解）

1. 客户端发 `game:action`（带某个 `GameAction`）。
2. 服务端用连接身份**覆盖** action 里的 `playerId`（防冒名），调用 `GameSession.handleAction`。
3. `handleAction` → `applyAction(state, action, now)`（纯函数）→ 新 `GameState` + 可选 `privateReveals`。
4. 若进入 `nope_window`，`GameSession` 起一个定时器，到 `pending.deadline` 触发 `RESOLVE_PENDING`。
5. 每次状态变化，服务端对房间内**每名玩家**调用 `toPlayerView(state, playerId)`，分别 emit `game:view`。
6. 私密信息（洞察未来结果）通过 `game:private` 单独发给当事人。

```
client ──game:action──▶ server ──applyAction──▶ engine
client ◀──game:view──── server ◀──new state──── engine   (每人一份脱敏视图)
client ◀──game:private─ server  (仅洞察未来当事人)
```

---

## 核心类型（`shared/src/types.ts`）

- `CardDef` / `RulesConfig`：**配置**结构（定制入口）。
- `CardInstance`：带 `uid` 的实体卡（区分同名多张）。
- `GameState`：权威状态（deck 末尾=牌堆顶）。
- `GameAction`：玩家动作联合类型。
- `PlayerView` / `PublicPlayer`：脱敏后发给客户端的视图。
- `ClientToServerEvents` / `ServerToClientEvents`：Socket.IO 事件协议（前后端共用）。

---

## 引擎状态机（`shared/src/engine/engine.ts`）

`GamePhase`：
- `awaiting_action` — 当前玩家可出牌或抽牌
- `nope_window` — 有可否决的牌待结算，开放否决（服务端定时器结算）
- `awaiting_favor` — 等被索取者选一张牌
- `awaiting_defuse_placement` — 拆弹者选炸弹插回位置
- `game_over`

回合机制：`turnsRemaining` 表示当前玩家本段还要完成的抽牌次数；攻击会把 `2 + 自己剩余` 转嫁给下家（支持叠加）。

---

## 常见二次开发任务

### 1. 调整某种卡的数量 / 文案
改 `shared/src/config/cards.ts` 对应项的 `count` / `countMode` / `name` / `description` / `emoji`。`npm run build:shared` 后生效。

### 2. 新增一张「复用已有效果」的卡
在 `CARD_DEFS` 复制一项，换 `id`/`name`/`emoji`，`effect` 选已有的（如再加一种猫卡用 `'collectible'`）。无需改引擎。

### 3. 新增一个**全新机制**（需要写代码）
1. 在 `types.ts` 的 `EffectKind` 加一个新值。
2. 在 `engine.ts` 的 `executeEffect` 的 `switch` 里加分支实现效果。
3. 若需要新的玩家交互（像 favor 那样等待响应），新增一个 `GamePhase` 和对应的 `GameAction`，并在 `applyAction`、`toPlayerView`、客户端 `GameBoard` 里处理。
4. 在 `cards.ts` 加引用该 `effect` 的卡。
5. 在 `shared/test/engine.test.mjs` 加测试，`npm test` 验证。

### 4. 调整规则（手牌数 / 否决窗口 / 限时等）
改 `shared/src/config/rules.ts`。

### 5. 增加房间/大厅功能
房间逻辑在 `server/src/rooms.ts`，Socket 事件在 `server/src/index.ts`。

### 6. 改 UI
牌桌在 `client/src/components/GameBoard.tsx`，单卡渲染在 `CardView.tsx`，大厅在 `Home.tsx` / `RoomLobby.tsx`，样式集中在 `client/src/styles.css`。

---

## 代码风格约定

- 引擎**保持纯函数**：不做 I/O、不读时钟（时间由参数 `now` 传入）、不打印日志（用 `state.log`）。
- 所有玩家可见的事件写进 `state.log`；私密信息走 `privateReveals`。
- 服务端永远**不信任**客户端传来的 `playerId`，以连接身份为准。
- 新增 Socket 事件要同时更新 `shared/src/types.ts` 里的事件协议接口。
- 牌堆约定：`deck` 数组**末尾 = 牌堆顶**（下一张抽到的牌）。

---

## 测试

```bash
npm test   # 等价于 packages/shared: build + node --test test/*.test.mjs
```
测试覆盖：发牌正确性、回合轮转、跳过、否决取消、拆弹插回、出局判负、视图脱敏。
新增机制请补测试。

---

## 已知限制 & 后续方向

| 限制 | 方向 |
|---|---|
| 状态在单进程内存 | 引入 Redis 适配器 + 共享存储以支持多实例 |
| 全员断线即解散房间 | 加宽限期 / 持久化对局 |
| 无账号体系 | 接入登录，记录战绩 |
| 定制仅限改配置文件 | 做可视化卡牌/规则编辑器（曾作为备选方案） |
| 无观战 / 重赛 | 加观战位与「再来一局」 |
| 否决窗口固定时长 | 已可在 rules 配；可做「全员 pass 即提前结算」 |

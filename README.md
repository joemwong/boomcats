# 🐱💣 炸弹喵 · BoomCats

一个 Web 端的**多人实时抽卡桌游**，玩法参考《炸弹猫 / Exploding Kittens》：
轮流抽牌，抽到炸弹喵就出局，最后存活者获胜。**卡牌内容与规则全部可通过配置文件定制**，方便玩出花样。

> 统一 TypeScript 技术栈 · 纯函数式权威游戏引擎 · Socket.IO 实时同步 · 引擎已带单元测试

---

## 玩法一览

- 2–5 名玩家在一个房间内对战，房主点击开始发牌。
- 轮到你时，可以打出任意数量的功能牌，最后**抽一张牌结束回合**。
- 抽到**炸弹喵 💣🐱** 就爆炸出局——除非你有**拆弹 ✂️**，拆弹后可把炸弹偷偷塞回牌堆任意位置。
- 功能牌：跳过、攻击、洗牌、洞察未来、索取、否决、以及凑对偷牌的「猫卡」。
- 任何可被否决的牌打出后会有一个短暂的**否决窗口**，其他人可以打出**否决 🚫** 取消它（否决还能被再否决）。

---

## 技术栈与架构

```
┌────────────────────────────────────────────────────────────┐
│  packages/client  (Vite + React + socket.io-client)        │
│  大厅 / 房间 / 牌桌 UI，按玩家脱敏后的视图渲染              │
└───────────────────────────┬────────────────────────────────┘
                            │  Socket.IO (WebSocket)
                            ▼
┌────────────────────────────────────────────────────────────┐
│  packages/server  (Node + Express + Socket.IO)             │
│  房间管理 / 重连 / 否决窗口定时器 / 持有权威 GameState      │
└───────────────────────────┬────────────────────────────────┘
                            │  纯函数调用
                            ▼
┌────────────────────────────────────────────────────────────┐
│  packages/shared  (零运行时依赖的 TS 游戏引擎)             │
│  类型 · 卡牌配置 · 规则配置 · 发牌 · reducer · 视图脱敏     │
└────────────────────────────────────────────────────────────┘
```

权威状态只存在于服务端内存中，引擎是纯函数 `applyAction(state, action) → newState`，
客户端只收到**脱敏视图**（看不到别人的手牌和牌堆顺序），所有合法性校验在服务端完成。

| 包 | 作用 | 关键文件 |
|---|---|---|
| `@boomcats/shared` | 游戏引擎 + 配置 + 类型 | `src/engine/engine.ts`、`src/config/*` |
| `@boomcats/server` | Socket.IO 服务器 + 房间 | `src/index.ts`、`src/rooms.ts`、`src/gameSession.ts` |
| `@boomcats/client` | React 前端 | `src/App.tsx`、`src/components/*` |

---

## 快速开始

**前置要求**：Node.js 20+（推荐 22）

```bash
# 1. 安装依赖（npm workspaces，一次装全部子包）
npm install

# 2. 先构建共享引擎包（server/client 依赖它的产物）
npm run build:shared

# 3. 同时启动后端 + 前端（开发模式，带热更新）
npm run dev
```

启动后：

- 前端：http://localhost:5173
- 后端：http://localhost:8080 （`/health` 可探活）

开发模式下 Vite 会把 `/socket.io` 代理到后端，无需关心跨域。

### 本地多人测试

开一个浏览器标签创建房间，记下 4 位**房间码**；再开几个标签（或无痕窗口 / 其他设备同一局域网）用房间码加入，房主点「开始游戏」即可。

---

## 常用命令

```bash
npm run dev            # 同时跑 server + client（开发）
npm run dev:server     # 只跑后端
npm run dev:client     # 只跑前端
npm run build          # 构建全部（shared → server → client）
npm test               # 运行游戏引擎单元测试（packages/shared）
```

---

## 定制卡牌与规则

这是本项目的核心卖点。**无需改动引擎或 UI**，只改配置文件即可：

- **卡牌**：`packages/shared/src/config/cards.ts`
  改名字 / 说明 / emoji、调整各类卡数量、新增「复用已有效果」的卡（如再加一种猫卡）。
- **规则**：`packages/shared/src/config/rules.ts`
  起手手牌数、拆弹数、洞察张数、否决窗口时长、回合限时、人数上下限等。

改完执行 `npm run build:shared` 重启即可生效。更深入的扩展（新增全新机制）见 [`AGENT.md`](./AGENT.md)。

---

## 生产部署提示

1. `npm run build` 产出：server → `packages/server/dist`，client → `packages/client/dist`（静态资源）。
2. 后端用 `node packages/server/dist/index.js` 启动；用 Nginx/Caddy 托管前端静态文件。
3. 若前后端不同域，前端构建前设置 `VITE_SERVER_URL` 指向后端，并在后端设置 `CLIENT_ORIGIN`。
4. 当前游戏状态保存在**单进程内存**中（适合单实例）；多实例横向扩展需要引入 Redis 适配器与共享存储，属于后续工作。

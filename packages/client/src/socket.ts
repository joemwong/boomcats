import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents, AckResult } from '@boomcats/shared';

// 同源连接；开发模式下由 Vite 代理 /socket.io 到后端 :8080。
// 生产可用 VITE_SERVER_URL 指定后端地址。
const URL = import.meta.env.VITE_SERVER_URL || undefined;

export const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io(URL, {
  autoConnect: true,
});

/** 把 socket 的 callback-ack 风格封装成 Promise，便于 async/await。 */
export function emitAck<T>(
  event: keyof ClientToServerEvents,
  ...args: unknown[]
): Promise<T> {
  return new Promise((resolve, reject) => {
    (socket.emit as (e: string, ...a: unknown[]) => void)(event, ...args, (res: AckResult<T>) => {
      if (res.ok) resolve(res.data);
      else reject(new Error(res.error));
    });
  });
}

import type { ChatMessage } from '@privatechat/shared';
import { io, type Socket } from 'socket.io-client';
import { ADMIN_ORIGIN, CUSTOMER_ORIGIN, type Browser } from './helpers.js';

function connect(
  path: '/customer' | '/admin',
  origin: string,
  cookieHeader: string,
  port: number,
  transports: ('websocket' | 'polling')[] = ['websocket'],
): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Socket 连接超时')), 10_000);
    let settled = false;
    const socket = io(`http://127.0.0.1:${port}${path}`, {
      transports,
      reconnection: false,
      extraHeaders: { Origin: origin, Cookie: cookieHeader },
    });
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn();
    };
    socket.once('connection:ready', () => finish(() => resolve(socket)));
    socket.on('connect_error', (err) => finish(() => reject(err)));
    socket.on('disconnect', (reason) => {
      if (!settled) finish(() => reject(new Error(`Socket 断开: ${reason}`)));
    });
  });
}

export function emitAck<T>(
  socket: Socket,
  event: string,
  body: unknown,
  timeoutMs = 10_000,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${event} 应答超时`)), timeoutMs);
    socket.emit(event, body, (ack: T) => {
      clearTimeout(timer);
      resolve(ack);
    });
  });
}

export function connectCustomer(browser: Browser, port: number): Promise<Socket> {
  return connect('/customer', CUSTOMER_ORIGIN, browser.cookieHeader, port);
}

export function connectCustomerPolling(browser: Browser, port: number): Promise<Socket> {
  return connect('/customer', CUSTOMER_ORIGIN, browser.cookieHeader, port, ['polling']);
}

export function connectAdmin(browser: Browser, port: number): Promise<Socket> {
  return connect('/admin', ADMIN_ORIGIN, browser.cookieHeader, port);
}

export function waitForDisconnect(socket: Socket, timeoutMs = 8000): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!socket.connected) {
      resolve('not-connected');
      return;
    }
    const timer = setTimeout(() => reject(new Error('等待 Socket 断开超时')), timeoutMs);
    socket.once('disconnect', (reason) => {
      clearTimeout(timer);
      resolve(reason);
    });
  });
}

export function waitForMessageNew(socket: Socket, timeoutMs = 5000): Promise<ChatMessage> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('等待 message:new 超时')), timeoutMs);
    socket.once('message:new', (msg: ChatMessage) => {
      clearTimeout(timer);
      resolve(msg);
    });
  });
}

export async function closeSocket(socket: Socket | undefined): Promise<void> {
  if (!socket) return;
  await new Promise<void>((resolve) => {
    if (!socket.connected) {
      resolve();
      return;
    }
    socket.once('disconnect', () => resolve());
    socket.disconnect();
  });
}

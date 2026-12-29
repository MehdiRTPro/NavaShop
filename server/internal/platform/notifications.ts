import { EventEmitter } from 'node:events';
import { Router, type Request, type Response } from 'express';
import { newId } from './idgen.ts';

export type AdminNotificationType = 'order_created' | 'comment_created';

export interface OrderCreatedNotification {
  id: string;
  type: 'order_created';
  title: string;
  message: string;
  href: string;
  created_at: string;
  order_id: string;
  order_number: string;
  customer_name: string;
  total_rial: number;
  item_count: number;
}

export interface CommentCreatedNotification {
  id: string;
  type: 'comment_created';
  title: string;
  message: string;
  href: string;
  created_at: string;
  comment_id: string;
  post_id: string;
  post_title: string;
  author_name: string;
  body_preview: string;
}

export type AdminNotification = OrderCreatedNotification | CommentCreatedNotification;

function truncatePreview(text: string, maxLen = 120): string {
  const normalized = (text || '').replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLen) return normalized;
  return `${normalized.slice(0, maxLen).trimEnd()}…`;
}

export function canReceiveNotification(
  permissions: Set<string> | undefined,
  type: AdminNotificationType,
): boolean {
  if (!permissions) return false;
  if (type === 'order_created') {
    return permissions.has('orders.view') || permissions.has('dashboard.view');
  }
  return permissions.has('blog.comments_moderate') || permissions.has('dashboard.view');
}

export class NotificationHub {
  private readonly emitter = new EventEmitter();
  private readonly buffer: AdminNotification[] = [];
  private readonly maxBuffer: number;

  constructor(maxBuffer = 60) {
    this.maxBuffer = maxBuffer;
    this.emitter.setMaxListeners(100);
  }

  private push(entry: AdminNotification): AdminNotification {
    this.buffer.unshift(entry);
    if (this.buffer.length > this.maxBuffer) {
      this.buffer.length = this.maxBuffer;
    }
    this.emitter.emit('notification', entry);
    return entry;
  }

  publishOrderCreated(input: {
    order_id: string;
    order_number: string;
    customer_name: string;
    total_rial: number;
    item_count: number;
    created_at?: string;
  }): OrderCreatedNotification {
    const safeCustomer = (input.customer_name || 'مشتری').trim().slice(0, 80) || 'مشتری';
    const entry: OrderCreatedNotification = {
      id: newId('ntf'),
      type: 'order_created',
      title: `سفارش جدید ${input.order_number}`,
      message: `${safeCustomer} یک سفارش جدید ثبت کرد.`,
      href: `/orders/${encodeURIComponent(input.order_id)}`,
      created_at: input.created_at || new Date().toISOString(),
      order_id: input.order_id,
      order_number: input.order_number,
      customer_name: safeCustomer,
      total_rial: Math.max(0, Math.round(Number(input.total_rial) || 0)),
      item_count: Math.max(0, Math.round(Number(input.item_count) || 0)),
    };
    return this.push(entry) as OrderCreatedNotification;
  }

  publishCommentCreated(input: {
    comment_id: string;
    post_id: string;
    post_title: string;
    author_name: string;
    body_preview: string;
    created_at?: string;
  }): CommentCreatedNotification {
    const safeAuthor = (input.author_name || 'کاربر').trim().slice(0, 80) || 'کاربر';
    const safePostTitle = truncatePreview(input.post_title || 'مطلب وبلاگ', 80);
    const preview = truncatePreview(input.body_preview || '', 120);
    const entry: CommentCreatedNotification = {
      id: newId('ntf'),
      type: 'comment_created',
      title: 'دیدگاه جدید وبلاگ',
      message: `${safeAuthor} روی «${safePostTitle}» دیدگاه ثبت کرد.`,
      href: '/blog/comments',
      created_at: input.created_at || new Date().toISOString(),
      comment_id: input.comment_id,
      post_id: input.post_id,
      post_title: safePostTitle,
      author_name: safeAuthor,
      body_preview: preview,
    };
    return this.push(entry) as CommentCreatedNotification;
  }

  getRecent(permissions: Set<string> | undefined, limit = 25): AdminNotification[] {
    if (!permissions) return [];
    const safeLimit = Math.min(this.maxBuffer, Math.max(1, Math.round(limit)));
    return this.buffer.filter((item) => canReceiveNotification(permissions, item.type)).slice(0, safeLimit);
  }

  subscribe(onNotification: (entry: AdminNotification) => void): () => void {
    this.emitter.on('notification', onNotification);
    return () => {
      this.emitter.off('notification', onNotification);
    };
  }
}

function writeSseEvent(res: Response, event: string, id: string, data: unknown): void {
  if (res.writableEnded || res.destroyed) return;
  res.write(`id: ${id}\n`);
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

export function createNotificationsRouter(hub: NotificationHub): Router {
  const router = Router();

  router.get('/recent', (req: Request, res: Response) => {
    const permissions = req.staffAuth?.permissions;
    const limitRaw = Number(req.query.limit || 25);
    const limit = Number.isFinite(limitRaw) ? limitRaw : 25;
    res.json({
      data: {
        notifications: hub.getRecent(permissions, limit),
        server_time: new Date().toISOString(),
      },
    });
  });

  router.get('/stream', (req: Request, res: Response) => {
    const permissions = req.staffAuth?.permissions;
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    writeSseEvent(res, 'init', `init-${Date.now()}`, {
      notifications: hub.getRecent(permissions, 25),
      server_time: new Date().toISOString(),
    });

    const unsubscribe = hub.subscribe((entry) => {
      if (!canReceiveNotification(permissions, entry.type)) return;
      writeSseEvent(res, 'notification', entry.id, entry);
    });

    const keepalive = setInterval(() => {
      if (res.writableEnded || res.destroyed) return;
      res.write(': keepalive\n\n');
    }, 20_000);
    keepalive.unref();

    const cleanup = () => {
      clearInterval(keepalive);
      unsubscribe();
    };

    req.on('close', cleanup);
    res.on('close', cleanup);
  });

  return router;
}

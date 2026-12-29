import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { Clock } from '../../platform/clock.ts';
import type { AppConfig } from '../../platform/config.ts';
import { Errors } from '../../platform/errors.ts';
import { newId } from '../../platform/idgen.ts';
import type { PaginationParams } from '../../platform/pagination.ts';
import { normalizePersianText } from '../../platform/persian.ts';
import type { AuditRecorder } from '../audit/service.ts';
import type { MediaPublic, MediaRow } from './model.ts';
import type { MediaRepository } from './repository.ts';

const MAX_BYTES = 5 * 1024 * 1024; // 5MB
const MAX_DIMENSION = 8000;

interface SniffedImage {
  mime: string;
  ext: string;
  width: number | null;
  height: number | null;
}

export function sniffAndInspectImage(buf: Buffer): SniffedImage | null {
  if (buf.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    const width = buf.length >= 24 ? buf.readUInt32BE(16) : null;
    const height = buf.length >= 24 ? buf.readUInt32BE(20) : null;
    return { mime: 'image/png', ext: 'png', width, height };
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    let offset = 2;
    let width: number | null = null;
    let height: number | null = null;
    while (offset + 4 < buf.length) {
      if (buf[offset] !== 0xff) break;
      const marker = buf[offset + 1];
      offset += 2;
      if (marker === 0xd8 || marker === 0xd9) continue;
      if (offset + 2 > buf.length) break;
      const segLen = buf.readUInt16BE(offset);
      if (marker >= 0xc0 && marker <= 0xc3 && offset + 7 <= buf.length) {
        height = buf.readUInt16BE(offset + 3);
        width = buf.readUInt16BE(offset + 5);
        break;
      }
      offset += segLen;
    }
    return { mime: 'image/jpeg', ext: 'jpg', width, height };
  }

  // GIF87a / GIF89a
  const head6 = buf.subarray(0, 6).toString('ascii');
  if (head6 === 'GIF87a' || head6 === 'GIF89a') {
    const width = buf.readUInt16LE(6);
    const height = buf.readUInt16LE(8);
    return { mime: 'image/gif', ext: 'gif', width, height };
  }

  // WEBP: RIFF....WEBP
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { mime: 'image/webp', ext: 'webp', width: null, height: null };
  }

  return null;
}

export class MediaService {
  private readonly repo: MediaRepository;
  private readonly config: AppConfig;
  private readonly clock: Clock;
  private readonly audit: AuditRecorder;

  constructor(repo: MediaRepository, config: AppConfig, clock: Clock, audit: AuditRecorder) {
    this.repo = repo;
    this.config = config;
    this.clock = clock;
    this.audit = audit;
    fs.mkdirSync(this.config.uploadDir, { recursive: true });
  }

  private toPublic(row: MediaRow): MediaPublic {
    return {
      ...row,
      url: `/api/v1/media/files/${row.id}`,
    };
  }

  private resolveSafePath(storageKey: string): string {
    const base = path.resolve(this.config.uploadDir);
    const target = path.resolve(base, storageKey);
    if (!target.startsWith(base + path.sep)) {
      throw Errors.forbidden('مسیر فایل نامعتبر است.');
    }
    return target;
  }

  upload(
    file: { originalname: string; buffer: Buffer },
    meta: { alt_text?: string; caption?: string },
    actor: { userId: string; email: string; ip?: string; requestId?: string },
  ): MediaPublic {
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw Errors.validation('فایلی برای بارگذاری انتخاب نشده است.');
    }
    if (file.buffer.length > MAX_BYTES) {
      throw Errors.validation('حداکثر حجم مجاز فایل ۵ مگابایت است.');
    }

    // Check executable / script signatures explicitly before sniffing
    const textPreview = file.buffer.subarray(0, 512).toString('utf8').toLowerCase();
    if (
      textPreview.includes('<svg') ||
      textPreview.includes('<script') ||
      textPreview.includes('<?php') ||
      file.buffer.subarray(0, 2).toString('ascii') === 'MZ' ||
      file.buffer.subarray(0, 4).toString('hex') === '7f454c46'
    ) {
      throw Errors.unsupportedMedia('نوع فایل مجاز نیست. تنها تصاویر ایمن (JPG, PNG, WebP, GIF) پذیرفته می‌شوند.');
    }

    const sniffed = sniffAndInspectImage(file.buffer);
    if (!sniffed) {
      throw Errors.unsupportedMedia('محتوای فایل با فرمت‌های تصویر مجاز (JPG, PNG, WebP, GIF) مطابقت ندارد.');
    }
    if ((sniffed.width && sniffed.width > MAX_DIMENSION) || (sniffed.height && sniffed.height > MAX_DIMENSION)) {
      throw Errors.validation(`ابعاد تصویر نباید بیشتر از ${MAX_DIMENSION} پیکسل باشد.`);
    }

    const id = newId('med');
    const storageKey = `${crypto.randomUUID()}.${sniffed.ext}`;
    const destPath = this.resolveSafePath(storageKey);
    fs.writeFileSync(destPath, file.buffer);

    const row: MediaRow = {
      id,
      filename: storageKey,
      original_name: path.basename(file.originalname || `upload.${sniffed.ext}`).slice(0, 180),
      mime_type: sniffed.mime,
      size_bytes: file.buffer.length,
      width: sniffed.width,
      height: sniffed.height,
      storage_key: storageKey,
      alt_text: normalizePersianText(meta.alt_text || ''),
      caption: normalizePersianText(meta.caption || ''),
      uploaded_by: actor.userId,
      created_at: this.clock.nowIso(),
    };
    this.repo.insert(row);

    this.audit.record({
      actorType: 'staff',
      actorId: actor.userId,
      actorEmail: actor.email,
      action: 'media.uploaded',
      resourceType: 'media',
      resourceId: id,
      ip: actor.ip,
      requestId: actor.requestId,
      diff: { mime_type: row.mime_type, size_bytes: row.size_bytes },
    });

    return this.toPublic(row);
  }

  list(search: string | undefined, pg: PaginationParams) {
    const { rows, total } = this.repo.list(search ? normalizePersianText(search) : undefined, pg);
    return { rows: rows.map((r) => this.toPublic(r)), total };
  }

  updateMetadata(id: string, input: { alt_text?: string; caption?: string }) {
    const row = this.repo.getById(id);
    if (!row) throw Errors.notFound('فایل رسانه یافت نشد.');
    const alt = input.alt_text !== undefined ? normalizePersianText(input.alt_text) : row.alt_text;
    const caption = input.caption !== undefined ? normalizePersianText(input.caption) : row.caption;
    this.repo.updateMetadata(id, alt, caption);
    return this.toPublic(this.repo.getById(id)!);
  }

  getFileForServing(id: string): { row: MediaRow; filePath: string } {
    const row = this.repo.getById(id);
    if (!row) throw Errors.notFound('فایل یافت نشد.');
    const filePath = this.resolveSafePath(row.storage_key);
    if (!fs.existsSync(filePath)) throw Errors.notFound('فایل روی دیسک یافت نشد.');
    return { row, filePath };
  }

  delete(id: string, force: boolean, actor: { userId: string; email: string; ip?: string; requestId?: string }) {
    const row = this.repo.getById(id);
    if (!row) throw Errors.notFound('فایل رسانه یافت نشد.');
    const refs = this.repo.countReferences(id);
    const totalRefs = refs.products + refs.posts + refs.categories;
    if (totalRefs > 0 && !force) {
      throw Errors.conflict('این تصویر در محصولات، دسته‌بندی‌ها یا نوشته‌های وبلاگ استفاده شده است.', { references: refs });
    }
    const filePath = this.resolveSafePath(row.storage_key);
    this.repo.delete(id);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    this.audit.record({
      actorType: 'staff',
      actorId: actor.userId,
      actorEmail: actor.email,
      action: 'media.deleted',
      resourceType: 'media',
      resourceId: id,
      ip: actor.ip,
      requestId: actor.requestId,
      diff: { original_name: row.original_name, force },
    });
  }
}

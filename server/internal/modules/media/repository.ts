import type { AppDatabase } from '../../platform/db.ts';
import type { PaginationParams } from '../../platform/pagination.ts';
import type { MediaRow } from './model.ts';

export class MediaRepository {
  private readonly db: AppDatabase;
  constructor(db: AppDatabase) {
    this.db = db;
  }

  insert(row: MediaRow): void {
    this.db.run(
      `INSERT INTO media (id, filename, original_name, mime_type, size_bytes, width, height, storage_key, alt_text, caption, uploaded_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      row.id,
      row.filename,
      row.original_name,
      row.mime_type,
      row.size_bytes,
      row.width,
      row.height,
      row.storage_key,
      row.alt_text,
      row.caption,
      row.uploaded_by,
      row.created_at,
    );
  }

  list(search: string | undefined, pg: PaginationParams): { rows: MediaRow[]; total: number } {
    const where = search ? '(original_name LIKE ? OR alt_text LIKE ? OR caption LIKE ?)' : '1=1';
    const params = search ? [`%${search}%`, `%${search}%`, `%${search}%`] : [];
    const total = this.db.get<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM media WHERE ${where}`, ...params)?.cnt ?? 0;
    const rows = this.db.all<MediaRow>(
      `SELECT * FROM media WHERE ${where} ORDER BY ${pg.sortBy} ${pg.sortDir} LIMIT ? OFFSET ?`,
      ...params,
      pg.limit,
      pg.offset,
    );
    return { rows, total };
  }

  getById(id: string): MediaRow | null {
    return this.db.get<MediaRow>('SELECT * FROM media WHERE id = ?', id) ?? null;
  }

  updateMetadata(id: string, altText: string, caption: string): void {
    this.db.run('UPDATE media SET alt_text = ?, caption = ? WHERE id = ?', altText, caption, id);
  }

  countReferences(id: string): { products: number; posts: number; categories: number } {
    const p1 = this.db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM products WHERE featured_media_id = ? AND deleted_at IS NULL', id)?.cnt ?? 0;
    const p2 = this.db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM product_images WHERE media_id = ?', id)?.cnt ?? 0;
    const p3 = this.db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM product_variations WHERE image_media_id = ?', id)?.cnt ?? 0;
    const posts = this.db.get<{ cnt: number }>(
      'SELECT COUNT(*) AS cnt FROM blog_posts WHERE (cover_media_id = ? OR og_image_id = ?) AND deleted_at IS NULL',
      id,
      id,
    )?.cnt ?? 0;
    const cats = this.db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM product_categories WHERE image_media_id = ?', id)?.cnt ?? 0;
    return { products: p1 + p2 + p3, posts, categories: cats };
  }

  delete(id: string): void {
    this.db.run('DELETE FROM media WHERE id = ?', id);
  }
}

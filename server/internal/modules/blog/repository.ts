import type { AppDatabase } from '../../platform/db.ts';
import type { PaginationParams } from '../../platform/pagination.ts';
import type { BlogCategoryRow, BlogCommentRow, BlogPostRow, BlogTagRow, CommentStatus, PostStatus } from './model.ts';

export interface HydratedBlogPost extends BlogPostRow {
  author_name: string;
  cover_url: string | null;
  categories: BlogCategoryRow[];
  tags: BlogTagRow[];
}

export class BlogRepository {
  private readonly db: AppDatabase;
  constructor(db: AppDatabase) {
    this.db = db;
  }

  private hydratePosts(rows: (BlogPostRow & { author_name: string; cover_url: string | null })[]): HydratedBlogPost[] {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const ph = ids.map(() => '?').join(',');
    const catLinks = this.db.all<BlogCategoryRow & { post_id: string }>(
      `SELECT bpc.post_id, c.* FROM blog_post_categories bpc
       JOIN blog_categories c ON c.id = bpc.category_id
       WHERE bpc.post_id IN (${ph})`,
      ...ids,
    );
    const tagLinks = this.db.all<BlogTagRow & { post_id: string }>(
      `SELECT bpt.post_id, t.* FROM blog_post_tags bpt
       JOIN blog_tags t ON t.id = bpt.tag_id
       WHERE bpt.post_id IN (${ph})`,
      ...ids,
    );
    const catMap = new Map<string, BlogCategoryRow[]>();
    for (const c of catLinks) {
      const arr = catMap.get(c.post_id) ?? [];
      arr.push({ id: c.id, name: c.name, slug: c.slug, description: c.description, created_at: c.created_at });
      catMap.set(c.post_id, arr);
    }
    const tagMap = new Map<string, BlogTagRow[]>();
    for (const t of tagLinks) {
      const arr = tagMap.get(t.post_id) ?? [];
      arr.push({ id: t.id, name: t.name, slug: t.slug, created_at: t.created_at });
      tagMap.set(t.post_id, arr);
    }
    return rows.map((r) => ({
      ...r,
      categories: catMap.get(r.id) ?? [],
      tags: tagMap.get(r.id) ?? [],
    }));
  }

  listPosts(
    filters: { status?: PostStatus; search?: string; categoryId?: string; onlyPublished?: boolean },
    pg: PaginationParams,
  ): { rows: HydratedBlogPost[]; total: number } {
    const where: string[] = ['p.deleted_at IS NULL'];
    const params: (string | number)[] = [];

    if (filters.onlyPublished) {
      where.push(`p.status = 'published'`);
    } else if (filters.status) {
      where.push('p.status = ?');
      params.push(filters.status);
    }
    if (filters.search) {
      where.push('(p.title LIKE ? OR p.excerpt LIKE ? OR p.slug LIKE ?)');
      params.push(`%${filters.search}%`, `%${filters.search}%`, `%${filters.search}%`);
    }
    if (filters.categoryId) {
      where.push('EXISTS (SELECT 1 FROM blog_post_categories bpc WHERE bpc.post_id = p.id AND bpc.category_id = ?)');
      params.push(filters.categoryId);
    }

    const whereSql = where.join(' AND ');
    const total = this.db.get<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM blog_posts p WHERE ${whereSql}`, ...params)?.cnt ?? 0;
    const rows = this.db.all<BlogPostRow & { author_name: string; cover_url: string | null }>(
      `SELECT p.*, u.full_name AS author_name,
              CASE WHEN p.cover_media_id IS NOT NULL THEN ('/api/v1/media/files/' || p.cover_media_id) ELSE NULL END AS cover_url
       FROM blog_posts p
       JOIN users u ON u.id = p.author_id
       WHERE ${whereSql}
       ORDER BY p.${pg.sortBy} ${pg.sortDir}
       LIMIT ? OFFSET ?`,
      ...params,
      pg.limit,
      pg.offset,
    );
    return { rows: this.hydratePosts(rows), total };
  }

  getPostById(id: string): HydratedBlogPost | null {
    const row = this.db.get<BlogPostRow & { author_name: string; cover_url: string | null }>(
      `SELECT p.*, u.full_name AS author_name,
              CASE WHEN p.cover_media_id IS NOT NULL THEN ('/api/v1/media/files/' || p.cover_media_id) ELSE NULL END AS cover_url
       FROM blog_posts p
       JOIN users u ON u.id = p.author_id
       WHERE p.id = ? AND p.deleted_at IS NULL`,
      id,
    );
    return row ? this.hydratePosts([row])[0] : null;
  }

  getPostBySlug(slug: string, onlyPublished = false): HydratedBlogPost | null {
    const cond = onlyPublished ? `AND p.status = 'published'` : '';
    const row = this.db.get<BlogPostRow & { author_name: string; cover_url: string | null }>(
      `SELECT p.*, u.full_name AS author_name,
              CASE WHEN p.cover_media_id IS NOT NULL THEN ('/api/v1/media/files/' || p.cover_media_id) ELSE NULL END AS cover_url
       FROM blog_posts p
       JOIN users u ON u.id = p.author_id
       WHERE p.slug = ? AND p.deleted_at IS NULL ${cond}`,
      slug,
    );
    return row ? this.hydratePosts([row])[0] : null;
  }

  slugExists(slug: string, excludeId?: string): boolean {
    const row = excludeId
      ? this.db.get<{ id: string }>('SELECT id FROM blog_posts WHERE slug = ? AND id != ?', slug, excludeId)
      : this.db.get<{ id: string }>('SELECT id FROM blog_posts WHERE slug = ?', slug);
    return Boolean(row);
  }

  createPost(row: BlogPostRow, categoryIds: string[], tagIds: string[]): void {
    this.db.withTx(() => {
      this.db.run(
        `INSERT INTO blog_posts (
          id, title, slug, excerpt, cover_media_id, content_json, content_html, status,
          published_at, author_id, meta_title, meta_description, canonical_url, og_image_id,
          reading_time_minutes, word_count, deleted_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
        row.id, row.title, row.slug, row.excerpt, row.cover_media_id, row.content_json, row.content_html,
        row.status, row.published_at, row.author_id, row.meta_title, row.meta_description, row.canonical_url,
        row.og_image_id, row.reading_time_minutes, row.word_count, row.created_at, row.updated_at,
      );
      for (const cid of categoryIds) {
        this.db.run('INSERT OR IGNORE INTO blog_post_categories (post_id, category_id) VALUES (?, ?)', row.id, cid);
      }
      for (const tid of tagIds) {
        this.db.run('INSERT OR IGNORE INTO blog_post_tags (post_id, tag_id) VALUES (?, ?)', row.id, tid);
      }
    });
  }

  updatePost(
    row: BlogPostRow,
    categoryIds: string[],
    tagIds: string[],
    revision: { id: string; editorId: string; createdAt: string } | null,
  ): void {
    this.db.withTx(() => {
      if (revision) {
        this.db.run(
          `INSERT INTO blog_post_revisions (id, post_id, title, excerpt, content_json, content_html, editor_id, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          revision.id, row.id, row.title, row.excerpt, row.content_json, row.content_html, revision.editorId, revision.createdAt,
        );
        // Keep last 15 revisions
        this.db.run(
          `DELETE FROM blog_post_revisions WHERE post_id = ? AND id NOT IN (
            SELECT id FROM blog_post_revisions WHERE post_id = ? ORDER BY created_at DESC LIMIT 15
          )`,
          row.id, row.id,
        );
      }
      this.db.run(
        `UPDATE blog_posts SET
          title = ?, slug = ?, excerpt = ?, cover_media_id = ?, content_json = ?, content_html = ?,
          status = ?, published_at = ?, meta_title = ?, meta_description = ?, canonical_url = ?, og_image_id = ?,
          reading_time_minutes = ?, word_count = ?, updated_at = ?
         WHERE id = ?`,
        row.title, row.slug, row.excerpt, row.cover_media_id, row.content_json, row.content_html,
        row.status, row.published_at, row.meta_title, row.meta_description, row.canonical_url, row.og_image_id,
        row.reading_time_minutes, row.word_count, row.updated_at, row.id,
      );
      this.db.run('DELETE FROM blog_post_categories WHERE post_id = ?', row.id);
      for (const cid of categoryIds) {
        this.db.run('INSERT OR IGNORE INTO blog_post_categories (post_id, category_id) VALUES (?, ?)', row.id, cid);
      }
      this.db.run('DELETE FROM blog_post_tags WHERE post_id = ?', row.id);
      for (const tid of tagIds) {
        this.db.run('INSERT OR IGNORE INTO blog_post_tags (post_id, tag_id) VALUES (?, ?)', row.id, tid);
      }
    });
  }

  softDeletePost(id: string, nowIso: string): void {
    this.db.run('UPDATE blog_posts SET deleted_at = ?, updated_at = ? WHERE id = ?', nowIso, nowIso, id);
  }

  listRevisions(postId: string) {
    return this.db.all<{
      id: string;
      post_id: string;
      title: string;
      excerpt: string;
      content_json: string;
      content_html: string;
      editor_id: string | null;
      editor_name: string | null;
      created_at: string;
    }>(
      `SELECT r.*, u.full_name AS editor_name
       FROM blog_post_revisions r
       LEFT JOIN users u ON u.id = r.editor_id
       WHERE r.post_id = ?
       ORDER BY r.created_at DESC`,
      postId,
    );
  }

  getRevision(postId: string, revisionId: string) {
    return this.db.get<{
      id: string;
      post_id: string;
      title: string;
      excerpt: string;
      content_json: string;
      content_html: string;
    }>('SELECT * FROM blog_post_revisions WHERE id = ? AND post_id = ?', revisionId, postId) ?? null;
  }

  publishDueScheduled(nowIso: string): number {
    const res = this.db.run(
      `UPDATE blog_posts SET status = 'published', updated_at = ?
       WHERE status = 'scheduled' AND published_at IS NOT NULL AND published_at <= ? AND deleted_at IS NULL`,
      nowIso,
      nowIso,
    );
    return Number(res.changes);
  }

  // Categories & Tags
  listCategories(): BlogCategoryRow[] {
    return this.db.all<BlogCategoryRow>('SELECT * FROM blog_categories ORDER BY name ASC');
  }
  createCategory(row: BlogCategoryRow): void {
    this.db.run(
      'INSERT INTO blog_categories (id, name, slug, description, created_at) VALUES (?, ?, ?, ?, ?)',
      row.id, row.name, row.slug, row.description, row.created_at,
    );
  }
  getCategoryById(id: string): BlogCategoryRow | null {
    return this.db.get<BlogCategoryRow>('SELECT * FROM blog_categories WHERE id = ?', id) ?? null;
  }
  updateCategory(id: string, name: string, slug: string, description: string): void {
    this.db.run('UPDATE blog_categories SET name = ?, slug = ?, description = ? WHERE id = ?', name, slug, description, id);
  }
  deleteCategory(id: string): void {
    this.db.run('DELETE FROM blog_categories WHERE id = ?', id);
  }

  listTags(): BlogTagRow[] {
    return this.db.all<BlogTagRow>('SELECT * FROM blog_tags ORDER BY name ASC');
  }
  getTagById(id: string): BlogTagRow | null {
    return this.db.get<BlogTagRow>('SELECT * FROM blog_tags WHERE id = ?', id) ?? null;
  }
  createTag(row: BlogTagRow): void {
    this.db.run('INSERT INTO blog_tags (id, name, slug, created_at) VALUES (?, ?, ?, ?)', row.id, row.name, row.slug, row.created_at);
  }
  updateTag(id: string, name: string, slug: string): void {
    this.db.run('UPDATE blog_tags SET name = ?, slug = ? WHERE id = ?', name, slug, id);
  }
  deleteTag(id: string): void {
    this.db.run('DELETE FROM blog_tags WHERE id = ?', id);
  }

  // Comments
  createComment(row: BlogCommentRow): void {
    this.db.run(
      `INSERT INTO blog_comments (id, post_id, parent_id, customer_id, author_name, author_email, body, status, ip, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      row.id, row.post_id, row.parent_id, row.customer_id, row.author_name, row.author_email,
      row.body, row.status, row.ip, row.created_at, row.updated_at,
    );
  }

  listAdminComments(status: CommentStatus | undefined, pg: PaginationParams) {
    const where = status ? 'c.status = ?' : '1=1';
    const params = status ? [status] : [];
    const total = this.db.get<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM blog_comments c WHERE ${where}`, ...params)?.cnt ?? 0;
    const rows = this.db.all<BlogCommentRow & { post_title: string; post_slug: string }>(
      `SELECT c.*, p.title AS post_title, p.slug AS post_slug
       FROM blog_comments c
       JOIN blog_posts p ON p.id = c.post_id
       WHERE ${where}
       ORDER BY c.${pg.sortBy} ${pg.sortDir}
       LIMIT ? OFFSET ?`,
      ...params, pg.limit, pg.offset,
    );
    return { rows, total };
  }

  listApprovedCommentsForPost(postId: string): BlogCommentRow[] {
    return this.db.all<BlogCommentRow>(
      `SELECT id, post_id, parent_id, customer_id, author_name, '' AS author_email, body, status, '' AS ip, created_at, updated_at
       FROM blog_comments
       WHERE post_id = ? AND status = 'approved'
       ORDER BY created_at ASC`,
      postId,
    );
  }

  getCommentById(id: string): BlogCommentRow | null {
    return this.db.get<BlogCommentRow>('SELECT * FROM blog_comments WHERE id = ?', id) ?? null;
  }

  updateCommentStatus(id: string, status: CommentStatus, nowIso: string): void {
    this.db.run('UPDATE blog_comments SET status = ?, updated_at = ? WHERE id = ?', status, nowIso, id);
  }
}

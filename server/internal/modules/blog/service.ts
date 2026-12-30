import type { Clock } from '../../platform/clock.ts';
import { Errors } from '../../platform/errors.ts';
import { newId } from '../../platform/idgen.ts';
import { MemoryRateLimiter } from '../../platform/middleware.ts';
import type { PaginationParams } from '../../platform/pagination.ts';
import type { NotificationHub } from '../../platform/notifications.ts';
import { normalizePersianText, slugifyPersian } from '../../platform/persian.ts';
import type { AuditRecorder } from '../audit/service.ts';
import type { SettingsService } from '../settings/service.ts';
import type { BlogCommentRow, BlogPostRow, CommentStatus, PostStatus, TiptapNode } from './model.ts';
import type { BlogRepository } from './repository.ts';
import { renderAndSanitizeTiptap } from './tiptapRenderer.ts';

export class BlogService {
  private readonly repo: BlogRepository;
  private readonly settings: SettingsService;
  private readonly clock: Clock;
  private readonly audit: AuditRecorder;
  private readonly notifications?: NotificationHub;
  public readonly commentLimiter = new MemoryRateLimiter(10, 10 * 60 * 1000);

  constructor(
    repo: BlogRepository,
    settings: SettingsService,
    clock: Clock,
    audit: AuditRecorder,
    notifications?: NotificationHub,
  ) {
    this.repo = repo;
    this.settings = settings;
    this.clock = clock;
    this.audit = audit;
    this.notifications = notifications;
  }

  private ensureUniqueSlug(rawTitleOrSlug: string, excludeId?: string): string {
    const base = slugifyPersian(rawTitleOrSlug);
    let candidate = base;
    let i = 2;
    while (this.repo.slugExists(candidate, excludeId)) {
      candidate = `${base}-${i++}`;
    }
    return candidate;
  }

  private parseDoc(raw: unknown): TiptapNode {
    if (!raw || typeof raw !== 'object') {
      return { type: 'doc', content: [{ type: 'paragraph', content: [] }] };
    }
    const obj = raw as TiptapNode;
    if (obj.type !== 'doc') {
      throw Errors.validation('ساختار محتوای ویرایشگر معتبر نیست.');
    }
    return obj;
  }

  listAdminPosts(filters: { status?: PostStatus; search?: string; categoryId?: string }, pg: PaginationParams) {
    return this.repo.listPosts(
      {
        status: filters.status,
        search: filters.search ? normalizePersianText(filters.search) : undefined,
        categoryId: filters.categoryId,
      },
      pg,
    );
  }

  getAdminPost(id: string) {
    const post = this.repo.getPostById(id);
    if (!post) throw Errors.notFound('نوشته مورد نظر یافت نشد.');
    return post;
  }

  listPublicPosts(filters: { search?: string; categoryId?: string }, pg: PaginationParams) {
    return this.repo.listPosts(
      {
        onlyPublished: true,
        search: filters.search ? normalizePersianText(filters.search) : undefined,
        categoryId: filters.categoryId,
      },
      pg,
    );
  }

  getPublicPostBySlug(slug: string) {
    const post = this.repo.getPostBySlug(slug, true);
    if (!post) throw Errors.notFound('مقاله مورد نظر یافت نشد.');
    const comments = this.repo.listApprovedCommentsForPost(post.id);
    return { post, comments };
  }

  createPost(
    input: {
      title: string;
      slug?: string;
      excerpt?: string;
      cover_media_id?: string | null;
      content_json: TiptapNode;
      status?: PostStatus;
      published_at?: string | null;
      category_ids?: string[];
      tag_ids?: string[];
      meta_title?: string;
      meta_description?: string;
      canonical_url?: string;
      og_image_id?: string | null;
    },
    actor: { userId: string; email: string; permissions: Set<string>; ip?: string; requestId?: string },
  ) {
    const title = normalizePersianText(input.title || '');
    if (title.length < 2 || title.length > 220) {
      throw Errors.validation('عنوان نوشته باید بین ۲ تا ۲۲۰ کاراکتر باشد.');
    }
    const status: PostStatus = input.status || 'draft';
    if (!['draft', 'scheduled', 'published', 'archived'].includes(status)) {
      throw Errors.validation('وضعیت نوشته نامعتبر است.');
    }
    if ((status === 'published' || status === 'scheduled') && !actor.permissions.has('blog.publish')) {
      throw Errors.forbidden('شما مجوز انتشار یا زمان‌بندی نوشته ندارید.');
    }
    if (status === 'scheduled' && !input.published_at) {
      throw Errors.validation('برای زمان‌بندی نوشته باید تاریخ انتشار را مشخص کنید.');
    }

    const doc = this.parseDoc(input.content_json);
    const rendered = renderAndSanitizeTiptap(doc);
    const nowIso = this.clock.nowIso();
    const publishedAt = status === 'published' ? (input.published_at || nowIso) : (input.published_at ?? null);
    const slug = this.ensureUniqueSlug(input.slug || title);

    const row: BlogPostRow = {
      id: newId('post'),
      title,
      slug,
      excerpt: normalizePersianText(input.excerpt || ''),
      cover_media_id: input.cover_media_id || null,
      content_json: JSON.stringify(doc),
      content_html: rendered.html,
      status,
      published_at: publishedAt,
      author_id: actor.userId,
      meta_title: normalizePersianText(input.meta_title || ''),
      meta_description: normalizePersianText(input.meta_description || ''),
      canonical_url: (input.canonical_url || '').trim(),
      og_image_id: input.og_image_id || null,
      reading_time_minutes: rendered.readingTimeMinutes,
      word_count: rendered.wordCount,
      deleted_at: null,
      created_at: nowIso,
      updated_at: nowIso,
    };

    this.repo.createPost(row, input.category_ids || [], input.tag_ids || []);
    this.audit.record({
      actorType: 'staff',
      actorId: actor.userId,
      actorEmail: actor.email,
      action: 'blog.post_created',
      resourceType: 'blog_post',
      resourceId: row.id,
      ip: actor.ip,
      requestId: actor.requestId,
      diff: { title: row.title, status: row.status },
    });

    return this.repo.getPostById(row.id)!;
  }

  updatePost(
    id: string,
    input: {
      title?: string;
      slug?: string;
      excerpt?: string;
      cover_media_id?: string | null;
      content_json?: TiptapNode;
      status?: PostStatus;
      published_at?: string | null;
      category_ids?: string[];
      tag_ids?: string[];
      meta_title?: string;
      meta_description?: string;
      canonical_url?: string;
      og_image_id?: string | null;
      save_revision?: boolean;
    },
    actor: { userId: string; email: string; permissions: Set<string>; ip?: string; requestId?: string },
  ) {
    const existing = this.repo.getPostById(id);
    if (!existing) throw Errors.notFound('نوشته مورد نظر یافت نشد.');

    // Resource-level ownership check
    const canEditAny = actor.permissions.has('blog.update_any');
    const canEditOwn = actor.permissions.has('blog.update_own') && existing.author_id === actor.userId;
    if (!canEditAny && !canEditOwn) {
      throw Errors.forbidden('شما تنها مجاز به ویرایش نوشته‌های خودتان هستید.');
    }

    const nextStatus = input.status ?? existing.status;
    if (!['draft', 'scheduled', 'published', 'archived'].includes(nextStatus)) {
      throw Errors.validation('وضعیت نوشته نامعتبر است.');
    }
    if (nextStatus !== existing.status && (nextStatus === 'published' || nextStatus === 'scheduled') && !actor.permissions.has('blog.publish')) {
      throw Errors.forbidden('شما مجاز به انتشار یا زمان‌بندی نوشته نیستید.');
    }
    if (nextStatus === 'scheduled' && !(input.published_at ?? existing.published_at)) {
      throw Errors.validation('برای زمان‌بندی نوشته باید تاریخ انتشار را مشخص کنید.');
    }

    const title = input.title !== undefined ? normalizePersianText(input.title) : existing.title;
    if (title.length < 2 || title.length > 220) {
      throw Errors.validation('عنوان نوشته باید بین ۲ تا ۲۲۰ کاراکتر باشد.');
    }
    const slug = input.slug !== undefined ? this.ensureUniqueSlug(input.slug, id) : existing.slug;
    const doc = input.content_json !== undefined ? this.parseDoc(input.content_json) : (JSON.parse(existing.content_json) as TiptapNode);
    const rendered = renderAndSanitizeTiptap(doc);
    const nowIso = this.clock.nowIso();

    let publishedAt = input.published_at !== undefined ? input.published_at : existing.published_at;
    if (nextStatus === 'published' && !publishedAt) {
      publishedAt = nowIso;
    }

    const updatedRow: BlogPostRow = {
      ...existing,
      title,
      slug,
      excerpt: input.excerpt !== undefined ? normalizePersianText(input.excerpt) : existing.excerpt,
      cover_media_id: input.cover_media_id !== undefined ? input.cover_media_id : existing.cover_media_id,
      content_json: JSON.stringify(doc),
      content_html: rendered.html,
      status: nextStatus,
      published_at: publishedAt,
      meta_title: input.meta_title !== undefined ? normalizePersianText(input.meta_title) : existing.meta_title,
      meta_description: input.meta_description !== undefined ? normalizePersianText(input.meta_description) : existing.meta_description,
      canonical_url: input.canonical_url !== undefined ? input.canonical_url.trim() : existing.canonical_url,
      og_image_id: input.og_image_id !== undefined ? input.og_image_id : existing.og_image_id,
      reading_time_minutes: rendered.readingTimeMinutes,
      word_count: rendered.wordCount,
      updated_at: nowIso,
    };

    const catIds = input.category_ids ?? existing.categories.map((c) => c.id);
    const tagIds = input.tag_ids ?? existing.tags.map((t) => t.id);

    this.repo.updatePost(
      updatedRow,
      catIds,
      tagIds,
      input.save_revision === false ? null : { id: newId('rev'), editorId: actor.userId, createdAt: nowIso },
    );

    this.audit.record({
      actorType: 'staff',
      actorId: actor.userId,
      actorEmail: actor.email,
      action: 'blog.post_updated',
      resourceType: 'blog_post',
      resourceId: id,
      ip: actor.ip,
      requestId: actor.requestId,
      diff: { title, status: nextStatus },
    });

    return this.repo.getPostById(id)!;
  }

  listRevisions(postId: string) {
    const post = this.repo.getPostById(postId);
    if (!post) throw Errors.notFound('نوشته یافت نشد.');
    return this.repo.listRevisions(postId);
  }

  restoreRevision(
    postId: string,
    revisionId: string,
    actor: { userId: string; email: string; permissions: Set<string>; ip?: string; requestId?: string },
  ) {
    const rev = this.repo.getRevision(postId, revisionId);
    if (!rev) throw Errors.notFound('نسخه تاریخی یافت نشد.');
    return this.updatePost(
      postId,
      {
        title: rev.title,
        excerpt: rev.excerpt,
        content_json: JSON.parse(rev.content_json) as TiptapNode,
        save_revision: true,
      },
      actor,
    );
  }

  deletePost(id: string, actor: { userId: string; email: string; ip?: string; requestId?: string }) {
    const existing = this.repo.getPostById(id);
    if (!existing) throw Errors.notFound('نوشته یافت نشد.');
    this.repo.softDeletePost(id, this.clock.nowIso());
    this.audit.record({
      actorType: 'staff',
      actorId: actor.userId,
      actorEmail: actor.email,
      action: 'blog.post_deleted',
      resourceType: 'blog_post',
      resourceId: id,
      ip: actor.ip,
      requestId: actor.requestId,
      diff: { title: existing.title },
    });
  }

  publishDueScheduledPosts(): number {
    return this.repo.publishDueScheduled(this.clock.nowIso());
  }

  // Categories & Tags
  listCategories() {
    return this.repo.listCategories();
  }
  createCategory(input: { name: string; slug?: string; description?: string }) {
    const name = normalizePersianText(input.name || '');
    if (name.length < 2) throw Errors.validation('نام دسته‌بندی الزامی است.');
    const row = {
      id: newId('bcat'),
      name,
      slug: slugifyPersian(input.slug || name),
      description: normalizePersianText(input.description || ''),
      created_at: this.clock.nowIso(),
    };
    this.repo.createCategory(row);
    return row;
  }
  updateCategory(id: string, input: { name?: string; slug?: string; description?: string }) {
    const existing = this.repo.getCategoryById(id);
    if (!existing) throw Errors.notFound('دسته‌بندی وبلاگ یافت نشد.');
    const name = input.name !== undefined ? normalizePersianText(input.name) : existing.name;
    if (name.length < 2) throw Errors.validation('نام دسته‌بندی الزامی است.');
    const slug = input.slug !== undefined ? slugifyPersian(input.slug || name) : existing.slug;
    const description =
      input.description !== undefined ? normalizePersianText(input.description) : existing.description;
    this.repo.updateCategory(id, name, slug, description);
    return { ...existing, name, slug, description };
  }
  deleteCategory(id: string) {
    this.repo.deleteCategory(id);
  }

  listTags() {
    return this.repo.listTags();
  }
  createTag(input: { name: string; slug?: string }) {
    const name = normalizePersianText(input.name || '');
    if (name.length < 2) throw Errors.validation('نام برچسب الزامی است.');
    const row = {
      id: newId('btag'),
      name,
      slug: slugifyPersian(input.slug || name),
      created_at: this.clock.nowIso(),
    };
    this.repo.createTag(row);
    return row;
  }
  updateTag(id: string, input: { name?: string; slug?: string }) {
    const existing = this.repo.getTagById(id);
    if (!existing) throw Errors.notFound('برچسب یافت نشد.');
    const name = input.name !== undefined ? normalizePersianText(input.name) : existing.name;
    if (name.length < 2) throw Errors.validation('نام برچسب الزامی است.');
    const slug = input.slug !== undefined ? slugifyPersian(input.slug || name) : existing.slug;
    this.repo.updateTag(id, name, slug);
    return { ...existing, name, slug };
  }
  deleteTag(id: string) {
    this.repo.deleteTag(id);
  }

  // Comments
  submitPublicComment(
    slug: string,
    input: { author_name?: string; author_email?: string; body: string; parent_id?: string | null; website?: string },
    meta: { customerId?: string; customerEmail?: string; ip: string },
  ) {
    const rate = this.commentLimiter.check(`comment:${meta.ip}`, this.clock.now().getTime());
    if (!rate.allowed) throw Errors.rateLimited();

    const post = this.repo.getPostBySlug(slug, true);
    if (!post) throw Errors.notFound('مقاله یافت نشد.');

    const cfg = this.settings.getSettings();
    if (!cfg.allow_guest_comments && !meta.customerId) {
      throw Errors.unauthorized('برای ثبت دیدگاه باید وارد حساب کاربری خود شوید.');
    }

    const body = normalizePersianText(input.body || '');
    if (body.length < 3 || body.length > 2000) {
      throw Errors.validation('متن دیدگاه باید بین ۳ تا ۲۰۰۰ کاراکتر باشد.');
    }

    const authorName = normalizePersianText(input.author_name || 'کاربر');
    const authorEmail = (meta.customerEmail || input.author_email || '').trim().toLowerCase();
    if (!authorName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(authorEmail)) {
      throw Errors.validation('نام و ایمیل معتبر برای ثبت دیدگاه الزامی است.');
    }

    // Honeypot anti-spam check
    const isHoneypotSpam = Boolean(input.website && input.website.trim().length > 0);
    const status: CommentStatus = isHoneypotSpam ? 'spam' : cfg.require_comment_approval ? 'pending' : 'approved';
    const nowIso = this.clock.nowIso();

    const row: BlogCommentRow = {
      id: newId('cmt'),
      post_id: post.id,
      parent_id: input.parent_id || null,
      customer_id: meta.customerId ?? null,
      author_name: authorName,
      author_email: authorEmail,
      body,
      status,
      ip: meta.ip,
      created_at: nowIso,
      updated_at: nowIso,
    };
    this.repo.createComment(row);
    if (!isHoneypotSpam) {
      this.notifications?.publishCommentCreated({
        comment_id: row.id,
        post_id: post.id,
        post_title: post.title,
        author_name: authorName,
        body_preview: body,
        created_at: nowIso,
      });
    }
    return { id: row.id, status: isHoneypotSpam ? 'pending' : row.status };
  }

  listAdminComments(status: CommentStatus | undefined, pg: PaginationParams) {
    return this.repo.listAdminComments(status, pg);
  }

  moderateComment(id: string, status: CommentStatus) {
    if (!['pending', 'approved', 'spam', 'trash'].includes(status)) {
      throw Errors.validation('وضعیت دیدگاه نامعتبر است.');
    }
    const existing = this.repo.getCommentById(id);
    if (!existing) throw Errors.notFound('دیدگاه یافت نشد.');
    this.repo.updateCommentStatus(id, status, this.clock.nowIso());
    return { ...existing, status };
  }

  replyToComment(parentId: string, bodyRaw: string, actor: { userId: string; fullName: string; email: string; ip: string }) {
    const parent = this.repo.getCommentById(parentId);
    if (!parent) throw Errors.notFound('دیدگاه والد یافت نشد.');
    const body = normalizePersianText(bodyRaw || '');
    if (body.length < 2) throw Errors.validation('متن پاسخ الزامی است.');
    const nowIso = this.clock.nowIso();
    const row: BlogCommentRow = {
      id: newId('cmt'),
      post_id: parent.post_id,
      parent_id: parent.id,
      customer_id: null,
      author_name: `${actor.fullName} (مدیریت)`,
      author_email: actor.email,
      body,
      status: 'approved',
      ip: actor.ip,
      created_at: nowIso,
      updated_at: nowIso,
    };
    this.repo.createComment(row);
    return row;
  }
}

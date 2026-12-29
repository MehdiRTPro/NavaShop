import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import LinkExtension from '@tiptap/extension-link';
import ImageExtension from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import CharacterCount from '@tiptap/extension-character-count';
import {
  ArrowRight,
  Bold,
  Code,
  Eye,
  Heading2,
  Heading3,
  History,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Plus,
  Quote,
  Save,
  Settings2,
  Strikethrough,
  Underline as UnderlineIcon,
} from 'lucide-react';
import { useAuth } from '../../app/auth-context';
import { apiFetch } from '../../lib/api';
import { formatJalaliDateTime } from '../../lib/jalali';
import { formatNumber } from '../../lib/money';
import { JalaliDatePicker } from '../../components/ui/JalaliDatePicker';
import { MediaPickerModal, type MediaAsset } from '../../components/ui/MediaPickerModal';
import { PageLoadingState } from '../../components/ui/loading';
import { ArticlePreviewModal } from './ArticlePreviewModal';
import {
  Button,
  ErrorBanner,
  Field,
  Input,
  Modal,
  Select,
  SkeletonRows,
  StatusText,
  Surface,
  Textarea,
} from '../../components/ui/primitives';
import { useToast } from '../../components/ui/toast';

type PostStatus = 'draft' | 'scheduled' | 'published' | 'archived';

interface BlogCategory {
  id: string;
  name: string;
  slug: string;
}

interface BlogTag {
  id: string;
  name: string;
  slug: string;
}

interface BlogPostDetail {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  cover_media_id: string | null;
  cover_url: string | null;
  content_json: string;
  content_html: string;
  status: PostStatus;
  published_at: string | null;
  meta_title: string;
  meta_description: string;
  canonical_url: string;
  word_count: number;
  reading_time_minutes: number;
  categories: BlogCategory[];
  tags: BlogTag[];
  updated_at: string;
}

interface PostRevision {
  id: string;
  title: string;
  editor_name: string | null;
  created_at: string;
}

const DEFAULT_DOC = { type: 'doc', content: [{ type: 'paragraph', content: [] }] };

export function BlogEditorPage() {
  const { id } = useParams<{ id: string }>();
  const isNew = !id || id === 'new';
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user, settings, hasPermission } = useAuth();
  const { notify } = useToast();

  const canPublish = hasPermission('blog.publish');

  const [postId, setPostId] = useState<string | null>(isNew ? null : id);
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [excerpt, setExcerpt] = useState('');
  const [coverMediaId, setCoverMediaId] = useState<string | null>(null);
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<PostStatus>('draft');
  const [publishedAt, setPublishedAt] = useState<string | null>(null);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [metaTitle, setMetaTitle] = useState('');
  const [metaDescription, setMetaDescription] = useState('');
  const [canonicalUrl, setCanonicalUrl] = useState('');
  const [wordCount, setWordCount] = useState(0);

  const [showSettingsDrawer, setShowSettingsDrawer] = useState(false);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [showRevisionsModal, setShowRevisionsModal] = useState(false);
  const [mediaModalMode, setMediaModalMode] = useState<'cover' | 'inline' | null>(null);
  const [showBlockMenu, setShowBlockMenu] = useState(false);
  const [selectionBubble, setSelectionBubble] = useState<{ top: number; left: number; visible: boolean }>({
    top: 0,
    left: 0,
    visible: false,
  });
  const [linkInputOpen, setLinkInputOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [autosaveState, setAutosaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [dirty, setDirty] = useState(false);
  const loadedIdRef = useRef<string | null>(null);
  const editorWrapperRef = useRef<HTMLDivElement | null>(null);

  const postQuery = useQuery({
    queryKey: ['admin-blog-post', id],
    queryFn: () => apiFetch<{ data: BlogPostDetail }>(`/api/v1/admin/blog/posts/${id}`),
    enabled: !isNew && Boolean(id),
  });

  const categoriesQuery = useQuery({
    queryKey: ['admin-blog-categories'],
    queryFn: () => apiFetch<{ data: BlogCategory[] }>('/api/v1/admin/blog/categories'),
  });

  const tagsQuery = useQuery({
    queryKey: ['admin-blog-tags'],
    queryFn: () => apiFetch<{ data: BlogTag[] }>('/api/v1/admin/blog/tags'),
  });

  const revisionsQuery = useQuery({
    queryKey: ['admin-blog-revisions', postId],
    queryFn: () => apiFetch<{ data: PostRevision[] }>(`/api/v1/admin/blog/posts/${postId}/revisions`),
    enabled: showRevisionsModal && Boolean(postId),
  });

  const editor = useEditor({
    extensions: [
      StarterKit,
      Underline,
      LinkExtension.configure({ openOnClick: false, autolink: true }),
      ImageExtension,
      Placeholder.configure({
        placeholder: 'داستان یا مقاله خود را اینجا بنویسید... برای افزودن تصویر یا جداکننده از دکمه + استفاده کنید.',
      }),
      CharacterCount,
    ],
    content: DEFAULT_DOC,
    editorProps: {
      attributes: {
        class: 'tiptap min-h-[420px] focus:outline-none text-slate-900 dark:text-slate-100',
        dir: 'rtl',
      },
    },
    onUpdate: ({ editor: ed }) => {
      setWordCount(ed.storage.characterCount?.words() || 0);
      setDirty(true);
    },
    onSelectionUpdate: ({ editor: ed }) => {
      const { from, to } = ed.state.selection;
      if (from === to || !editorWrapperRef.current) {
        setSelectionBubble((s) => (s.visible ? { ...s, visible: false } : s));
        return;
      }
      const coords = ed.view.coordsAtPos(from);
      const rect = editorWrapperRef.current.getBoundingClientRect();
      setSelectionBubble({
        visible: true,
        top: Math.max(8, coords.top - rect.top - 52),
        left: Math.max(16, Math.min(rect.width - 280, coords.left - rect.left - 80)),
      });
    },
  });

  useEffect(() => {
    const p = postQuery.data?.data;
    if (!p || !editor || loadedIdRef.current === p.id) return;
    loadedIdRef.current = p.id;
    setPostId(p.id);
    setTitle(p.title);
    setSlug(p.slug);
    setExcerpt(p.excerpt);
    setCoverMediaId(p.cover_media_id);
    setCoverUrl(p.cover_url);
    setStatus(p.status);
    setPublishedAt(p.published_at);
    setSelectedCategories(p.categories.map((c) => c.id));
    setSelectedTags(p.tags.map((t) => t.id));
    setMetaTitle(p.meta_title);
    setMetaDescription(p.meta_description);
    setCanonicalUrl(p.canonical_url);
    setWordCount(p.word_count);
    try {
      editor.commands.setContent(JSON.parse(p.content_json));
    } catch {
      editor.commands.setContent(DEFAULT_DOC);
    }
    setDirty(false);
  }, [postQuery.data, editor]);

  const buildPayload = (overrideStatus?: PostStatus, saveRevision = true) => ({
    title: title.trim(),
    slug: slug.trim() || undefined,
    excerpt: excerpt.trim(),
    cover_media_id: coverMediaId,
    content_json: editor?.getJSON() || DEFAULT_DOC,
    status: overrideStatus || status,
    published_at: publishedAt,
    category_ids: selectedCategories,
    tag_ids: selectedTags,
    meta_title: metaTitle.trim(),
    meta_description: metaDescription.trim(),
    canonical_url: canonicalUrl.trim(),
    save_revision: saveRevision,
  });

  const saveMut = useMutation({
    mutationFn: async (opts: { overrideStatus?: PostStatus; silent?: boolean; saveRevision?: boolean }) => {
      const payload = buildPayload(opts.overrideStatus, opts.saveRevision ?? true);
      if (postId) {
        return apiFetch<{ data: BlogPostDetail }>(`/api/v1/admin/blog/posts/${postId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      }
      return apiFetch<{ data: BlogPostDetail }>('/api/v1/admin/blog/posts', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: (res, vars) => {
      const saved = res.data;
      setPostId(saved.id);
      setSlug(saved.slug);
      setStatus(saved.status);
      setPublishedAt(saved.published_at);
      setDirty(false);
      qc.invalidateQueries({ queryKey: ['admin-blog-posts'] });
      if (isNew) {
        navigate(`/blog/posts/${saved.id}`, { replace: true });
      }
      if (vars.silent) {
        setAutosaveState('saved');
      } else {
        notify('نوشته با موفقیت ذخیره شد.', 'success');
      }
    },
    onError: (err, vars) => {
      setAutosaveState('idle');
      if (!vars.silent) {
        notify(err instanceof Error ? err.message : 'خطا در ذخیره نوشته', 'error');
      }
    },
  });

  const restoreMut = useMutation({
    mutationFn: (revId: string) =>
      apiFetch<{ data: BlogPostDetail }>(`/api/v1/admin/blog/posts/${postId}/revisions/${revId}/restore`, { method: 'POST' }),
    onSuccess: (res) => {
      const restored = res.data;
      setTitle(restored.title);
      setExcerpt(restored.excerpt);
      if (editor) {
        try {
          editor.commands.setContent(JSON.parse(restored.content_json));
        } catch {
          // ignore
        }
      }
      setShowRevisionsModal(false);
      setDirty(false);
      notify('نسخه انتخاب‌شده با موفقیت بازیابی شد.', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در بازیابی نسخه', 'error'),
  });

  // Debounced autosave when editing an existing draft/post with valid title
  useEffect(() => {
    if (!dirty || !postId || title.trim().length < 2 || saveMut.isPending) return;
    const timer = window.setTimeout(() => {
      setAutosaveState('saving');
      saveMut.mutate({ silent: true, saveRevision: false });
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [dirty, postId, title, excerpt, saveMut]);

  const handleMediaSelected = (asset: MediaAsset) => {
    if (mediaModalMode === 'cover') {
      setCoverMediaId(asset.id);
      setCoverUrl(asset.url);
      setDirty(true);
    } else if (mediaModalMode === 'inline' && editor) {
      editor.chain().focus().setImage({ src: asset.url, alt: asset.alt_text || title }).run();
      setDirty(true);
    }
    setMediaModalMode(null);
  };

  const applyLink = () => {
    if (!editor) return;
    const trimmed = linkUrl.trim();
    if (!trimmed) {
      editor.chain().focus().unsetLink().run();
    } else {
      editor.chain().focus().setLink({ href: trimmed }).run();
    }
    setLinkInputOpen(false);
    setLinkUrl('');
  };

  if (!isNew && postQuery.isLoading) {
    return (
      <PageLoadingState
        variant="editor"
        title="در حال بارگذاری نوشته وبلاگ..."
        subtitle="متن مقاله، تنظیمات سئو و دسته‌بندی‌ها در حال دریافت است"
      />
    );
  }

  if (!isNew && postQuery.isError) {
    return <ErrorBanner message={(postQuery.error as Error).message} onRetry={() => postQuery.refetch()} />;
  }

  const estMinutes = Math.max(1, Math.ceil(wordCount / 200));

  return (
    <div className="space-y-6">
      {/* Top Distraction-Free Action Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => navigate('/blog/posts')}>
            <ArrowRight className="w-4 h-4" />
            بازگشت
          </Button>
          <span className="text-xs text-slate-300 dark:text-slate-600">|</span>
          <span className="text-xs text-slate-500 dark:text-slate-300 tabular-nums">
            {formatNumber(wordCount, settings.persian_digits)} کلمه · حدود {formatNumber(estMinutes, settings.persian_digits)} دقیقه مطالعه
          </span>
          {autosaveState === 'saving' && <StatusText tone="info" label="در حال ذخیره خودکار..." />}
          {autosaveState === 'saved' && !dirty && <StatusText tone="success" label="ذخیره خودکار انجام شد" />}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {postId && (
            <Button variant="secondary" size="sm" onClick={() => setShowRevisionsModal(true)}>
              <History className="w-4 h-4" />
              تاریخچه نسخه‌ها
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={() => setShowPreviewModal(true)}>
            <Eye className="w-4 h-4" />
            پیش‌نمایش زنده
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setShowSettingsDrawer(true)}>
            <Settings2 className="w-4 h-4" />
            تنظیمات انتشار و سئو
          </Button>
          <Button
            variant="secondary"
            size="sm"
            loading={saveMut.isPending}
            onClick={() => saveMut.mutate({ overrideStatus: status === 'published' ? 'published' : 'draft', saveRevision: true })}
          >
            <Save className="w-4 h-4" />
            ذخیره
          </Button>
          {canPublish && status !== 'published' && (
            <Button
              size="sm"
              loading={saveMut.isPending}
              onClick={() => saveMut.mutate({ overrideStatus: 'published', saveRevision: true })}
            >
              انتشار مقاله
            </Button>
          )}
        </div>
      </div>

      {/* Centered Virgool-style Canvas */}
      <div className="max-w-3xl mx-auto">
        <Surface className="p-6 sm:p-10 space-y-6">
          {/* Cover Image Strip */}
          {coverUrl ? (
            <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800">
              <img src={coverUrl} alt={title} className="w-full max-h-80 object-cover" />
              <div className="absolute bottom-3 left-3 flex items-center gap-2">
                <Button variant="secondary" size="sm" onClick={() => setMediaModalMode('cover')}>
                  تغییر تصویر شاخص
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    setCoverMediaId(null);
                    setCoverUrl(null);
                    setDirty(true);
                  }}
                >
                  حذف
                </Button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setMediaModalMode('cover')}
              className="w-full py-5 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl text-sm text-slate-500 dark:text-slate-300 hover:border-teal-600 dark:hover:border-teal-400 hover:text-teal-700 dark:hover:text-teal-300 transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <ImageIcon className="w-4 h-4" />
              افزودن تصویر شاخص مقاله
            </button>
          )}

          {/* Title & Excerpt */}
          <div className="space-y-3 border-b border-slate-100 dark:border-slate-800 pb-5">
            <input
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setDirty(true);
              }}
              placeholder="عنوان مقاله را اینجا بنویسید..."
              className="w-full text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-50 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none bg-transparent"
            />
            <Textarea
              value={excerpt}
              onChange={(e) => {
                setExcerpt(e.target.value);
                setDirty(true);
              }}
              rows={2}
              placeholder="چکیده کوتاه مقاله برای نمایش در فهرست وبلاگ (اختیاری)..."
              className="!bg-transparent !border-0 !ring-0 !rounded-none !pr-0 !py-0 focus:!border-0 focus:!ring-0 text-sm text-slate-600 dark:text-slate-300 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none resize-none leading-relaxed"
              voiceButtonClassName="bottom-0 left-0"
            />
          </div>

          {/* Tiptap Writing Canvas + Floating Selection Toolbar + Block Inserter */}
          <div ref={editorWrapperRef} className="relative tiptap-editor-root">
            {editor && selectionBubble.visible && (
              <div
                style={{ top: selectionBubble.top, left: selectionBubble.left }}
                className="absolute z-30 bg-slate-900 dark:bg-slate-800 border border-slate-700 text-white rounded-lg px-2 py-1.5 flex items-center gap-1 shadow-lg"
              >
                <button
                  type="button"
                  onClick={() => editor.chain().focus().toggleBold().run()}
                  className={`p-1.5 rounded hover:bg-slate-700 cursor-pointer ${editor.isActive('bold') ? 'bg-teal-700' : ''}`}
                  title="ضخیم"
                >
                  <Bold className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => editor.chain().focus().toggleItalic().run()}
                  className={`p-1.5 rounded hover:bg-slate-700 cursor-pointer ${editor.isActive('italic') ? 'bg-teal-700' : ''}`}
                  title="مورب"
                >
                  <Italic className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => editor.chain().focus().toggleUnderline().run()}
                  className={`p-1.5 rounded hover:bg-slate-700 cursor-pointer ${editor.isActive('underline') ? 'bg-teal-700' : ''}`}
                  title="زیرخط"
                >
                  <UnderlineIcon className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => editor.chain().focus().toggleStrike().run()}
                  className={`p-1.5 rounded hover:bg-slate-700 cursor-pointer ${editor.isActive('strike') ? 'bg-teal-700' : ''}`}
                  title="خط‌خورده"
                >
                  <Strikethrough className="w-3.5 h-3.5" />
                </button>
                <span className="w-px h-4 bg-slate-700 mx-0.5" />
                <button
                  type="button"
                  onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
                  className={`p-1.5 rounded hover:bg-slate-700 cursor-pointer ${editor.isActive('heading', { level: 2 }) ? 'bg-teal-700' : ''}`}
                  title="تیتر ۲"
                >
                  <Heading2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
                  className={`p-1.5 rounded hover:bg-slate-700 cursor-pointer ${editor.isActive('heading', { level: 3 }) ? 'bg-teal-700' : ''}`}
                  title="تیتر ۳"
                >
                  <Heading3 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => editor.chain().focus().toggleBlockquote().run()}
                  className={`p-1.5 rounded hover:bg-slate-700 cursor-pointer ${editor.isActive('blockquote') ? 'bg-teal-700' : ''}`}
                  title="نقل‌قول"
                >
                  <Quote className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLinkUrl(editor.getAttributes('link').href || '');
                    setLinkInputOpen((v) => !v);
                  }}
                  className={`p-1.5 rounded hover:bg-slate-700 cursor-pointer ${editor.isActive('link') ? 'bg-teal-700' : ''}`}
                  title="پیوند"
                >
                  <Link2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {linkInputOpen && (
              <div className="mb-3 p-2.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-lg flex items-center gap-2">
                <Input
                  dir="ltr"
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  placeholder="https://example.com"
                  className="text-left"
                />
                <Button size="sm" onClick={applyLink}>
                  اعمال پیوند
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setLinkInputOpen(false)}>
                  انصراف
                </Button>
              </div>
            )}

            {/* Minimal + Block Inserter Bar (Virgool style) */}
            {editor && (
              <div className="flex items-center gap-2 mb-4">
                <button
                  type="button"
                  onClick={() => setShowBlockMenu((v) => !v)}
                  className="w-8 h-8 rounded-full border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-teal-700 dark:hover:border-teal-400 hover:text-teal-700 dark:hover:text-teal-400 flex items-center justify-center transition-colors cursor-pointer"
                  title="افزودن بلوک محتوا"
                >
                  <Plus className="w-4 h-4" />
                </button>
                {showBlockMenu && (
                  <div className="flex flex-wrap items-center gap-1 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setMediaModalMode('inline');
                        setShowBlockMenu(false);
                      }}
                    >
                      <ImageIcon className="w-4 h-4" />
                      تصویر
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        editor.chain().focus().toggleBulletList().run();
                        setShowBlockMenu(false);
                      }}
                    >
                      <List className="w-4 h-4" />
                      فهرست نقطه‌ای
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        editor.chain().focus().toggleOrderedList().run();
                        setShowBlockMenu(false);
                      }}
                    >
                      <ListOrdered className="w-4 h-4" />
                      فهرست شماره‌دار
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        editor.chain().focus().toggleBlockquote().run();
                        setShowBlockMenu(false);
                      }}
                    >
                      <Quote className="w-4 h-4" />
                      نقل‌قول
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        editor.chain().focus().toggleCodeBlock().run();
                        setShowBlockMenu(false);
                      }}
                    >
                      <Code className="w-4 h-4" />
                      بلوک کد
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        editor.chain().focus().setHorizontalRule().run();
                        setShowBlockMenu(false);
                      }}
                    >
                      <Minus className="w-4 h-4" />
                      خط جداکننده
                    </Button>
                  </div>
                )}
              </div>
            )}

            <EditorContent editor={editor} />
          </div>
        </Surface>
      </div>

      {/* Publish & SEO Settings Modal */}
      <Modal open={showSettingsDrawer} title="تنظیمات انتشار، دسته‌بندی و سئو" onClose={() => setShowSettingsDrawer(false)} maxWidthClass="max-w-xl">
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="وضعیت انتشار">
              <Select
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value as PostStatus);
                  setDirty(true);
                }}
              >
                <option value="draft">پیش‌نویس</option>
                {canPublish && <option value="published">منتشرشده</option>}
                {canPublish && <option value="scheduled">زمان‌بندی‌شده (جلالی)</option>}
                <option value="archived">بایگانی</option>
              </Select>
            </Field>
            <Field label="تاریخ انتشار / زمان‌بندی (جلالی)">
              <JalaliDatePicker
                valueIso={publishedAt}
                onChangeIso={(iso) => {
                  setPublishedAt(iso);
                  setDirty(true);
                }}
                persianDigits={settings.persian_digits}
              />
            </Field>
          </div>

          <Field label="نامک (Slug)" hint="در صورت خالی بودن از عنوان ساخته می‌شود">
            <Input
              dir="ltr"
              className="text-left"
              value={slug}
              onChange={(e) => {
                setSlug(e.target.value);
                setDirty(true);
              }}
              placeholder="persian-article-slug"
            />
          </Field>

          <Field label="دسته‌بندی‌های مقاله">
            <div className="flex flex-wrap gap-2 pt-1">
              {(categoriesQuery.data?.data || []).map((cat) => {
                const checked = selectedCategories.includes(cat.id);
                return (
                  <label
                    key={cat.id}
                    className={`px-3 py-1.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                      checked
                        ? 'bg-teal-50 dark:bg-teal-950/60 border-teal-600 dark:border-teal-500 text-teal-800 dark:text-teal-300 font-medium'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="hidden"
                      checked={checked}
                      onChange={() =>
                        setSelectedCategories((prev) =>
                          prev.includes(cat.id) ? prev.filter((x) => x !== cat.id) : [...prev, cat.id],
                        )
                      }
                    />
                    {cat.name}
                  </label>
                );
              })}
            </div>
          </Field>

          <Field label="برچسب‌ها">
            <div className="flex flex-wrap gap-2 pt-1">
              {(tagsQuery.data?.data || []).map((tag) => {
                const checked = selectedTags.includes(tag.id);
                return (
                  <label
                    key={tag.id}
                    className={`px-3 py-1.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                      checked
                        ? 'bg-teal-50 dark:bg-teal-950/60 border-teal-600 dark:border-teal-500 text-teal-800 dark:text-teal-300 font-medium'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="hidden"
                      checked={checked}
                      onChange={() =>
                        setSelectedTags((prev) =>
                          prev.includes(tag.id) ? prev.filter((x) => x !== tag.id) : [...prev, tag.id],
                        )
                      }
                    />
                    #{tag.name}
                  </label>
                );
              })}
            </div>
          </Field>

          <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-4">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">تنظیمات سئو</p>
            <Field label="عنوان سئو (Meta Title)">
              <Input value={metaTitle} onChange={(e) => setMetaTitle(e.target.value)} />
            </Field>
            <Field label="توضیحات سئو (Meta Description)">
              <Textarea rows={2} value={metaDescription} onChange={(e) => setMetaDescription(e.target.value)} />
            </Field>
            <Field label="نشانی کانونیکال (Canonical URL)">
              <Input dir="ltr" className="text-left" value={canonicalUrl} onChange={(e) => setCanonicalUrl(e.target.value)} />
            </Field>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setShowSettingsDrawer(false)}>
              تایید و بستن
            </Button>
          </div>
        </div>
      </Modal>

      {/* Magazine Live Preview Modal */}
      <ArticlePreviewModal
        open={showPreviewModal}
        onClose={() => setShowPreviewModal(false)}
        title={title}
        slug={slug}
        excerpt={excerpt}
        coverUrl={coverUrl}
        contentJson={editor ? editor.getJSON() : null}
        authorName={user?.full_name || 'تحریریه'}
        storeName={settings.store_name}
        status={status}
        publishedAt={publishedAt}
        categories={(categoriesQuery.data?.data || [])
          .filter((c) => selectedCategories.includes(c.id))
          .map((c) => c.name)}
        tags={(tagsQuery.data?.data || [])
          .filter((t) => selectedTags.includes(t.id))
          .map((t) => t.name)}
        wordCount={wordCount}
        readingTimeMinutes={estMinutes}
        metaTitle={metaTitle}
        metaDescription={metaDescription}
        persianDigits={settings.persian_digits}
        dirty={dirty}
        canPublish={canPublish}
        publishing={saveMut.isPending}
        onPublish={() => {
          setShowPreviewModal(false);
          saveMut.mutate({ overrideStatus: 'published', saveRevision: true });
        }}
      />

      {/* Revisions Modal */}
      <Modal open={showRevisionsModal} title="تاریخچه نسخه‌های مقاله" onClose={() => setShowRevisionsModal(false)} maxWidthClass="max-w-lg">
        {revisionsQuery.isLoading ? (
          <SkeletonRows rows={4} cols={2} />
        ) : !revisionsQuery.data?.data.length ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">هنوز نسخه ذخیره‌شده‌ای برای این مقاله ثبت نشده است.</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {revisionsQuery.data.data.map((rev) => (
              <div key={rev.id} className="py-3 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{rev.title}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                    {rev.editor_name || 'کاربر'} · {formatJalaliDateTime(rev.created_at, settings.persian_digits)}
                  </p>
                </div>
                <Button variant="secondary" size="sm" loading={restoreMut.isPending} onClick={() => restoreMut.mutate(rev.id)}>
                  بازیابی این نسخه
                </Button>
              </div>
            ))}
          </div>
        )}
      </Modal>

      <MediaPickerModal
        open={mediaModalMode !== null}
        onClose={() => setMediaModalMode(null)}
        onSelect={handleMediaSelected}
      />
    </div>
  );
}

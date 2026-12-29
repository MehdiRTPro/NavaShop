import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { JSONContent } from '@tiptap/core';
import { Eye, Monitor, Moon, Send, Smartphone, Sun, X } from 'lucide-react';
import { formatJalaliDate } from '../../lib/jalali';
import { formatNumber } from '../../lib/money';
import { useResolvedTheme } from '../../app/theme-context';

interface ArticlePreviewModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  slug: string;
  excerpt: string;
  coverUrl: string | null;
  contentJson: JSONContent | null;
  authorName: string;
  storeName: string;
  status: 'draft' | 'scheduled' | 'published' | 'archived';
  publishedAt: string | null;
  categories: string[];
  tags: string[];
  wordCount: number;
  readingTimeMinutes: number;
  metaTitle: string;
  metaDescription: string;
  persianDigits: boolean;
  dirty: boolean;
  canPublish: boolean;
  publishing: boolean;
  onPublish?: () => void;
}

const STATUS_LABELS: Record<ArticlePreviewModalProps['status'], string> = {
  draft: 'پیش‌نویس',
  scheduled: 'زمان‌بندی‌شده',
  published: 'منتشرشده',
  archived: 'بایگانی',
};

function sanitizeHref(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/') || trimmed.startsWith('#')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'mailto:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function sanitizeImageSrc(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function renderInlineMarks(text: string, marks: JSONContent['marks'], key: string): ReactNode {
  let node: ReactNode = text;
  if (!marks || marks.length === 0) return node;

  for (let i = 0; i < marks.length; i++) {
    const mark = marks[i];
    const markKey = `${key}-m${i}`;
    switch (mark.type) {
      case 'bold':
        node = (
          <strong key={markKey} className="font-bold">
            {node}
          </strong>
        );
        break;
      case 'italic':
        node = (
          <em key={markKey} className="italic">
            {node}
          </em>
        );
        break;
      case 'underline':
        node = (
          <u key={markKey} className="underline underline-offset-4">
            {node}
          </u>
        );
        break;
      case 'strike':
        node = (
          <s key={markKey} className="line-through opacity-75">
            {node}
          </s>
        );
        break;
      case 'code':
        node = (
          <code
            key={markKey}
            dir="ltr"
            className="inline-block px-1.5 py-0.5 mx-0.5 rounded bg-black/5 dark:bg-white/10 font-mono text-[0.88em]"
          >
            {node}
          </code>
        );
        break;
      case 'link': {
        const href = sanitizeHref(mark.attrs?.href);
        if (href) {
          node = (
            <a
              key={markKey}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-teal-700 dark:text-teal-400 underline decoration-teal-700/40 dark:decoration-teal-400/40 underline-offset-4 hover:decoration-teal-700 dark:hover:decoration-teal-400 transition-colors"
            >
              {node}
            </a>
          );
        }
        break;
      }
      default:
        break;
    }
  }
  return node;
}

function renderNode(node: JSONContent, key: string, paperDark: boolean): ReactNode {
  const children = (node.content || []).map((child, idx) => renderNode(child, `${key}-${idx}`, paperDark));

  switch (node.type) {
    case 'doc':
      return <>{children}</>;
    case 'text':
      return renderInlineMarks(node.text || '', node.marks, key);
    case 'hardBreak':
      return <br key={key} />;
    case 'paragraph': {
      const isEmpty = !node.content || node.content.length === 0;
      if (isEmpty) return <div key={key} className="h-3" aria-hidden="true" />;
      return (
        <p
          key={key}
          className={`text-[17px] sm:text-[18px] leading-[2.05] mb-6 ${
            paperDark ? 'text-slate-200' : 'text-stone-800'
          }`}
        >
          {children}
        </p>
      );
    }
    case 'heading': {
      const level = Number(node.attrs?.level || 2);
      if (level <= 2) {
        return (
          <h2
            key={key}
            className={`text-2xl sm:text-[26px] font-bold leading-[1.45] mt-11 mb-4 tracking-tight ${
              paperDark ? 'text-slate-50' : 'text-stone-900'
            }`}
          >
            {children}
          </h2>
        );
      }
      return (
        <h3
          key={key}
          className={`text-xl font-semibold leading-[1.55] mt-9 mb-3 ${
            paperDark ? 'text-slate-100' : 'text-stone-900'
          }`}
        >
          {children}
        </h3>
      );
    }
    case 'blockquote':
      return (
        <blockquote
          key={key}
          className={`my-9 py-6 px-4 sm:px-8 border-y text-center text-lg sm:text-xl font-medium leading-[1.9] ${
            paperDark
              ? 'border-slate-700/80 text-slate-100'
              : 'border-stone-300/90 text-stone-800'
          }`}
        >
          {children}
        </blockquote>
      );
    case 'bulletList':
      return (
        <ul
          key={key}
          className={`list-disc pr-6 my-5 space-y-2.5 text-[17px] leading-[1.95] ${
            paperDark ? 'text-slate-200 marker:text-teal-400' : 'text-stone-800 marker:text-teal-700'
          }`}
        >
          {children}
        </ul>
      );
    case 'orderedList':
      return (
        <ol
          key={key}
          className={`list-decimal pr-6 my-5 space-y-2.5 text-[17px] leading-[1.95] ${
            paperDark ? 'text-slate-200 marker:text-teal-400' : 'text-stone-800 marker:text-teal-700'
          }`}
        >
          {children}
        </ol>
      );
    case 'listItem':
      return <li key={key}>{children}</li>;
    case 'codeBlock': {
      const textContent = (node.content || []).map((c) => c.text || '').join('');
      return (
        <pre
          key={key}
          dir="ltr"
          className={`my-7 p-4 sm:p-5 rounded-xl overflow-x-auto text-xs sm:text-sm font-mono leading-relaxed text-left border ${
            paperDark
              ? 'bg-slate-950 border-slate-800 text-slate-100'
              : 'bg-stone-900 border-stone-800 text-stone-100'
          }`}
        >
          <code>{textContent}</code>
        </pre>
      );
    }
    case 'horizontalRule':
      return (
        <div key={key} className="my-10 flex items-center justify-center gap-3" aria-hidden="true">
          <span className={`w-1.5 h-1.5 rounded-full ${paperDark ? 'bg-slate-600' : 'bg-stone-400'}`} />
          <span className={`w-1.5 h-1.5 rounded-full ${paperDark ? 'bg-slate-600' : 'bg-stone-400'}`} />
          <span className={`w-1.5 h-1.5 rounded-full ${paperDark ? 'bg-slate-600' : 'bg-stone-400'}`} />
        </div>
      );
    case 'image': {
      const src = sanitizeImageSrc(node.attrs?.src);
      const alt = typeof node.attrs?.alt === 'string' ? node.attrs.alt : '';
      if (!src) return null;
      return (
        <figure key={key} className="my-8">
          <div
            className={`rounded-xl overflow-hidden border ${
              paperDark ? 'border-slate-800 bg-slate-900' : 'border-stone-200 bg-stone-100'
            }`}
          >
            <img
              src={src}
              alt={alt}
              referrerPolicy="no-referrer"
              className="w-full max-h-[520px] object-cover"
            />
          </div>
          {alt && (
            <figcaption
              className={`mt-2.5 text-center text-xs leading-relaxed ${
                paperDark ? 'text-slate-400' : 'text-stone-500'
              }`}
            >
              {alt}
            </figcaption>
          )}
        </figure>
      );
    }
    default:
      return children.length ? <div key={key}>{children}</div> : null;
  }
}

export function ArticlePreviewModal({
  open,
  onClose,
  title,
  slug,
  excerpt,
  coverUrl,
  contentJson,
  authorName,
  storeName,
  status,
  publishedAt,
  categories,
  tags,
  wordCount,
  readingTimeMinutes,
  metaTitle,
  metaDescription,
  persianDigits,
  dirty,
  canPublish,
  publishing,
  onPublish,
}: ArticlePreviewModalProps) {
  const resolvedTheme = useResolvedTheme();
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [paperTheme, setPaperTheme] = useState<'paper' | 'dark'>(resolvedTheme === 'dark' ? 'dark' : 'paper');
  const [scrollProgress, setScrollProgress] = useState(0);
  const [coverError, setCoverError] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setPaperTheme(resolvedTheme === 'dark' ? 'dark' : 'paper');
    setScrollProgress(0);
    setCoverError(false);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, resolvedTheme, onClose]);

  useEffect(() => {
    setCoverError(false);
  }, [coverUrl]);

  if (!open) return null;

  const isDarkPaper = paperTheme === 'dark';
  const hasContent = Boolean(
    contentJson?.content?.some(
      (n) =>
        (n.content && n.content.length > 0) ||
        n.type === 'image' ||
        n.type === 'horizontalRule' ||
        n.type === 'codeBlock',
    ),
  );

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const max = el.scrollHeight - el.clientHeight;
    if (max <= 0) {
      setScrollProgress(100);
      return;
    }
    setScrollProgress(Math.min(100, Math.max(0, Math.round((el.scrollTop / max) * 100))));
  };

  const tabClass = (active: boolean) =>
    `inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 dark:focus-visible:outline-teal-400 ${
      active
        ? 'bg-white dark:bg-teal-700 text-teal-800 dark:text-white border-slate-200 dark:border-teal-500/80 font-semibold shadow-xs'
        : 'bg-transparent text-slate-600 dark:text-slate-400 border-transparent font-medium hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white/60 dark:hover:bg-slate-800/70'
    }`;

  const dateText = publishedAt
    ? formatJalaliDate(publishedAt, persianDigits)
    : 'هنوز منتشر نشده';

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-900/75 dark:bg-black/80 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="پیش‌نمایش زنده مقاله"
      dir="rtl"
    >
      {/* Top Preview Studio Toolbar */}
      <header className="relative shrink-0 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-50 whitespace-nowrap">
            <Eye className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
            <span>پیش‌نمایش زنده مقاله</span>
          </div>
          <span className="hidden sm:inline text-xs text-slate-300 dark:text-slate-700" aria-hidden="true">|</span>
          <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap truncate">
            {STATUS_LABELS[status]}
            {dirty ? ' · دارای تغییرات ذخیره‌نشده' : ''}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Viewport Switch */}
          <div
            className="inline-flex items-center gap-1 p-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950/90"
            role="group"
            aria-label="ابعاد نمایش"
          >
            <button
              type="button"
              aria-pressed={viewport === 'desktop'}
              onClick={() => setViewport('desktop')}
              className={tabClass(viewport === 'desktop')}
            >
              <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
              دسکتاپ
            </button>
            <button
              type="button"
              aria-pressed={viewport === 'mobile'}
              onClick={() => setViewport('mobile')}
              className={tabClass(viewport === 'mobile')}
            >
              <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
              موبایل
            </button>
          </div>

          {/* Reading Paper Mode Switch */}
          <div
            className="inline-flex items-center gap-1 p-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950/90"
            role="group"
            aria-label="حالت مطالعه"
          >
            <button
              type="button"
              aria-pressed={paperTheme === 'paper'}
              onClick={() => setPaperTheme('paper')}
              className={tabClass(paperTheme === 'paper')}
            >
              <Sun className="w-3.5 h-3.5" aria-hidden="true" />
              روشن
            </button>
            <button
              type="button"
              aria-pressed={paperTheme === 'dark'}
              onClick={() => setPaperTheme('dark')}
              className={tabClass(paperTheme === 'dark')}
            >
              <Moon className="w-3.5 h-3.5" aria-hidden="true" />
              تاریک
            </button>
          </div>

          {canPublish && status !== 'published' && onPublish && (
            <button
              type="button"
              disabled={publishing}
              onClick={onPublish}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-teal-700 dark:bg-teal-600 text-white hover:bg-teal-800 dark:hover:bg-teal-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              {publishing ? 'در حال انتشار...' : 'انتشار مقاله'}
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="بستن پیش‌نمایش"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
            بستن
          </button>
        </div>

        {/* Reading Progress Bar */}
        <div
          className="absolute inset-x-0 bottom-0 h-0.5 bg-slate-200/70 dark:bg-slate-800 overflow-hidden"
          aria-hidden="true"
        >
          <div
            className="h-full bg-teal-700 dark:bg-teal-400 transition-transform duration-150 origin-right"
            style={{ transform: `scaleX(${scrollProgress / 100})` }}
          />
        </div>
      </header>

      {/* Scrollable Magazine Canvas Backdrop */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className={`flex-1 overflow-y-auto px-3 sm:px-8 py-6 sm:py-10 ${
          isDarkPaper ? 'bg-slate-950' : 'bg-stone-200/80'
        }`}
      >
        <article
          className={`mx-auto transition-all duration-200 rounded-2xl border overflow-hidden ${
            viewport === 'mobile' ? 'max-w-[400px]' : 'max-w-4xl'
          } ${
            isDarkPaper
              ? 'bg-[#0f172a] border-slate-800 text-slate-100 shadow-2xl shadow-black/40'
              : 'bg-[#fbf9f5] border-stone-300/80 text-stone-900 shadow-xl shadow-stone-900/10'
          }`}
        >
          {/* Editorial Magazine Masthead */}
          <div
            className={`px-6 sm:px-12 pt-8 pb-5 border-b flex flex-wrap items-center justify-between gap-2 text-xs ${
              isDarkPaper ? 'border-slate-800 text-slate-400' : 'border-stone-200 text-stone-500'
            }`}
          >
            <span className={`font-semibold tracking-wide ${isDarkPaper ? 'text-slate-200' : 'text-stone-800'}`}>
              مجله {storeName || 'فروشگاه'}
            </span>
            {categories.length > 0 ? (
              <span>{categories.join(' / ')}</span>
            ) : (
              <span>یادداشت و مقاله</span>
            )}
          </div>

          <div className={viewport === 'mobile' ? 'px-5 py-7 space-y-6' : 'px-6 sm:px-12 lg:px-16 py-10 sm:py-12 space-y-8'}>
            {/* Headline & Excerpt */}
            <header className="max-w-2xl mx-auto text-center space-y-4">
              <h1
                className={`font-extrabold tracking-tight text-balance ${
                  viewport === 'mobile'
                    ? 'text-2xl leading-[1.45]'
                    : 'text-3xl sm:text-[2.5rem] leading-[1.38]'
                } ${isDarkPaper ? 'text-slate-50' : 'text-stone-900'}`}
              >
                {title.trim() || 'عنوان مقاله هنوز نوشته نشده است'}
              </h1>

              {excerpt.trim() && (
                <p
                  className={`${
                    viewport === 'mobile' ? 'text-sm leading-[1.85]' : 'text-base sm:text-lg leading-[1.85]'
                  } ${isDarkPaper ? 'text-slate-300' : 'text-stone-600'}`}
                >
                  {excerpt.trim()}
                </p>
              )}

              {/* Unboxed Editorial Byline */}
              <div
                className={`pt-5 mt-2 border-t flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs tabular-nums ${
                  isDarkPaper ? 'border-slate-800 text-slate-400' : 'border-stone-200/90 text-stone-500'
                }`}
              >
                <span className={`font-medium ${isDarkPaper ? 'text-slate-200' : 'text-stone-700'}`}>
                  نویسنده: {authorName}
                </span>
                <span aria-hidden="true">·</span>
                <span>{dateText}</span>
                <span aria-hidden="true">·</span>
                <span>{formatNumber(readingTimeMinutes, persianDigits)} دقیقه مطالعه</span>
                <span aria-hidden="true">·</span>
                <span>{formatNumber(wordCount, persianDigits)} کلمه</span>
              </div>
            </header>

            {/* Lead Cover Photograph */}
            {coverUrl && !coverError && (
              <figure className="space-y-2.5">
                <div
                  className={`rounded-xl overflow-hidden border ${
                    isDarkPaper ? 'border-slate-800 bg-slate-900' : 'border-stone-200 bg-stone-100'
                  }`}
                >
                  <img
                    src={coverUrl}
                    alt={title || 'تصویر شاخص مقاله'}
                    referrerPolicy="no-referrer"
                    onError={() => setCoverError(true)}
                    className={`w-full object-cover ${viewport === 'mobile' ? 'aspect-[4/3]' : 'max-h-[460px] aspect-[16/9]'}`}
                  />
                </div>
                {title.trim() && (
                  <figcaption
                    className={`text-center text-xs ${isDarkPaper ? 'text-slate-400' : 'text-stone-500'}`}
                  >
                    {title.trim()}
                  </figcaption>
                )}
              </figure>
            )}

            {/* Magazine Reading Column */}
            <div className="max-w-[68ch] mx-auto pt-2">
              {hasContent && contentJson ? (
                renderNode(contentJson, 'doc', isDarkPaper)
              ) : (
                <div
                  className={`py-12 text-center border-y text-sm ${
                    isDarkPaper ? 'border-slate-800 text-slate-400' : 'border-stone-200 text-stone-500'
                  }`}
                >
                  متن مقاله هنوز خالی است. با بازگشت به ویرایشگر و نوشتن محتوا، نتیجه به‌صورت زنده در این قالب نمایش داده می‌شود.
                </div>
              )}
            </div>

            {/* Editorial Footer: Tags & SEO Search Result Preview */}
            <footer
              className={`max-w-[68ch] mx-auto pt-6 border-t space-y-6 ${
                isDarkPaper ? 'border-slate-800' : 'border-stone-200'
              }`}
            >
              {tags.length > 0 && (
                <div
                  className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs ${
                    isDarkPaper ? 'text-slate-400' : 'text-stone-500'
                  }`}
                >
                  <span className={`font-medium ${isDarkPaper ? 'text-slate-300' : 'text-stone-700'}`}>برچسب‌ها:</span>
                  {tags.map((t) => (
                    <span key={t}>#{t}</span>
                  ))}
                </div>
              )}

              <div className="space-y-1.5">
                <p className={`text-xs font-medium ${isDarkPaper ? 'text-slate-400' : 'text-stone-500'}`}>
                  پیش‌نمایش نتیجه جستجو در گوگل
                </p>
                <div
                  className={`p-4 rounded-xl border space-y-1 text-right ${
                    isDarkPaper ? 'bg-slate-900/70 border-slate-800' : 'bg-white border-stone-200'
                  }`}
                >
                  <p className={`text-[11px] truncate tabular-nums ${isDarkPaper ? 'text-slate-400' : 'text-stone-500'}`} dir="ltr">
                    {`${typeof window !== 'undefined' ? window.location.origin : ''}/blog/${slug.trim() || 'article-slug'}`}
                  </p>
                  <p className={`text-sm font-semibold truncate ${isDarkPaper ? 'text-sky-400' : 'text-blue-700'}`}>
                    {metaTitle.trim() || title.trim() || 'عنوان مقاله'}
                  </p>
                  <p className={`text-xs leading-relaxed line-clamp-2 ${isDarkPaper ? 'text-slate-300' : 'text-stone-600'}`}>
                    {metaDescription.trim() || excerpt.trim() || 'توضیحات متا برای نمایش در نتایج موتورهای جستجو.'}
                  </p>
                </div>
              </div>
            </footer>
          </div>
        </article>
      </div>
    </div>
  );
}

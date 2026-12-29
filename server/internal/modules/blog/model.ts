export type PostStatus = 'draft' | 'scheduled' | 'published' | 'archived';
export type CommentStatus = 'pending' | 'approved' | 'spam' | 'trash';

export interface TiptapNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: TiptapNode[];
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  text?: string;
}

export interface BlogPostRow {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  cover_media_id: string | null;
  content_json: string;
  content_html: string;
  status: PostStatus;
  published_at: string | null;
  author_id: string;
  meta_title: string;
  meta_description: string;
  canonical_url: string;
  og_image_id: string | null;
  reading_time_minutes: number;
  word_count: number;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface BlogCategoryRow {
  id: string;
  name: string;
  slug: string;
  description: string;
  created_at: string;
}

export interface BlogTagRow {
  id: string;
  name: string;
  slug: string;
  created_at: string;
}

export interface BlogCommentRow {
  id: string;
  post_id: string;
  parent_id: string | null;
  customer_id: string | null;
  author_name: string;
  author_email: string;
  body: string;
  status: CommentStatus;
  ip: string;
  created_at: string;
  updated_at: string;
}

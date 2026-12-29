export interface MediaRow {
  id: string;
  filename: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
  storage_key: string;
  alt_text: string;
  caption: string;
  uploaded_by: string | null;
  created_at: string;
}

export interface MediaPublic extends MediaRow {
  url: string;
}

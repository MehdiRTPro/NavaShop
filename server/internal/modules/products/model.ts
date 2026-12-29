export type ProductType = 'simple' | 'variable';
export type ProductStatus = 'draft' | 'published' | 'archived';
export type BackorderPolicy = 'no' | 'notify' | 'yes';

export interface ProductRow {
  id: string;
  product_type: ProductType;
  name: string;
  slug: string;
  sku: string | null;
  short_description: string;
  description: string;
  status: ProductStatus;
  regular_price_rial: number;
  sale_price_rial: number | null;
  sale_starts_at: string | null;
  sale_ends_at: string | null;
  featured_media_id: string | null;
  manage_stock: number;
  stock_qty: number;
  backorder_policy: BackorderPolicy;
  low_stock_threshold: number;
  weight_grams: number;
  length_cm: number;
  width_cm: number;
  height_cm: number;
  tax_class_id: string | null;
  shipping_class_id: string | null;
  tags_json: string;
  custom_attributes_json: string;
  meta_title: string;
  meta_description: string;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProductVariationRow {
  id: string;
  product_id: string;
  sku: string | null;
  attributes_json: string;
  regular_price_rial: number;
  sale_price_rial: number | null;
  sale_starts_at: string | null;
  sale_ends_at: string | null;
  manage_stock: number;
  stock_qty: number;
  backorder_policy: BackorderPolicy;
  weight_grams: number;
  length_cm: number;
  width_cm: number;
  height_cm: number;
  image_media_id: string | null;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export function computeEffectivePrice(
  regularPrice: number,
  salePrice: number | null,
  saleStartsAt: string | null,
  saleEndsAt: string | null,
  nowMs: number,
): { effective_price_rial: number; is_on_sale: boolean } {
  if (salePrice === null || salePrice === undefined || salePrice >= regularPrice) {
    return { effective_price_rial: regularPrice, is_on_sale: false };
  }
  if (saleStartsAt && nowMs < new Date(saleStartsAt).getTime()) {
    return { effective_price_rial: regularPrice, is_on_sale: false };
  }
  if (saleEndsAt && nowMs > new Date(saleEndsAt).getTime()) {
    return { effective_price_rial: regularPrice, is_on_sale: false };
  }
  return { effective_price_rial: salePrice, is_on_sale: true };
}

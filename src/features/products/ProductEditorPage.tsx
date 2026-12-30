import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Check, Image as ImageIcon, Plus, Save, Sparkles, Trash2 } from 'lucide-react';
import { useAuth } from '../../app/auth-context';
import { apiFetch } from '../../lib/api';
import { displayAmountToRial, formatMoneyRial, formatNumber, rialToDisplayAmount } from '../../lib/money';
import { JalaliDatePicker } from '../../components/ui/JalaliDatePicker';
import { MediaPickerModal, type MediaAsset } from '../../components/ui/MediaPickerModal';
import { PageLoadingState } from '../../components/ui/loading';
import {
  Button,
  ErrorBanner,
  Field,
  Input,
  Select,
  Surface,
  Textarea,
} from '../../components/ui/primitives';
import { useToast } from '../../components/ui/toast';

type ProductType = 'simple' | 'variable';
type ProductStatus = 'draft' | 'published' | 'archived';
type BackorderPolicy = 'no' | 'notify' | 'yes';

interface VariationDetail {
  id: string;
  sku: string | null;
  attributes: Record<string, string>;
  regular_price_rial: number;
  sale_price_rial: number | null;
  stock_qty: number;
  weight_grams: number;
  is_active: number;
}

interface ProductDetail {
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
  featured_url: string | null;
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
  tags: string[];
  category_ids: string[];
  gallery: { media_id: string; url: string }[];
  variations: VariationDetail[];
  meta_title: string;
  meta_description: string;
}

interface CategoryItem {
  id: string;
  name: string;
}

interface TaxClassItem {
  id: string;
  name: string;
  rate_percent: number;
}

interface ShippingClassItem {
  id: string;
  name: string;
}

interface GlobalAttribute {
  id: string;
  name: string;
  terms: { id: string; name: string }[];
}

const COLOR_SWATCH_MAP: Record<string, string> = {
  مشکی: 'bg-slate-900 border-slate-700',
  سیاه: 'bg-slate-900 border-slate-700',
  سفید: 'bg-white border-slate-300',
  قرمز: 'bg-red-500 border-red-600',
  آبی: 'bg-blue-500 border-blue-600',
  سرمه‌ای: 'bg-indigo-900 border-indigo-950',
  سبز: 'bg-emerald-500 border-emerald-600',
  زرد: 'bg-amber-400 border-amber-500',
  نارنجی: 'bg-orange-500 border-orange-600',
  بنفش: 'bg-purple-500 border-purple-600',
  صورتی: 'bg-pink-400 border-pink-500',
  طوسی: 'bg-slate-400 border-slate-500',
  خاکستری: 'bg-slate-500 border-slate-600',
  قهوه‌ای: 'bg-amber-800 border-amber-900',
  کرم: 'bg-amber-100 border-amber-300',
  طلایی: 'bg-yellow-500 border-yellow-600',
  نقره‌ای: 'bg-slate-300 border-slate-400',
  بژ: 'bg-stone-200 border-stone-400',
  فیروزه‌ای: 'bg-teal-500 border-teal-600',
  black: 'bg-slate-900 border-slate-700',
  white: 'bg-white border-slate-300',
  red: 'bg-red-500 border-red-600',
  blue: 'bg-blue-500 border-blue-600',
  green: 'bg-emerald-500 border-emerald-600',
  gray: 'bg-slate-400 border-slate-500',
  grey: 'bg-slate-400 border-slate-500',
};

function getColorSwatchClass(termName: string): string | null {
  const normalized = termName.trim().toLowerCase();
  return COLOR_SWATCH_MAP[termName.trim()] || COLOR_SWATCH_MAP[normalized] || null;
}

export function ProductEditorPage() {
  const { id } = useParams<{ id: string }>();
  const isNew = !id || id === 'new';
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { settings, hasPermission } = useAuth();
  const { notify } = useToast();

  const canPublish = hasPermission('products.publish');
  const currency = settings.currency_display;
  const currencyLabel = currency === 'toman' ? 'تومان' : 'ریال';

  const [productType, setProductType] = useState<ProductType>('simple');
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [sku, setSku] = useState('');
  const [status, setStatus] = useState<ProductStatus>('draft');
  const [shortDesc, setShortDesc] = useState('');
  const [description, setDescription] = useState('');
  const [regularPriceDisplay, setRegularPriceDisplay] = useState('0');
  const [salePriceDisplay, setSalePriceDisplay] = useState('');
  const [saleStartsAt, setSaleStartsAt] = useState<string | null>(null);
  const [saleEndsAt, setSaleEndsAt] = useState<string | null>(null);
  const [manageStock, setManageStock] = useState(true);
  const [stockQty, setStockQty] = useState('0');
  const [backorderPolicy, setBackorderPolicy] = useState<BackorderPolicy>('no');
  const [lowStockThreshold, setLowStockThreshold] = useState('5');
  const [weightGrams, setWeightGrams] = useState('0');
  const [lengthCm, setLengthCm] = useState('0');
  const [widthCm, setWidthCm] = useState('0');
  const [heightCm, setHeightCm] = useState('0');
  const [taxClassId, setTaxClassId] = useState('tax_standard');
  const [shippingClassId, setShippingClassId] = useState('ship_class_standard');
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [tagsText, setTagsText] = useState('');
  const [featuredMediaId, setFeaturedMediaId] = useState<string | null>(null);
  const [featuredUrl, setFeaturedUrl] = useState<string | null>(null);
  const [gallery, setGallery] = useState<{ media_id: string; url: string }[]>([]);
  const [metaTitle, setMetaTitle] = useState('');
  const [metaDescription, setMetaDescription] = useState('');

  const [mediaTarget, setMediaTarget] = useState<'featured' | 'gallery' | null>(null);
  const [selectedAttrTerms, setSelectedAttrTerms] = useState<Record<string, string[]>>({});
  const loadedIdRef = useRef<string | null>(null);

  const productQuery = useQuery({
    queryKey: ['admin-product', id],
    queryFn: () => apiFetch<{ data: ProductDetail }>(`/api/v1/admin/products/${id}`),
    enabled: !isNew && Boolean(id),
  });

  const catsQuery = useQuery({
    queryKey: ['admin-product-categories'],
    queryFn: () => apiFetch<{ data: CategoryItem[] }>('/api/v1/admin/categories'),
  });

  const taxQuery = useQuery({
    queryKey: ['admin-tax-classes'],
    queryFn: () => apiFetch<{ data: TaxClassItem[] }>('/api/v1/admin/tax'),
  });

  const shippingQuery = useQuery({
    queryKey: ['admin-shipping'],
    queryFn: () => apiFetch<{ data: { classes: ShippingClassItem[] } }>('/api/v1/admin/shipping'),
  });

  const attrsQuery = useQuery({
    queryKey: ['admin-attributes'],
    queryFn: () => apiFetch<{ data: GlobalAttribute[] }>('/api/v1/admin/attributes'),
  });

  useEffect(() => {
    const p = productQuery.data?.data;
    if (!p || loadedIdRef.current === p.id) return;
    loadedIdRef.current = p.id;
    setProductType(p.product_type);
    setName(p.name);
    setSlug(p.slug);
    setSku(p.sku || '');
    setStatus(p.status);
    setShortDesc(p.short_description);
    setDescription(p.description);
    setRegularPriceDisplay(String(rialToDisplayAmount(p.regular_price_rial, currency)));
    setSalePriceDisplay(p.sale_price_rial !== null ? String(rialToDisplayAmount(p.sale_price_rial, currency)) : '');
    setSaleStartsAt(p.sale_starts_at);
    setSaleEndsAt(p.sale_ends_at);
    setManageStock(p.manage_stock === 1);
    setStockQty(String(p.stock_qty));
    setBackorderPolicy(p.backorder_policy);
    setLowStockThreshold(String(p.low_stock_threshold));
    setWeightGrams(String(p.weight_grams));
    setLengthCm(String(p.length_cm));
    setWidthCm(String(p.width_cm));
    setHeightCm(String(p.height_cm));
    setTaxClassId(p.tax_class_id || 'tax_standard');
    setShippingClassId(p.shipping_class_id || 'ship_class_standard');
    setCategoryIds(p.category_ids);
    setTagsText(p.tags.join('، '));
    setFeaturedMediaId(p.featured_media_id);
    setFeaturedUrl(p.featured_url);
    setGallery(p.gallery);
    setMetaTitle(p.meta_title);
    setMetaDescription(p.meta_description);
  }, [productQuery.data, currency]);

  const saveMut = useMutation({
    mutationFn: async () => {
      const payload = {
        product_type: productType,
        name: name.trim(),
        slug: slug.trim() || undefined,
        sku: sku.trim() || null,
        status,
        short_description: shortDesc.trim(),
        description: description.trim(),
        regular_price_rial: displayAmountToRial(regularPriceDisplay, currency),
        sale_price_rial: salePriceDisplay.trim() ? displayAmountToRial(salePriceDisplay, currency) : null,
        sale_starts_at: saleStartsAt,
        sale_ends_at: saleEndsAt,
        featured_media_id: featuredMediaId,
        gallery_media_ids: gallery.map((g) => g.media_id),
        manage_stock: manageStock,
        stock_qty: Number(stockQty || 0),
        backorder_policy: backorderPolicy,
        low_stock_threshold: Number(lowStockThreshold || 0),
        weight_grams: Number(weightGrams || 0),
        length_cm: Number(lengthCm || 0),
        width_cm: Number(widthCm || 0),
        height_cm: Number(heightCm || 0),
        tax_class_id: taxClassId || null,
        shipping_class_id: shippingClassId || null,
        category_ids: categoryIds,
        tags: tagsText
          .split(/[،,]/)
          .map((t) => t.trim())
          .filter(Boolean),
        meta_title: metaTitle.trim(),
        meta_description: metaDescription.trim(),
      };
      if (isNew) {
        return apiFetch<{ data: ProductDetail }>('/api/v1/admin/products', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      return apiFetch<{ data: ProductDetail }>(`/api/v1/admin/products/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['admin-products'] });
      qc.invalidateQueries({ queryKey: ['admin-product', id] });
      notify('اطلاعات محصول با موفقیت ذخیره شد.', 'success');
      if (isNew) {
        navigate(`/products/${res.data.id}`, { replace: true });
      }
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در ذخیره محصول', 'error'),
  });

  const generateVarsMut = useMutation({
    mutationFn: () => {
      const groups = Object.entries(selectedAttrTerms)
        .filter(([, opts]) => opts.length > 0)
        .map(([attrName, options]) => ({ name: attrName, options }));
      return apiFetch<{ data: ProductDetail }>(`/api/v1/admin/products/${id}/variations/generate`, {
        method: 'POST',
        body: JSON.stringify({ groups }),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-product', id] });
      notify('تنوع‌های محصول تولید شدند.', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در تولید تنوع', 'error'),
  });

  const updateVarMut = useMutation({
    mutationFn: ({ varId, patch }: { varId: string; patch: Record<string, unknown> }) =>
      apiFetch(`/api/v1/admin/products/${id}/variations/${varId}`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-product', id] });
      notify('تنوع بروزرسانی شد.', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در بروزرسانی تنوع', 'error'),
  });

  const deleteVarMut = useMutation({
    mutationFn: (varId: string) => apiFetch(`/api/v1/admin/products/${id}/variations/${varId}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-product', id] });
      notify('تنوع حذف شد.', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'خطا در حذف تنوع', 'error'),
  });

  const handleMediaPicked = (asset: MediaAsset) => {
    if (mediaTarget === 'featured') {
      setFeaturedMediaId(asset.id);
      setFeaturedUrl(asset.url);
    } else if (mediaTarget === 'gallery') {
      setGallery((prev) => (prev.some((g) => g.media_id === asset.id) ? prev : [...prev, { media_id: asset.id, url: asset.url }]));
    }
    setMediaTarget(null);
  };

  if (!isNew && productQuery.isLoading) {
    return (
      <PageLoadingState
        variant="editor"
        title="در حال بارگذاری اطلاعات محصول..."
        subtitle="مشخصات، تصاویر، قیمت‌گذاری و تنوع‌های کالا در حال دریافت است"
      />
    );
  }
  if (!isNew && productQuery.isError) {
    return <ErrorBanner message={(productQuery.error as Error).message} onRetry={() => productQuery.refetch()} />;
  }

  const variations = productQuery.data?.data.variations || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => navigate('/products')}>
            <ArrowRight className="w-4 h-4" />
            بازگشت
          </Button>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">{isNew ? 'افزودن محصول جدید' : `ویرایش: ${name}`}</h1>
        </div>
        <Button loading={saveMut.isPending} onClick={() => saveMut.mutate()} disabled={name.trim().length < 2}>
          <Save className="w-4 h-4" />
          ذخیره محصول
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div className="lg:col-span-2 space-y-6">
          <Surface className="p-5 space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">اطلاعات پایه محصول</h2>
            <Field label="نام محصول" required>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="مثلاً: لیوان سرامیکی دست‌ساز" />
            </Field>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Field label="نوع محصول">
                <Select value={productType} onChange={(e) => setProductType(e.target.value as ProductType)}>
                  <option value="simple">محصول ساده</option>
                  <option value="variable">محصول متغیر (دارای تنوع)</option>
                </Select>
              </Field>
              <Field label="کد کالا (SKU)">
                <Input dir="ltr" className="text-left" value={sku} onChange={(e) => setSku(e.target.value)} />
              </Field>
              <Field label="نامک (Slug)">
                <Input dir="ltr" className="text-left" value={slug} onChange={(e) => setSlug(e.target.value)} />
              </Field>
            </div>
            <Field label="معرفی کوتاه">
              <Textarea rows={2} value={shortDesc} onChange={(e) => setShortDesc(e.target.value)} />
            </Field>
            <Field label="توضیحات کامل محصول">
              <Textarea rows={5} value={description} onChange={(e) => setDescription(e.target.value)} />
            </Field>
          </Surface>

          <Surface className="p-5 space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">قیمت‌گذاری ({currencyLabel})</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label={`قیمت اصلی (${currencyLabel})`} required>
                <Input
                  dir="ltr"
                  className="text-left tabular-nums"
                  value={regularPriceDisplay}
                  onChange={(e) => setRegularPriceDisplay(e.target.value)}
                />
              </Field>
              <Field label={`قیمت فروش ویژه (${currencyLabel})`} hint="در صورت عدم تخفیف خالی بگذارید">
                <Input
                  dir="ltr"
                  className="text-left tabular-nums"
                  value={salePriceDisplay}
                  onChange={(e) => setSalePriceDisplay(e.target.value)}
                />
              </Field>
              <Field label="شروع فروش ویژه (جلالی)">
                <JalaliDatePicker valueIso={saleStartsAt} onChangeIso={setSaleStartsAt} persianDigits={settings.persian_digits} />
              </Field>
              <Field label="پایان فروش ویژه (جلالی)">
                <JalaliDatePicker valueIso={saleEndsAt} onChangeIso={setSaleEndsAt} persianDigits={settings.persian_digits} />
              </Field>
            </div>
          </Surface>

          <Surface className="p-5 space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">انبارداری، وزن و ابعاد</h2>
            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
              <input type="checkbox" checked={manageStock} onChange={(e) => setManageStock(e.target.checked)} />
              مدیریت موجودی انبار برای این محصول فعال باشد
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Field label="تعداد موجودی">
                <Input dir="ltr" type="number" value={stockQty} onChange={(e) => setStockQty(e.target.value)} disabled={!manageStock} />
              </Field>
              <Field label="سیاست پیش‌فروش">
                <Select value={backorderPolicy} onChange={(e) => setBackorderPolicy(e.target.value as BackorderPolicy)}>
                  <option value="no">مجاز نیست</option>
                  <option value="notify">با اطلاع به مشتری</option>
                  <option value="yes">مجاز است</option>
                </Select>
              </Field>
              <Field label="آستانه هشدار کمبود موجودی">
                <Input dir="ltr" type="number" value={lowStockThreshold} onChange={(e) => setLowStockThreshold(e.target.value)} />
              </Field>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2">
              <Field label="وزن (گرم)">
                <Input dir="ltr" type="number" value={weightGrams} onChange={(e) => setWeightGrams(e.target.value)} />
              </Field>
              <Field label="طول (سانتی‌متر)">
                <Input dir="ltr" type="number" value={lengthCm} onChange={(e) => setLengthCm(e.target.value)} />
              </Field>
              <Field label="عرض (سانتی‌متر)">
                <Input dir="ltr" type="number" value={widthCm} onChange={(e) => setWidthCm(e.target.value)} />
              </Field>
              <Field label="ارتفاع (سانتی‌متر)">
                <Input dir="ltr" type="number" value={heightCm} onChange={(e) => setHeightCm(e.target.value)} />
              </Field>
            </div>
          </Surface>

          {/* Variable Product Generator & Variations */}
          {productType === 'variable' && (
            <Surface className="p-5 space-y-5">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">تنوع‌های محصول</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {isNew ? 'ابتدا محصول را ذخیره کنید تا بتوانید تنوع بسازید.' : 'ویژگی‌ها و مقادیر دلخواه را انتخاب و ترکیب‌ها را تولید کنید.'}
                  </p>
                </div>
              </div>

              {!isNew && (
                <>
                  {(() => {
                    const activeGroups = Object.values(selectedAttrTerms).filter((opts) => opts.length > 0);
                    const totalCombinations =
                      activeGroups.length > 0 ? activeGroups.reduce((acc, opts) => acc * opts.length, 1) : 0;

                    return (
                      <div className="p-4 sm:p-5 bg-slate-50/80 dark:bg-slate-800/40 rounded-xl border border-slate-200/90 dark:border-slate-700/80 space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                          {(attrsQuery.data?.data || []).map((attr) => {
                            const selectedForAttr = selectedAttrTerms[attr.name] || [];
                            return (
                              <div
                                key={attr.id}
                                className="rounded-xl bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-700/70 p-3.5 space-y-3 shadow-xs"
                              >
                                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                                      {attr.name}
                                    </p>
                                    {selectedForAttr.length > 0 && (
                                      <span className="text-[11px] font-semibold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/70 border border-teal-200/80 dark:border-teal-800/80 px-1.5 py-0.5 rounded-md tabular-nums">
                                        {formatNumber(selectedForAttr.length, settings.persian_digits)} انتخاب
                                      </span>
                                    )}
                                  </div>
                                  {selectedForAttr.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setSelectedAttrTerms((prev) => ({
                                          ...prev,
                                          [attr.name]: [],
                                        }))
                                      }
                                      className="text-[11px] text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer whitespace-nowrap"
                                    >
                                      پاک کردن
                                    </button>
                                  )}
                                </div>

                                <div className="flex flex-wrap gap-2">
                                  {attr.terms.map((term) => {
                                    const active = selectedForAttr.includes(term.name);
                                    const swatchClass = getColorSwatchClass(term.name);
                                    return (
                                      <button
                                        key={term.id}
                                        type="button"
                                        aria-pressed={active}
                                        onClick={() =>
                                          setSelectedAttrTerms((prev) => {
                                            const arr = prev[attr.name] || [];
                                            return {
                                              ...prev,
                                              [attr.name]: arr.includes(term.name)
                                                ? arr.filter((x) => x !== term.name)
                                                : [...arr, term.name],
                                            };
                                          })
                                        }
                                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-teal-500/30 ${
                                          active
                                            ? 'bg-teal-700 dark:bg-teal-600 text-white border-teal-700 dark:border-teal-500 shadow-sm shadow-teal-900/15'
                                            : 'bg-slate-50/70 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800 hover:border-teal-300 dark:hover:border-teal-600 hover:text-slate-900 dark:hover:text-white'
                                        }`}
                                      >
                                        {swatchClass && (
                                          <span
                                            aria-hidden="true"
                                            className={`w-2.5 h-2.5 rounded-full border shrink-0 ${swatchClass} ${
                                              active ? 'ring-1 ring-white/70' : ''
                                            }`}
                                          />
                                        )}
                                        <span>{term.name}</span>
                                        {active && <Check className="w-3.5 h-3.5 shrink-0 stroke-[2.5]" />}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                          <Button
                            variant="secondary"
                            size="sm"
                            loading={generateVarsMut.isPending}
                            disabled={totalCombinations === 0}
                            onClick={() => generateVarsMut.mutate()}
                          >
                            <Sparkles className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                            تولید خودکار ترکیب‌های انتخاب‌شده
                          </Button>
                          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            {totalCombinations > 0
                              ? `${formatNumber(totalCombinations, settings.persian_digits)} ترکیب آماده تولید`
                              : 'حداقل یک مقدار از ویژگی‌ها انتخاب کنید'}
                          </p>
                        </div>
                      </div>
                    );
                  })()}

                  {variations.length > 0 && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-right">
                        <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                          <tr>
                            <th className="py-2.5 px-3">ویژگی‌ها</th>
                            <th className="py-2.5 px-3">SKU</th>
                            <th className="py-2.5 px-3">قیمت ({currencyLabel})</th>
                            <th className="py-2.5 px-3">موجودی</th>
                            <th className="py-2.5 px-3 text-left">عملیات</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {variations.map((v) => (
                            <VariationRowEditor
                              key={v.id}
                              variation={v}
                              currency={currency}
                              persianDigits={settings.persian_digits}
                              onSave={(patch) => updateVarMut.mutate({ varId: v.id, patch })}
                              onDelete={() => deleteVarMut.mutate(v.id)}
                            />
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
            </Surface>
          )}
        </div>

        {/* Side Column */}
        <div className="space-y-6">
          <Surface className="p-5 space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">وضعیت و دسته‌بندی</h2>
            <Field label="وضعیت انتشار">
              <Select value={status} onChange={(e) => setStatus(e.target.value as ProductStatus)}>
                <option value="draft">پیش‌نویس</option>
                {canPublish && <option value="published">منتشرشده</option>}
                <option value="archived">بایگانی</option>
              </Select>
            </Field>
            <Field label="دسته‌بندی‌ها">
              <div className="max-h-44 overflow-y-auto border border-slate-200 dark:border-slate-700 bg-slate-50/40 dark:bg-slate-950/50 rounded-lg p-2.5 space-y-1.5">
                {(catsQuery.data?.data || []).map((c) => (
                  <label key={c.id} className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={categoryIds.includes(c.id)}
                      onChange={() =>
                        setCategoryIds((prev) => (prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id]))
                      }
                    />
                    {c.name}
                  </label>
                ))}
              </div>
            </Field>
            <Field label="برچسب‌ها (با ویرگول جدا کنید)">
              <Input value={tagsText} onChange={(e) => setTagsText(e.target.value)} placeholder="سرامیک، دست‌ساز، هدیه" />
            </Field>
            <Field label="کلاس مالیاتی">
              <Select value={taxClassId} onChange={(e) => setTaxClassId(e.target.value)}>
                {(taxQuery.data?.data || []).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.rate_percent}%)
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="کلاس حمل‌ونقل">
              <Select value={shippingClassId} onChange={(e) => setShippingClassId(e.target.value)}>
                {(shippingQuery.data?.data.classes || []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </Field>
          </Surface>

          <Surface className="p-5 space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">تصاویر محصول</h2>
            {featuredUrl ? (
              <div className="space-y-2">
                <img src={featuredUrl} alt={name} className="w-full aspect-square object-cover rounded-xl border border-slate-200 dark:border-slate-700" />
                <div className="flex gap-2">
                  <Button variant="secondary" size="sm" onClick={() => setMediaTarget('featured')}>
                    تغییر تصویر شاخص
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
                    onClick={() => {
                      setFeaturedMediaId(null);
                      setFeaturedUrl(null);
                    }}
                  >
                    حذف
                  </Button>
                </div>
              </div>
            ) : (
              <Button variant="secondary" className="w-full" onClick={() => setMediaTarget('featured')}>
                <ImageIcon className="w-4 h-4" />
                انتخاب تصویر شاخص
              </Button>
            )}

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-200">گالری تصاویر</span>
                <Button variant="ghost" size="sm" onClick={() => setMediaTarget('gallery')}>
                  <Plus className="w-4 h-4" />
                  افزودن
                </Button>
              </div>
              {gallery.length > 0 && (
                <div className="grid grid-cols-3 gap-2">
                  {gallery.map((g) => (
                    <div key={g.media_id} className="relative group aspect-square rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700">
                      <img src={g.url} alt="" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setGallery((prev) => prev.filter((x) => x.media_id !== g.media_id))}
                        className="absolute top-1 left-1 bg-red-600 text-white rounded p-1 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Surface>

          <Surface className="p-5 space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">تنظیمات سئو</h2>
            <Field label="عنوان متا">
              <Input value={metaTitle} onChange={(e) => setMetaTitle(e.target.value)} />
            </Field>
            <Field label="توضیحات متا">
              <Textarea rows={3} value={metaDescription} onChange={(e) => setMetaDescription(e.target.value)} />
            </Field>
          </Surface>
        </div>
      </div>

      <MediaPickerModal open={mediaTarget !== null} onClose={() => setMediaTarget(null)} onSelect={handleMediaPicked} />
    </div>
  );
}

function VariationRowEditor({
  variation,
  currency,
  persianDigits,
  onSave,
  onDelete,
}: {
  variation: VariationDetail;
  currency: 'toman' | 'rial';
  persianDigits: boolean;
  onSave: (patch: Record<string, unknown>) => void;
  onDelete: () => void;
}) {
  const [sku, setSku] = useState(variation.sku || '');
  const [priceDisplay, setPriceDisplay] = useState(String(rialToDisplayAmount(variation.regular_price_rial, currency)));
  const [stock, setStock] = useState(String(variation.stock_qty));

  return (
    <tr>
      <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-slate-100">
        {Object.entries(variation.attributes)
          .map(([k, v]) => `${k}: ${v}`)
          .join(' · ')}
        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
          {formatMoneyRial(variation.regular_price_rial, currency, persianDigits)}
        </div>
      </td>
      <td className="py-2.5 px-3">
        <Input dir="ltr" className="min-h-[32px] py-1 text-xs w-28" value={sku} onChange={(e) => setSku(e.target.value)} />
      </td>
      <td className="py-2.5 px-3">
        <Input
          dir="ltr"
          className="min-h-[32px] py-1 text-xs w-28 tabular-nums"
          value={priceDisplay}
          onChange={(e) => setPriceDisplay(e.target.value)}
        />
      </td>
      <td className="py-2.5 px-3">
        <Input
          dir="ltr"
          type="number"
          className="min-h-[32px] py-1 text-xs w-20 tabular-nums"
          value={stock}
          onChange={(e) => setStock(e.target.value)}
        />
      </td>
      <td className="py-2.5 px-3 whitespace-nowrap">
        <div className="flex items-center justify-end gap-1">
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              onSave({
                sku: sku.trim() || null,
                regular_price_rial: displayAmountToRial(priceDisplay, currency),
                stock_qty: Number(stock || 0),
              })
            }
          >
            ذخیره
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
            onClick={onDelete}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </Button>
        </div>
      </td>
    </tr>
  );
}

'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Card, Icon, PageHeader, ProductStatusBadge, Thumb, type AdminRequest } from './ui';

type ProductStatus = 'ACTIVE' | 'DRAFT' | 'ARCHIVED';

interface MediaItem {
  sourceUrl: string;
  storageKey?: string;
  originUrl?: string;
  alt: string;
  position: number;
}

interface VariantRecord {
  sku: string;
  title: string;
  price: { amountMinor: number; currency: string };
  inventoryTracked?: boolean;
  [key: string]: unknown;
}

interface ProductRecord {
  id: string;
  title: string;
  slug: string;
  status: ProductStatus;
  description?: string;
  careInstructions?: string;
  productType?: string;
  vendor?: string;
  tags?: string[];
  storeIds?: string[];
  media?: MediaItem[];
  variants: VariantRecord[];
}

interface VariantDraft {
  original?: VariantRecord;
  sku: string;
  title: string;
  price: string;
  currency: string;
  inventoryTracked: boolean;
}

/** "12.5" -> 1250 minor units, integer math only; null when invalid. */
function toMinor(value: string): number | null {
  const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(value.trim().replaceAll(',', ''));
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}

function fromMinor(amountMinor: number): string {
  return `${Math.floor(amountMinor / 100)}.${String(amountMinor % 100).padStart(2, '0')}`;
}

function slugify(value: string): string {
  return value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 120);
}

const emptyVariant: VariantDraft = { sku: '', title: 'Default', price: '', currency: 'AED', inventoryTracked: false };

export function ProductEditor({
  request, productId, onBack, onSaved, canManage,
}: {
  request: AdminRequest;
  productId: string | null;
  onBack: () => void;
  onSaved: (id: string) => void;
  canManage: boolean;
}) {
  const isNew = productId === null;
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [original, setOriginal] = useState<ProductRecord | null>(null);
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [careInstructions, setCareInstructions] = useState('');
  const [status, setStatus] = useState<ProductStatus>('DRAFT');
  const [productType, setProductType] = useState('');
  const [vendor, setVendor] = useState('giftsnmoments');
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [mediaUrl, setMediaUrl] = useState('');
  const [variants, setVariants] = useState<VariantDraft[]>([emptyVariant]);

  useEffect(() => {
    if (isNew) return;
    let cancelled = false;
    setLoading(true);
    request<ProductRecord>(`/products/${encodeURIComponent(productId)}`)
      .then((product) => {
        if (cancelled) return;
        setOriginal(product);
        setTitle(product.title);
        setSlug(product.slug);
        setSlugTouched(true);
        setDescription(product.description ?? '');
        setCareInstructions(product.careInstructions ?? '');
        setStatus(product.status);
        setProductType(product.productType ?? '');
        setVendor(product.vendor ?? '');
        setTags(product.tags ?? []);
        setMedia([...(product.media ?? [])].sort((a, b) => a.position - b.position));
        setVariants(product.variants.map((variant) => ({
          original: variant,
          sku: variant.sku,
          title: variant.title,
          price: fromMinor(variant.price.amountMinor),
          currency: variant.price.currency,
          inventoryTracked: Boolean(variant.inventoryTracked),
        })));
      })
      .catch((reason: unknown) => { if (!cancelled) setError(reason instanceof Error ? reason.message : 'Product could not be loaded'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [isNew, productId, request]);

  const storefrontPath = useMemo(() => `/${slug.split('--').join('/')}`, [slug]);

  function addTag(raw: string) {
    const next = raw.split(',').map((tag) => tag.trim()).filter(Boolean);
    if (next.length) setTags((current) => [...new Set([...current, ...next])]);
    setTagInput('');
  }

  function addMediaUrl() {
    const url = mediaUrl.trim();
    if (!/^https:\/\//.test(url)) { setError('Image URL must start with https://'); return; }
    setMedia((current) => [...current, { sourceUrl: url, alt: title, position: current.length }]);
    setMediaUrl('');
    setError('');
  }

  async function uploadImage(file: File) {
    if (!file.type.startsWith('image/')) { setError('Choose an image file.'); return; }
    if (file.size > 20 * 1024 * 1024) { setError('Images must be 20 MB or smaller.'); return; }
    setSaving(true); setError('');
    try {
      const safeName = file.name.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
      const key = `products/${crypto.randomUUID()}-${safeName || 'image'}`;
      const signed = await request<{ uploadUrl: string; publicUrl: string }>('/admin/integrations/media/upload', 'POST', { key });
      const upload = await fetch(signed.uploadUrl, { method: 'PUT', headers: { 'content-type': file.type }, body: file });
      if (!upload.ok) throw new Error('Media storage rejected the upload');
      setMedia((current) => [...current, { sourceUrl: signed.publicUrl, alt: title, position: current.length }]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Image upload failed');
    } finally {
      setSaving(false);
    }
  }

  function moveMedia(index: number, toIndex: number) {
    setMedia((current) => {
      const next = [...current];
      const [item] = next.splice(index, 1);
      if (!item) return current;
      next.splice(toIndex, 0, item);
      return next.map((entry, position) => ({ ...entry, position }));
    });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(''); setNotice('');
    const builtVariants: VariantRecord[] = [];
    for (const variant of variants) {
      const amountMinor = toMinor(variant.price);
      if (!variant.sku.trim()) { setError('Every variant needs a SKU.'); return; }
      if (amountMinor === null) { setError(`Enter a valid price for ${variant.sku}.`); return; }
      builtVariants.push({
        // Keep fields this screen doesn't edit (market prices, options, compare-at).
        ...(variant.original ?? { marketPrices: [], optionValues: {} }),
        sku: variant.sku.trim(),
        title: variant.title.trim() || 'Default',
        price: { amountMinor, currency: variant.currency },
        inventoryTracked: variant.inventoryTracked,
      });
    }
    const body = {
      title: title.trim(),
      slug,
      description,
      careInstructions,
      status,
      productType: productType.trim(),
      vendor: vendor.trim(),
      tags,
      variants: builtVariants,
      media: media.map((item, position) => ({ ...item, alt: item.alt || title.trim(), position })),
    };
    setSaving(true);
    try {
      if (isNew) {
        const created = await request<ProductRecord>('/products', 'POST', { ...body, storeIds: [], personalizationFields: [] });
        onSaved(created.id);
      } else {
        const updated = await request<ProductRecord>(`/products/${encodeURIComponent(productId)}`, 'PATCH', body);
        setOriginal(updated);
        setNotice('Product saved');
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Product could not be saved');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <div className="adm-page"><PageHeader title="Loading product…" back={onBack} /><div className="adm-card"><span className="adm-skeleton tall" /></div></div>;
  }

  const disabled = !canManage || saving;

  return (
    <form className="adm-page" onSubmit={(event) => void save(event)}>
      <PageHeader
        back={onBack}
        title={<>{isNew ? 'Add product' : original?.title ?? 'Product'} {original ? <ProductStatusBadge status={original.status} /> : null}</>}
        actions={(
          <>
            {!isNew && original?.status === 'ACTIVE' ? (
              <a className="adm-button" href={storefrontPath} target="_blank" rel="noreferrer"><Icon name="external" size={16} /> View</a>
            ) : null}
            {canManage ? <button type="submit" className="adm-button primary" disabled={disabled}>{saving ? 'Saving…' : 'Save'}</button> : null}
          </>
        )}
      />
      {error ? <p className="adm-banner critical" role="alert">{error}</p> : null}
      {notice ? <p className="adm-banner success" role="status">{notice}</p> : null}
      <div className="adm-layout">
        <div className="adm-layout-main">
          <Card>
            <label className="adm-field">
              <span>Title</span>
              <input required maxLength={240} value={title} disabled={disabled} placeholder="Short sleeve t-shirt"
                onChange={(event) => { setTitle(event.target.value); if (!slugTouched) setSlug(slugify(event.target.value)); }} />
            </label>
            <label className="adm-field">
              <span>Description</span>
              <textarea rows={8} value={description} disabled={disabled} onChange={(event) => setDescription(event.target.value)} />
            </label>
            <label className="adm-field">
              <span>Care instructions</span>
              <textarea rows={4} maxLength={5000} value={careInstructions} disabled={disabled} placeholder="One tip per line, e.g. Keep away from direct sunlight"
                onChange={(event) => setCareInstructions(event.target.value)} />
            </label>
          </Card>

          <Card title="Media">
            <div className="adm-media-grid">
              {media.map((item, index) => (
                <figure key={`${item.sourceUrl}-${index}`} className={index === 0 ? 'adm-media is-main' : 'adm-media'}>
                  <Thumb src={item.sourceUrl} alt={item.alt || title} size={index === 0 ? 200 : 96} />
                  {canManage ? (
                    <figcaption>
                      {index > 0 ? <button type="button" className="adm-chip-button" onClick={() => moveMedia(index, 0)}>Make main</button> : <span className="adm-chip">Main</span>}
                      <button type="button" className="adm-icon-button" aria-label="Remove image" onClick={() => setMedia((current) => current.filter((_, at) => at !== index))}>
                        <Icon name="trash" size={15} />
                      </button>
                    </figcaption>
                  ) : null}
                </figure>
              ))}
              {media.length === 0 ? <p className="adm-subdued">No images yet. The first image is shown in lists and on the storefront.</p> : null}
            </div>
            {canManage ? (
              <div className="adm-media-add">
                <label className="adm-button">
                  <Icon name="upload" size={16} /> Upload image
                  <input className="sr-only" type="file" accept="image/*" disabled={disabled} onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void uploadImage(file);
                    event.target.value = '';
                  }} />
                </label>
                <div className="adm-inline-input">
                  <input type="url" value={mediaUrl} placeholder="…or paste an https:// image URL" aria-label="Image URL" disabled={disabled}
                    onChange={(event) => setMediaUrl(event.target.value)}
                    onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addMediaUrl(); } }} />
                  <button type="button" className="adm-button" disabled={disabled || !mediaUrl.trim()} onClick={addMediaUrl}>Add</button>
                </div>
              </div>
            ) : null}
          </Card>

          <Card title="Variants" actions={canManage ? (
            <button type="button" className="adm-link" onClick={() => setVariants((current) => [...current, { ...emptyVariant, title: '', currency: current[0]?.currency ?? 'AED' }])}>
              <Icon name="plus" size={14} /> Add variant
            </button>
          ) : undefined} flush>
            <div className="adm-table-wrap">
              <table className="adm-table compact">
                <thead><tr><th>Variant</th><th>SKU</th><th className="adm-num">Price</th><th>Track stock</th><th><span className="sr-only">Remove</span></th></tr></thead>
                <tbody>
                  {variants.map((variant, index) => (
                    <tr key={index}>
                      <td><input className="adm-cell-input" aria-label="Variant name" value={variant.title} disabled={disabled}
                        onChange={(event) => setVariants((current) => current.map((item, at) => at === index ? { ...item, title: event.target.value } : item))} /></td>
                      <td><input className="adm-cell-input" aria-label="SKU" required value={variant.sku} disabled={disabled}
                        onChange={(event) => setVariants((current) => current.map((item, at) => at === index ? { ...item, sku: event.target.value } : item))} /></td>
                      <td className="adm-num">
                        <span className="adm-money-input">
                          <span>{variant.currency}</span>
                          <input inputMode="decimal" aria-label="Price" required value={variant.price} disabled={disabled}
                            onChange={(event) => setVariants((current) => current.map((item, at) => at === index ? { ...item, price: event.target.value } : item))} />
                        </span>
                      </td>
                      <td><input type="checkbox" aria-label="Track stock" checked={variant.inventoryTracked} disabled={disabled}
                        onChange={(event) => setVariants((current) => current.map((item, at) => at === index ? { ...item, inventoryTracked: event.target.checked } : item))} /></td>
                      <td>{variants.length > 1 && canManage ? (
                        <button type="button" className="adm-icon-button" aria-label={`Remove variant ${variant.sku || index + 1}`}
                          onClick={() => setVariants((current) => current.filter((_, at) => at !== index))}><Icon name="trash" size={15} /></button>
                      ) : null}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="adm-card-footnote">Prices are in the store base currency. Pakistan prices are set on the Pricing page.</p>
          </Card>
        </div>

        <aside className="adm-layout-side">
          <Card title="Status">
            <label className="adm-field">
              <span className="sr-only">Status</span>
              <select value={status} disabled={disabled} onChange={(event) => setStatus(event.target.value as ProductStatus)}>
                <option value="ACTIVE">Active</option>
                <option value="DRAFT">Draft</option>
                <option value="ARCHIVED">Archived</option>
              </select>
            </label>
            <p className="adm-subdued small">{status === 'ACTIVE' ? 'Visible on the storefront.' : status === 'DRAFT' ? 'Hidden until you set it active.' : 'Hidden and kept for records.'}</p>
          </Card>
          <Card title="Product organization">
            <label className="adm-field"><span>Type</span><input value={productType} disabled={disabled} maxLength={120} onChange={(event) => setProductType(event.target.value)} placeholder="e.g. Flowers" /></label>
            <label className="adm-field"><span>Vendor</span><input value={vendor} disabled={disabled} maxLength={120} onChange={(event) => setVendor(event.target.value)} /></label>
            <label className="adm-field">
              <span>Tags</span>
              <input value={tagInput} disabled={disabled} placeholder="Type and press Enter"
                onChange={(event) => setTagInput(event.target.value)}
                onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ',') { event.preventDefault(); addTag(tagInput); } }}
                onBlur={() => { if (tagInput.trim()) addTag(tagInput); }} />
            </label>
            {tags.length ? (
              <div className="adm-tag-list">
                {tags.map((tag) => (
                  <span key={tag} className="adm-chip">
                    {tag}
                    {canManage ? <button type="button" aria-label={`Remove tag ${tag}`} onClick={() => setTags((current) => current.filter((item) => item !== tag))}><Icon name="close" size={12} /></button> : null}
                  </span>
                ))}
              </div>
            ) : null}
          </Card>
          <Card title="Search engine listing">
            <label className="adm-field">
              <span>URL handle</span>
              <input required pattern="[a-z0-9]+(?:-{1,2}[a-z0-9]+)*" value={slug} disabled={disabled}
                onChange={(event) => { setSlugTouched(true); setSlug(event.target.value); }} />
            </label>
            <p className="adm-subdued small">{storefrontPath}</p>
          </Card>
        </aside>
      </div>
    </form>
  );
}

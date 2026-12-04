import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getProduct, StorefrontNotFound, type StorefrontProduct } from '../../lib/catalog';
import { sanitizeCmsHtml } from '../../lib/content';
import { localePath, t, type Locale } from '../../lib/i18n';
import { formatPrice } from '../../lib/market';
import { currentMarket } from '../../lib/market-server';
import { ProductGallery } from '../ProductGallery';
import { ProductPurchasePanel } from '../ProductPurchasePanel';

async function load(segments: string[], locale: Locale): Promise<StorefrontProduct | null> {
  const path = segments.map((segment) => decodeURIComponent(segment)).join('/');
  if (!path || path.length > 200) return null;
  try {
    return await getProduct(await currentMarket(), path, locale);
  } catch (error) {
    if (error instanceof StorefrontNotFound) return null;
    throw error;
  }
}

export async function productMetadata(segments: string[], locale: Locale): Promise<Metadata> {
  const product = await load(segments, locale);
  if (!product) return {};
  const image = product.media?.[0]?.sourceUrl;
  const description = (product.description ?? product.title).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180);
  return {
    title: `${product.title} | giftsnmoments`,
    description,
    openGraph: { title: product.title, description, ...(image ? { images: [image] } : {}) },
  };
}

export async function ProductView({ segments, locale }: { segments: string[]; locale: Locale }) {
  const product = await load(segments, locale);
  if (!product) notFound();
  const variant = product.variants[0];
  if (!variant) notFound();
  const text = t(locale);
  const images = (product.media ?? []).slice().sort((left, right) => left.position - right.position);
  return (
    <div className="w-full bg-white">
      <div className="flex flex-col lg:flex-row w-full justify-center gap-6 lg:gap-12 px-4 lg:px-23.5 mb-12">
        <div className="lg:sticky self-start pt-2 w-full lg:max-w-[640px]">
          <nav className="mb-6 mt-2 text-sm text-slate-500" aria-label="Breadcrumb">
            <Link href={localePath(locale, '/')} className="hover:text-slate-900">{text.home}</Link>
            {product.productType ? <> <span aria-hidden="true" className="inline-block rtl:rotate-180">›</span> <span>{product.productType}</span></> : null}
            {' '}<span aria-hidden="true" className="inline-block rtl:rotate-180">›</span> <span className="text-slate-900">{product.title}</span>
          </nav>
          <ProductGallery images={images} title={product.title} />
        </div>
        <div className="w-full lg:w-[440px] shrink-0 flex flex-col lg:mt-[3.595rem]">
          <div className="flex flex-col gap-6 pe-2 flex-1">
            <div className="flex flex-col gap-3">
              <h1 className="font-semibold text-slate-900 text-[1.375rem] lg:text-[1.75rem] leading-tight">{product.title}</h1>
              <div className="flex items-baseline gap-3">
                <span className="text-[1.5rem] font-semibold text-slate-900">{formatPrice(variant.price.amountMinor, variant.price.currency)}</span>
                {variant.compareAt ? (
                  <span className="text-slate-500 line-through">{formatPrice(variant.compareAt.amountMinor, variant.compareAt.currency)}</span>
                ) : null}
              </div>
              <span className="text-sm text-slate-500">{text.inclusiveTaxes}</span>
            </div>
            <div className="w-full flex justify-between gap-4 p-3 rounded-2xl bg-slate-50 text-center text-sm text-slate-700">
              <div className="flex flex-1 flex-col items-center gap-2"><span className="text-xl" aria-hidden="true">🚚</span>{text.sameDay}</div>
              <div className="flex flex-1 flex-col items-center gap-2"><span className="text-xl" aria-hidden="true">🎁</span>{text.giftWrapped}</div>
              <div className="flex flex-1 flex-col items-center gap-2"><span className="text-xl" aria-hidden="true">💳</span>{text.securePayment}</div>
            </div>
            <ProductPurchasePanel
              productId={product.id}
              variantSku={variant.sku}
              currency={variant.price.currency}
              fields={product.personalizationFields ?? []}
              locale={locale}
            />
            {product.description ? (
              <details className="w-full border-b border-slate-200 py-2" open>
                <summary className="flex items-center justify-between cursor-pointer py-2 font-semibold text-slate-900">{text.productDetails}</summary>
                <div className="store-prose pb-4 text-sm text-slate-700" dangerouslySetInnerHTML={{ __html: sanitizeCmsHtml(product.description) }} />
              </details>
            ) : null}
            <details className="w-full border-b border-slate-200 py-2">
              <summary className="flex items-center justify-between cursor-pointer py-2 font-semibold text-slate-900">{text.deliveryInformation}</summary>
              <p className="pb-4 text-sm text-slate-700">{text.deliveryText}</p>
            </details>
          </div>
        </div>
      </div>
    </div>
  );
}

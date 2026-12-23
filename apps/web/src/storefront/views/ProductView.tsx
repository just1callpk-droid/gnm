import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getProduct, listProducts, StorefrontNotFound, type StorefrontProduct } from '../../lib/catalog';
import { sanitizeCmsHtml } from '../../lib/content';
import { localePath, t, type Locale } from '../../lib/i18n';
import { currentMarket } from '../../lib/market-server';
import { careTips } from '../../lib/care';
import { headerNav } from '../../lib/header-nav';
import { jsonLdScript, productJsonLd } from '../../lib/product-jsonld';
import { Rail } from '../checkout/CartRails';
import { PaymentOptions } from '../PaymentOptions';
import { ExploreMore } from '../ExploreMore';
import { ProductAddOns } from '../ProductAddOns';
import { ProductCard } from '../ProductCard';
import { ProductDeliveryCheck } from '../ProductDeliveryCheck';
import { ProductGallery } from '../ProductGallery';
import { ProductPurchasePanel } from '../ProductPurchasePanel';
import { ProductReviews } from '../ProductReviews';
import { RecentlyViewed } from '../RecentlyViewed';
import { ShareButton } from '../ShareButton';

const Chevron = () => (
  <svg className="transition-transform group-open:rotate-180" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
);

const BADGE_ICONS = {
  truck: 'M10 17h4V5H2v12h3M14 9h4l4 4v4h-2M7.5 19.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM17.5 19.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  gift: 'M4 8h16a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1ZM12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7M7.5 8a2.5 2.5 0 0 1 0-5C9 3 12 8 12 8s3-5 4.5-5a2.5 2.5 0 0 1 0 5',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10ZM9 12l2 2 4-4',
} as const;

function Badge({ icon, label }: { icon: keyof typeof BADGE_ICONS; label: string }) {
  return (
    <div className="flex flex-1 flex-col items-center gap-2">
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-lime-700 shadow-sm" aria-hidden="true">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={BADGE_ICONS[icon]} /></svg>
      </span>
      {label}
    </div>
  );
}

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
  const market = await currentMarket();
  // Same product type first; fall back to a title search so the rail is not empty for one-off types.
  let similar = product.productType
    ? (await listProducts(market, 13, { productType: product.productType }, locale).catch(() => [])).filter((item) => item.id !== product.id)
    : [];
  if (similar.length < 4) {
    const query = product.title.split(/\s+/).filter((word) => word.length > 3).slice(0, 2).join(' ');
    const extra = query ? await listProducts(market, 13, { query }, locale).catch(() => []) : [];
    const seen = new Set([product.id, ...similar.map((item) => item.id)]);
    similar = [...similar, ...extra.filter((item) => !seen.has(item.id))];
  }
  similar = similar.slice(0, 12);
  const care = careTips(product);
  const images = (product.media ?? []).slice().sort((left, right) => left.position - right.position);
  return (
    <div className="w-full bg-white">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(productJsonLd(product)) }} />
      <div className="flex flex-col lg:flex-row w-full justify-center gap-6 lg:gap-12 px-4 lg:px-23.5 mb-12">
        <div className="lg:sticky lg:top-[var(--header-height,120px)] self-start pt-2 w-full lg:max-w-[640px]">
          <nav className="mb-6 mt-2 text-sm text-slate-500" aria-label="Breadcrumb">
            <Link href={localePath(locale, '/')} className="hover:text-slate-900">{text.home}</Link>
            {product.productType ? <> <span aria-hidden="true" className="inline-block">›</span> <Link href={localePath(locale, `/search?q=${encodeURIComponent(product.productType)}`)} className="text-lime-700 hover:text-lime-800">{product.productType}</Link></> : null}
            {' '}<span aria-hidden="true" className="inline-block">›</span> <span className="text-slate-900">{product.title}</span>
          </nav>
          <ProductGallery images={images} title={product.title} />
        </div>
        <div className="w-full lg:w-[440px] shrink-0 flex flex-col lg:mt-[3.595rem]">
          <div className="flex flex-col gap-6 pe-2 flex-1">
            <div className="flex items-start justify-between gap-3">
              <h1 className="font-semibold text-slate-900 text-[1.375rem] lg:text-[1.75rem] leading-tight">{product.title}</h1>
              <ShareButton title={product.title} label={text.share} copiedLabel={text.linkCopied} />
            </div>
            <ProductPurchasePanel
              productId={product.id}
              variants={product.variants}
              fields={product.personalizationFields ?? []}
              locale={locale}
              rating={product.reviews && product.reviews.count > 0 ? product.reviews : undefined}
            />
            <ProductDeliveryCheck country={market.code} currency={market.currency} subtotalMinor={variant.price.amountMinor} />
            <PaymentOptions currency={market.currency} />
            <div className="w-full flex justify-between gap-4 p-4 rounded-2xl bg-amber-50/70 text-center text-sm text-slate-700">
              <Badge icon="truck" label={text.sameDay} />
              <Badge icon="gift" label={text.giftWrapped} />
              <Badge icon="shield" label={text.securePayment} />
            </div>
            {product.description ? (
              <details className="group w-full border-b border-slate-200 py-2" open>
                <summary className="flex items-center justify-between list-none cursor-pointer py-2 font-semibold text-slate-900">{text.productDetails}<Chevron /></summary>
                <div className="store-prose pb-4 text-sm text-slate-700" dangerouslySetInnerHTML={{ __html: sanitizeCmsHtml(product.description) }} />
              </details>
            ) : null}
            <details className="group w-full border-b border-slate-200 py-2">
              <summary className="flex items-center justify-between list-none cursor-pointer py-2 font-semibold text-slate-900">{text.deliveryInformation}<Chevron /></summary>
              <p className="pb-4 text-sm text-slate-700">{text.deliveryText}</p>
            </details>
            {care.length ? (
              <details className="group w-full border-b border-slate-200 py-2">
                <summary className="flex items-center justify-between list-none cursor-pointer py-2 font-semibold text-slate-900">{text.careInstructions}<Chevron /></summary>
                <ul className="pb-4 ps-5 list-disc flex flex-col gap-1 text-sm text-slate-700">
                  {care.map((tip) => <li key={tip}>{tip}</li>)}
                </ul>
              </details>
            ) : null}
            <ProductReviews reviews={product.reviews} locale={locale} />
          </div>
        </div>
      </div>
      <ProductAddOns marketCode={market.code} currency={market.currency} excludeId={product.id} />
      {similar.length ? (
        <section className="px-4 lg:px-12 py-12" aria-labelledby="similar-title">
          <h2 id="similar-title" className="mb-6 font-semibold text-slate-900 text-[1.375rem] lg:text-[1.75rem]">{text.similarProducts}</h2>
          <Rail label={text.similarProducts}>
            {similar.map((item) => (
              <div key={item.id} className="snap-start min-w-0 shrink-0 w-[44%] md:w-[30%] lg:w-[21%]">
                <ProductCard product={item} locale={locale} />
              </div>
            ))}
          </Rail>
        </section>
      ) : null}
      <RecentlyViewed
        heading={text.recentlyViewed}
        current={{ slug: product.slug, title: product.title, ...(images[0] ? { image: images[0].sourceUrl } : {}), amountMinor: variant.price.amountMinor, currency: variant.price.currency }}
      />
      <ExploreMore menus={headerNav(locale)} heading={text.exploreMore} />
    </div>
  );
}

import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getProduct, StorefrontNotFound, type StorefrontProduct } from '../../../../lib/catalog';
import { sanitizeCmsHtml } from '../../../../lib/content';
import { formatPrice } from '../../../../lib/market';
import { currentMarket } from '../../../../lib/market-server';
import { ProductGallery } from '../../../../storefront/ProductGallery';
import { ProductPurchasePanel } from '../../../../storefront/ProductPurchasePanel';

interface Props {
  params: Promise<{ slug: string[] }>;
}

async function load(segments: string[]): Promise<StorefrontProduct | null> {
  const path = segments.map((segment) => decodeURIComponent(segment)).join('/');
  if (!path || path.length > 200) return null;
  try {
    return await getProduct(await currentMarket(), path);
  } catch (error) {
    if (error instanceof StorefrontNotFound) return null;
    throw error;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const product = await load((await params).slug);
  if (!product) return {};
  const image = product.media?.[0]?.sourceUrl;
  const description = (product.description ?? product.title).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180);
  return {
    title: `${product.title} | giftsnmoments`,
    description,
    openGraph: { title: product.title, description, ...(image ? { images: [image] } : {}) },
  };
}

export default async function ProductPage({ params }: Props) {
  const product = await load((await params).slug);
  if (!product) notFound();
  const variant = product.variants[0];
  if (!variant) notFound();
  const images = (product.media ?? []).slice().sort((left, right) => left.position - right.position);
  return (
    <div className="w-full bg-white">
      <div className="flex flex-col lg:flex-row w-full justify-center gap-6 lg:gap-12 px-4 lg:px-23.5 mb-12">
        <div className="lg:sticky self-start pt-2 w-full lg:max-w-[640px]">
          <nav className="mb-6 mt-2 text-sm text-slate-500" aria-label="Breadcrumb">
            <Link href="/" className="hover:text-slate-900">Home</Link>
            {product.productType ? <> <span aria-hidden="true">›</span> <span>{product.productType}</span></> : null}
            {' '}<span aria-hidden="true">›</span> <span className="text-slate-900">{product.title}</span>
          </nav>
          <ProductGallery images={images} title={product.title} />
        </div>
        <div className="w-full lg:w-[440px] shrink-0 flex flex-col lg:mt-[3.595rem]">
          <div className="flex flex-col gap-6 pr-2 flex-1">
            <div className="flex flex-col gap-3">
              <h1 className="font-semibold text-slate-900 text-[1.375rem] lg:text-[1.75rem] leading-tight">{product.title}</h1>
              <div className="flex items-baseline gap-3">
                <span className="text-[1.5rem] font-semibold text-slate-900">{formatPrice(variant.price.amountMinor, variant.price.currency)}</span>
                {variant.compareAt ? (
                  <span className="text-slate-500 line-through">{formatPrice(variant.compareAt.amountMinor, variant.compareAt.currency)}</span>
                ) : null}
              </div>
              <span className="text-sm text-slate-500">Inclusive of all taxes</span>
            </div>
            <div className="w-full flex justify-between gap-4 p-3 rounded-2xl bg-slate-50 text-center text-sm text-slate-700">
              <div className="flex flex-1 flex-col items-center gap-2"><span className="text-xl" aria-hidden="true">🚚</span>Same-day delivery</div>
              <div className="flex flex-1 flex-col items-center gap-2"><span className="text-xl" aria-hidden="true">🎁</span>Gift wrapped</div>
              <div className="flex flex-1 flex-col items-center gap-2"><span className="text-xl" aria-hidden="true">💳</span>Secure payment</div>
            </div>
            <ProductPurchasePanel
              productId={product.id}
              variantSku={variant.sku}
              currency={variant.price.currency}
              fields={product.personalizationFields ?? []}
            />
            {product.description ? (
              <details className="w-full border-b border-slate-200 py-2" open>
                <summary className="flex items-center justify-between cursor-pointer py-2 font-semibold text-slate-900">Product Details</summary>
                <div className="store-prose pb-4 text-sm text-slate-700" dangerouslySetInnerHTML={{ __html: sanitizeCmsHtml(product.description) }} />
              </details>
            ) : null}
            <details className="w-full border-b border-slate-200 py-2">
              <summary className="flex items-center justify-between cursor-pointer py-2 font-semibold text-slate-900">Delivery Information</summary>
              <p className="pb-4 text-sm text-slate-700">
                Order before 4 pm for same-day delivery in major cities. The delivery charge and date are confirmed at checkout.
              </p>
            </details>
          </div>
        </div>
      </div>
    </div>
  );
}

import Link from 'next/link';
import type { StorefrontProduct } from '../lib/catalog';
import { localePath, t, type Locale } from '../lib/i18n';
import { formatPrice } from '../lib/market';
import { QuickAdd } from './QuickAdd';

/** Product card using the captured storefront's card markup; prices come from the pricing engine. */
export function ProductCard({ product, priority = false, locale = 'en' }: { product: StorefrontProduct; priority?: boolean; locale?: Locale }) {
  const variant = product.variants[0];
  const images = (product.media ?? []).slice().sort((left, right) => left.position - right.position);
  const image = images[0];
  const quickAdd = variant && (product.personalizationFields ?? []).every((field) => !field.required);
  return (
    <Link className="block touch-manipulation active:scale-[0.98] transition-transform duration-100 ease-out" href={localePath(locale, `/gift/${product.slug.replaceAll('--', '/')}`)}>
      <div className="flex w-full min-w-0 flex-col gap-2 overflow-hidden opacity-100">
        <div className="cursor-pointer relative bg-[#F5F5F0] overflow-hidden w-full aspect-square rounded-2xl border border-slate-200 opacity-100">
          <div className="relative h-full w-full overflow-hidden">
            {image ? (
              <img
                src={image.sourceUrl}
                alt={image.alt || product.title}
                className="object-cover w-full h-full"
                style={{ position: 'absolute', inset: 0, height: '100%', width: '100%' }}
                loading={priority ? 'eager' : 'lazy'}
                decoding="async"
              />
            ) : null}
            {images.length > 1 ? (
              <div className="absolute bottom-2 start-2 flex items-center rounded-[12px] bg-[rgba(0,0,0,0.24)] px-[4px] py-[2px] gap-[4px] z-10" aria-hidden="true">
                {images.slice(0, 5).map((item, index) => (
                  <div key={item.sourceUrl} className={`rounded-full bg-white w-[6px] h-[6px] ${index === 0 ? 'opacity-100' : 'opacity-50'}`} />
                ))}
              </div>
            ) : null}
          </div>
          {quickAdd ? <QuickAdd productId={product.id} variantSku={variant.sku} currency={variant.price.currency} title={product.title} /> : null}
        </div>
        <div className="flex w-full min-w-0 flex-col gap-2 overflow-hidden opacity-100">
          <p className="font-normal text-slate-900 line-clamp-1 truncate overflow-hidden cursor-pointer text-[1rem] leading-[1.5rem] tracking-[-0.006rem]">
            {product.title}
          </p>
          <div className="flex min-w-0 items-baseline overflow-hidden gap-[0.25rem] min-h-[1.5rem]">
            {variant ? (
              <span className="truncate text-slate-900 text-[1rem] leading-[1.5rem] tracking-[0rem] font-semibold">
                {formatPrice(variant.price.amountMinor, variant.price.currency)}
              </span>
            ) : null}
            {variant?.compareAt ? (
              <span className="truncate text-slate-500 line-through text-[0.875rem]">
                {formatPrice(variant.compareAt.amountMinor, variant.compareAt.currency)}
              </span>
            ) : null}
          </div>
          <div className="h-[27px] min-w-0 overflow-hidden">
            <span className="inline-flex items-center gap-1 rounded-full bg-lime-50 px-2 py-0.5 text-[0.75rem] font-medium text-lime-700">
              {t(locale).earliestDelivery}
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
}

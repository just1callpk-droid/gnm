import Link from 'next/link';
import type { StorefrontProduct } from '../lib/catalog';
import { formatMoney } from '../lib/catalog';

export function ProductCard({ product }: { product: StorefrontProduct }) {
  const variant = product.variants[0];
  const image = product.media?.[0];
  return (
    <article className="product-card">
      <Link href={`/gift/${product.slug}`}>
        <div className="product-image-wrap">
          {image ? <img className="product-image" src={image.sourceUrl} alt={image.alt || product.title} /> : <div className="image-placeholder" />}
          <button className="wishlist" type="button" aria-label={`Add ${product.title} to wishlist`}>♡</button>
        </div>
        <h3>{product.title}</h3>
        {variant ? <p className="price">{formatMoney(variant.price.amountMinor, variant.price.currency)}</p> : null}
        <p className="delivery-copy">Earliest delivery: Today</p>
      </Link>
    </article>
  );
}

import type { StorefrontProduct } from '../lib/catalog';
import { t, type Locale } from '../lib/i18n';

export function Stars({ rating, size = 14 }: { rating: number; size?: number }) {
  return (
    <span className="inline-flex gap-0.5" aria-label={`${rating} / 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <svg key={n} width={size} height={size} viewBox="0 0 24 24" fill={n <= Math.round(rating) ? '#f5a623' : '#e2e8f0'} aria-hidden="true">
          <path d="M12 2l3 6.9 7.5.7-5.7 5 1.7 7.4L12 18l-6.5 4 1.7-7.4-5.7-5L9 8.9z" />
        </svg>
      ))}
    </span>
  );
}

export function ProductReviews({ reviews, locale }: { reviews: StorefrontProduct['reviews']; locale: Locale }) {
  const text = t(locale);
  const hasReviews = !!reviews && reviews.count > 0;
  return (
    <details className="group w-full border-b border-slate-200 py-2" open>
      <summary className="flex items-center justify-between cursor-pointer py-2 font-semibold text-slate-900 list-none">
        <span>{text.reviews}</span>
        <span className="flex items-center gap-2 text-sm font-normal">
          {hasReviews ? <><Stars rating={reviews.rating} /> <span>{reviews.rating.toFixed(1)}</span> <span className="text-slate-500">({reviews.count})</span></> : null}
          <svg className="transition-transform group-open:rotate-180" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
        </span>
      </summary>
      {hasReviews ? (
        <div className="pb-4">
          <div className="flex gap-3 overflow-x-auto scrollbar-hide">
            {reviews.items.map((review, index) => (
              <div key={index} className="w-[260px] shrink-0 rounded-xl border border-slate-200 p-3 flex flex-col gap-2 text-xs text-slate-700">
                <Stars rating={review.rating} />
                <p className="line-clamp-4">{review.text}</p>
                <p className="mt-auto font-semibold text-slate-900">{review.author}{review.date ? <span className="ms-2 font-normal text-slate-400">{review.date}</span> : null}</p>
              </div>
            ))}
          </div>
          <p className="mt-3 text-center text-xs text-slate-400">{text.verifiedBuyers}</p>
          <p className="mt-2 text-center text-sm font-medium text-slate-900">{text.viewAllReviews} <span aria-hidden="true" className=" inline-block">›</span></p>
        </div>
      ) : (
        <p className="pb-4 text-sm text-slate-500">{text.noReviews}</p>
      )}
    </details>
  );
}

'use client';

import { useEffect, useRef, useState, type TouchEvent } from 'react';

const Chevron = ({ flip = false }: { flip?: boolean }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={flip ? 'rotate-180' : ''}>
    <path d="m9 18 6-6-6-6" />
  </svg>
);

/** Thumbnails, a swipeable main image with arrows, and a full-screen viewer opened by tapping the image. */
export function ProductGallery({ images, title }: { images: Array<{ sourceUrl: string; alt: string }>; title: string }) {
  const [active, setActive] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const touchX = useRef<number | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const count = images.length;
  const current = images[active] ?? images[0];
  const go = (step: number) => setActive((index) => (index + step + count) % count);

  useEffect(() => {
    if (!zoomed) return;
    closeRef.current?.focus();
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setZoomed(false);
      if (event.key === 'ArrowRight') setActive((index) => (index + 1) % count);
      if (event.key === 'ArrowLeft') setActive((index) => (index - 1 + count) % count);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [zoomed, count]);

  const swipe = {
    onTouchStart: (event: TouchEvent) => {
      touchX.current = event.touches[0]?.clientX ?? null;
    },
    onTouchEnd: (event: TouchEvent) => {
      const start = touchX.current;
      const end = event.changedTouches[0]?.clientX;
      touchX.current = null;
      if (start === null || end === undefined || count < 2 || Math.abs(end - start) < 40) return;
      go(end < start ? 1 : -1);
    },
  };
  const arrow = 'absolute top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-slate-900 shadow-md cursor-pointer hover:bg-white';

  return (
    <div className="flex flex-col-reverse lg:flex-row gap-3 lg:gap-6 w-full">
      {count > 1 ? (
        <div className="flex lg:flex-col gap-3 overflow-x-auto lg:overflow-y-auto scrollbar-hide lg:w-[20%] lg:max-h-[512px]">
          {images.map((image, index) => (
            <button
              key={image.sourceUrl}
              type="button"
              aria-label={`Show image ${index + 1} of ${count}`}
              aria-current={index === active}
              onClick={() => setActive(index)}
              className={`relative shrink-0 rounded-xl overflow-hidden aspect-square w-16 lg:w-full cursor-pointer border-2 ${index === active ? 'border-lime-600' : 'border-slate-200'}`}
            >
              <img src={image.sourceUrl} alt="" className="object-cover w-full h-full" loading="lazy" />
            </button>
          ))}
        </div>
      ) : null}
      <div className="relative rounded-2xl overflow-hidden bg-[#F5F5F0] w-full lg:flex-1 aspect-square group" {...swipe}>
        {current ? (
          <button type="button" onClick={() => setZoomed(true)} aria-label="View full screen" className="block w-full h-full cursor-zoom-in">
            <img src={current.sourceUrl} alt={current.alt || title} className="object-cover w-full h-full" fetchPriority="high" />
          </button>
        ) : null}
        {count > 1 ? (
          <>
            <button type="button" aria-label="Previous image" onClick={() => go(-1)} className={`${arrow} start-3 hidden md:flex opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity`}><Chevron flip /></button>
            <button type="button" aria-label="Next image" onClick={() => go(1)} className={`${arrow} end-3 hidden md:flex opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity`}><Chevron /></button>
            <div className="md:hidden absolute bottom-3 inset-x-0 flex justify-center gap-1.5" aria-hidden="true">
              {images.map((image, index) => <span key={image.sourceUrl} className={`h-1.5 rounded-full transition-all ${index === active ? 'w-4 bg-slate-900' : 'w-1.5 bg-slate-900/30'}`} />)}
            </div>
          </>
        ) : null}
      </div>
      {zoomed && current ? (
        <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-[200] flex items-center justify-center bg-black/90" onClick={() => setZoomed(false)} {...swipe}>
          <img src={current.sourceUrl} alt={current.alt || title} className="max-h-[92vh] max-w-[94vw] object-contain" onClick={(event) => event.stopPropagation()} />
          <button ref={closeRef} type="button" aria-label="Close" onClick={() => setZoomed(false)} className="absolute top-4 end-4 flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white text-2xl cursor-pointer hover:bg-white/25">×</button>
          {count > 1 ? (
            <>
              <button type="button" aria-label="Previous image" onClick={(event) => { event.stopPropagation(); go(-1); }} className={`${arrow} start-4`}><Chevron flip /></button>
              <button type="button" aria-label="Next image" onClick={(event) => { event.stopPropagation(); go(1); }} className={`${arrow} end-4`}><Chevron /></button>
              <span className="absolute bottom-5 inset-x-0 text-center text-sm text-white/80">{active + 1} / {count}</span>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

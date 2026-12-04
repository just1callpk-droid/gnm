'use client';

import { useState } from 'react';

export function ProductGallery({ images, title }: { images: Array<{ sourceUrl: string; alt: string }>; title: string }) {
  const [active, setActive] = useState(0);
  const current = images[active] ?? images[0];
  return (
    <div className="flex flex-col-reverse lg:flex-row gap-3 lg:gap-6 w-full">
      {images.length > 1 ? (
        <div className="flex lg:flex-col gap-3 overflow-x-auto lg:overflow-y-auto scrollbar-hide lg:w-[20%]">
          {images.map((image, index) => (
            <button
              key={image.sourceUrl}
              type="button"
              aria-label={`Show image ${index + 1} of ${images.length}`}
              aria-current={index === active}
              onClick={() => setActive(index)}
              className={`relative shrink-0 rounded-xl overflow-hidden aspect-square w-16 lg:w-full cursor-pointer border ${index === active ? 'border-slate-900' : 'border-slate-200'}`}
            >
              <img src={image.sourceUrl} alt="" className="object-cover w-full h-full" loading="lazy" />
            </button>
          ))}
        </div>
      ) : null}
      <div className="relative rounded-2xl overflow-hidden bg-[#F5F5F0] w-full lg:flex-1 aspect-square">
        {current ? <img src={current.sourceUrl} alt={current.alt || title} className="object-cover w-full h-full" /> : null}
      </div>
    </div>
  );
}

/** Storefront languages. English is served at /, Arabic under /ar (right to left). */
export type Locale = 'en' | 'ar';

export const LOCALES: Record<Locale, { dir: 'ltr' | 'rtl'; lang: string; prefix: string }> = {
  en: { dir: 'ltr', lang: 'en', prefix: '' },
  ar: { dir: 'rtl', lang: 'ar', prefix: '/ar' },
};

/** A storefront path in the given language: localePath('ar', '/roses') -> '/ar/roses'. */
export function localePath(locale: Locale, path: string): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  if (locale === 'en') return clean;
  return clean === '/' ? '/ar' : `/ar${clean}`;
}

/** The same page in the other language. */
export function switchLocalePath(pathname: string): string {
  if (pathname === '/ar') return '/';
  if (pathname.startsWith('/ar/')) return pathname.slice(3);
  return localePath('ar', pathname);
}

/** `lang` query value for the storefront API; English needs none. */
export const apiLang = (locale: Locale) => (locale === 'ar' ? 'ar' : undefined);

const strings = {
  en: {
    home: 'Home',
    viewAll: 'View All',
    earliestDelivery: 'Earliest Delivery: Today',
    products: (count: number) => `${count} products`,
    noProducts: 'No products in this collection yet.',
    previous: 'Previous',
    next: 'Next',
    pageOf: (page: number, pages: number) => `Page ${page} of ${pages}`,
    search: 'Search',
    searchPlaceholder: 'Search flowers, cakes and gifts',
    resultsFor: (query: string) => `Results for “${query}”`,
    noResults: 'No products matched your search.',
    inclusiveTaxes: 'Inclusive of all taxes',
    sameDay: 'Same-day delivery',
    giftWrapped: 'Gift wrapped',
    securePayment: 'Secure payment',
    productDetails: 'Product Details',
    deliveryInformation: 'Delivery Information',
    deliveryText: 'Order before 4 pm for same-day delivery in major cities. The delivery charge and date are confirmed at checkout.',
    addToCart: 'Add to Cart',
    buyNow: 'Buy Now',
    added: 'Added to your bag.',
    required: (label: string) => `${label} is required.`,
    select: 'Select',
    couldNotAdd: 'Could not add this product.',
  },
  ar: {
    home: 'الرئيسية',
    viewAll: 'عرض الكل',
    earliestDelivery: 'أقرب توصيل: اليوم',
    products: (count: number) => `${count} منتج`,
    noProducts: 'لا توجد منتجات في هذه المجموعة حالياً.',
    previous: 'السابق',
    next: 'التالي',
    pageOf: (page: number, pages: number) => `صفحة ${page} من ${pages}`,
    search: 'بحث',
    searchPlaceholder: 'ابحث عن الزهور والكيك والهدايا',
    resultsFor: (query: string) => `نتائج البحث عن «${query}»`,
    noResults: 'لا توجد منتجات مطابقة لبحثك.',
    inclusiveTaxes: 'شامل جميع الضرائب',
    sameDay: 'توصيل في نفس اليوم',
    giftWrapped: 'تغليف هدايا',
    securePayment: 'دفع آمن',
    productDetails: 'تفاصيل المنتج',
    deliveryInformation: 'معلومات التوصيل',
    deliveryText: 'اطلب قبل الساعة 4 مساءً للتوصيل في نفس اليوم في المدن الرئيسية. يتم تأكيد رسوم وموعد التوصيل عند الدفع.',
    addToCart: 'أضف إلى السلة',
    buyNow: 'اشترِ الآن',
    added: 'تمت الإضافة إلى سلتك.',
    required: (label: string) => `${label} مطلوب.`,
    select: 'اختر',
    couldNotAdd: 'تعذّرت إضافة هذا المنتج.',
  },
} satisfies Record<Locale, Record<string, unknown>>;

export type Strings = (typeof strings)['en'];

export function t(locale: Locale): Strings {
  return strings[locale];
}

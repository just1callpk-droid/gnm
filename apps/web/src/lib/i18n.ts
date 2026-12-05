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
    sortBy: 'Sort By',
    filters: 'Filters',
    filter: 'Filter',
    sort: 'Sort',
    showLess: 'Show less',
    moreOptions: (count: number) => `+${count} more`,
    clearAll: 'Clear All',
    removeFilter: (label: string) => `Remove ${label} filter`,
    noMatches: 'No products match these filters.',
    close: 'Close',
    showResults: (count: number) => `Show ${count} products`,
    sortOptions: { relevance: 'Relevance', price_low: 'Price: Low to High', price_high: 'Price: High to Low', newest: 'Newest First' },
    facetLabels: {
      category_hierarchy: 'Category Hierarchy',
      price: 'Price',
      DELIVERY: 'Delivery',
      FLAVOUR: 'Flavour',
      OCCASION: 'Occasion',
      RECIPIENT: 'Recipient',
      BRAND: 'Brand',
      FLOWER_COLOR: 'Flower Color',
      FLOWER_TYPE: 'Flower Type',
      PACKAGING_TYPE: 'Packaging Type',
    },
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
    sortBy: 'ترتيب حسب',
    filters: 'الفلاتر',
    filter: 'تصفية',
    sort: 'ترتيب',
    showLess: 'عرض أقل',
    moreOptions: (count: number) => `+${count} المزيد`,
    clearAll: 'مسح الكل',
    removeFilter: (label: string) => `إزالة فلتر ${label}`,
    noMatches: 'لا توجد منتجات مطابقة لهذه الفلاتر.',
    close: 'إغلاق',
    showResults: (count: number) => `عرض ${count} منتج`,
    sortOptions: { relevance: 'الأكثر صلة', price_low: 'السعر: من الأقل إلى الأعلى', price_high: 'السعر: من الأعلى إلى الأقل', newest: 'الأحدث أولاً' },
    facetLabels: {
      category_hierarchy: 'الفئة',
      price: 'السعر',
      DELIVERY: 'التوصيل',
      FLAVOUR: 'النكهة',
      OCCASION: 'المناسبة',
      RECIPIENT: 'المستلم',
      BRAND: 'الماركة',
      FLOWER_COLOR: 'لون الزهور',
      FLOWER_TYPE: 'نوع الزهور',
      PACKAGING_TYPE: 'نوع التغليف',
    },
  },
} satisfies Record<Locale, Record<string, unknown>>;

export type Strings = (typeof strings)['en'];

export function t(locale: Locale): Strings {
  return strings[locale];
}

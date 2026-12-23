/** Storefront language. English only for now. */
export type Locale = 'en';

export const LOCALES: Record<Locale, { dir: 'ltr'; lang: string; prefix: string }> = {
  en: { dir: 'ltr', lang: 'en', prefix: '' },
};

/** A storefront path. Kept as a function so callers stay unchanged if a second language is added later. */
export function localePath(_locale: Locale, path: string): string {
  return path.startsWith('/') ? path : `/${path}`;
}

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
    selectVariant: 'Select an option',
    reviews: 'Reviews',
    noReviews: 'No reviews yet.',
    verifiedBuyers: 'All reviews are from verified buyers',
    viewAllReviews: 'View all Reviews',
    addToFavourites: 'Add to favourites',
    removeFromFavourites: 'Remove from favourites',
    share: 'Share',
    linkCopied: 'Link copied.',
    similarProducts: 'Similar Products',
    buyNow: 'Buy Now',
    orderOnWhatsApp: 'Order on WhatsApp',
    quantity: 'Quantity',
    increase: 'Increase quantity',
    decrease: 'Decrease quantity',
    productCode: 'Product code',
    recentlyViewed: 'Recently Viewed',
    careInstructions: 'Care Instructions',
    exploreMore: 'Explore More',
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
} satisfies Record<Locale, Record<string, unknown>>;

export type Strings = (typeof strings)['en'];

export function t(locale: Locale): Strings {
  return strings[locale];
}

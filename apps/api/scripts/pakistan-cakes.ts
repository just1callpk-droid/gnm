/**
 * Pakistan (2.5 lb) cake range supplied by the owner. Prices are the PKR shelf prices; the AED base
 * price is derived from the PK market rate and rounded up to a whole dirham.
 */
import { Collection, Product } from '@gnm/db';

const IMAGE_BASE = 'https://g-cdn.blinkco.io/ordering-system/56109/dish_image/';
/** Marks products created by this import so re-runs recognise them. */
const SOURCE_PREFIX = 'owner-pk-cakes:';

const CAKES = '/cakes';
const ALL_CAKES = '/all-cakes';
const PAKISTAN = '/pakistan/cakes';
const NEW_ARRIVALS = '/new-arrival-cakes';
const BIRTHDAY = '/cakes/birthday';
const CHOCOLATE = '/chocolate-cakes';
const VANILLA = '/vanilla-cakes';
const RED_VELVET = '/red-velvet-cakes';
const FUDGE = '/fudge-cakes';
const DREAM = '/dream-cakes';
const PREMIUM = '/premium-cakes';
const EVERY_CAKE = [CAKES, ALL_CAKES, PAKISTAN, NEW_ARRIVALS, BIRTHDAY];

interface CakeRow {
  name: string;
  image: string;
  description: string;
  pricePkr: number;
  categories: string[];
}

const rows: CakeRow[] = [
  { name: 'Three Milk', image: '1779285907587.jpg', pricePkr: 2500, categories: [VANILLA], description: 'Vanilla Sponge Cake in Three Kind of Milk; Whole Milk, Evaporated Milk and Condensed Milk!' },
  { name: 'Salted Caramel', image: '1778073049981.jpg', pricePkr: 2700, categories: [VANILLA], description: 'Salted Caramel, Crème Cheese and Moist Vanilla Sponge!' },
  { name: 'Red Velvet', image: '1778073005436.jpg', pricePkr: 2500, categories: [RED_VELVET], description: 'Creme Cheese Frosting on Velvety Soft Red Sponge' },
  { name: 'Nutella', image: '1778072920083.jpg', pricePkr: 2600, categories: [CHOCOLATE], description: 'Made From 100% Nutella & Imported Cream!' },
  { name: 'Mousse', image: '1778070881526.jpg', pricePkr: 2300, categories: [CHOCOLATE], description: 'The Lightest Chocolate Cake in Town!' },
  { name: 'Milky Malt', image: '1778072901253.jpg', pricePkr: 2000, categories: [CHOCOLATE], description: 'Imported Malt Blended With Premium Cocoa & Fresh Cream!' },
  { name: 'Lotus Three Milk', image: '1778072873548.jpg', pricePkr: 3400, categories: [VANILLA, PREMIUM], description: 'Lotus Biscoff Spread on Top With Cream Cheese and a Fluffy Vanilla Milky Sponge With Lotus Crumbs on Sides' },
  { name: 'Lotus', image: '1778072860125.jpg', pricePkr: 3200, categories: [VANILLA], description: 'Lotus Biscoff Spread With Cream Cheese on a Fluffy Vanilla Sponge and Crushed Lotus Biscuits on Top' },
  { name: 'All Chocolate Dreamcake', image: '1779285342758.jpg', pricePkr: 3100, categories: [CHOCOLATE, DREAM, PREMIUM], description: 'Light and Creamy Artisan Chocolate Icing Topped With Disc and Sprinkled With Imported Cocoa on Top' },
  { name: 'Chocolate Dreamcake', image: '1780669928573.jpg', pricePkr: 3100, categories: [CHOCOLATE, DREAM], description: 'A luscious chocolate mousse cake made with lots of love and heavenly magic!' },
  { name: 'Ferrero Rocher', image: '1778071092304.jpg', pricePkr: 3800, categories: [CHOCOLATE, PREMIUM], description: 'Made From 100% Ferrero Hazelnut Chocolate & Roasted Nuts With Ferrero Rochers on the Top!' },
  { name: 'Ferrero Classic', image: '1778071005759.jpg', pricePkr: 2800, categories: [CHOCOLATE], description: 'Made From 100% Ferrero Hazelnut Chocolate & Roasted Nuts!' },
  { name: 'Dairy Milk', image: '1778070923015.jpg', pricePkr: 2700, categories: [CHOCOLATE], description: 'Nothing but Light Dairy Milk Chocolate Till the Last Bite!' },
  { name: 'Coffee', image: '1778070901435.jpg', pricePkr: 2500, categories: [], description: 'Light Crème Cheese Icing With a ‘Sweet Sense of Coffee’!' },
  { name: 'Heaven', image: '1778070514506.jpg', pricePkr: 2400, categories: [CHOCOLATE], description: 'Light Chocolate Icing & Double Layer of Soft Chocolate Sponge!' },
  { name: 'German Fudge', image: '1778071109745.jpg', pricePkr: 2300, categories: [CHOCOLATE, FUDGE], description: 'Authentic Fudge So Light That It Melts in Your Mouth!' },
  { name: 'Belgian Malt', image: '1779285393410.jpg', pricePkr: 2700, categories: [CHOCOLATE], description: 'Made From Purest Belgian Chocolate!' },
  { name: 'Parisian 7 Layers', image: '1778072937905.jpg', pricePkr: 3000, categories: [CHOCOLATE, PREMIUM], description: 'Our New Super Moist Chocolate Sponge is Layered With Dark, Milk, and White Chocolate Mousses, All Topped With a Rich Chocolate Icing to Make the Parisian 7 Layers' },
  { name: 'Pistachio Three Milk', image: '1779286035714.jpg', pricePkr: 2900, categories: [PREMIUM], description: 'Moist and Rich Pistachio Tres Leches Cake Covered With Our Signature Chocolate Ganache With Crushed Pistachios on the Sides' },
  { name: "Hershey's Cake", image: '1780556055195.jpg', pricePkr: 2100, categories: [CHOCOLATE, FUDGE], description: 'Our New Chocolate Sponge With a New Creamy Fudge Icing, Layered With a Thin Silky Imported Chocolate' },
  { name: 'Dubai Dreamcake', image: '1778070940783.jpg', pricePkr: 3500, categories: [CHOCOLATE, DREAM, PREMIUM], description: 'Crisp pistachio kadayif and silky milk chocolate topped with a thick chocolate disk crowned over in our house moist sponge.' },
];

export interface PakistanCake {
  title: string;
  slug: string;
  sku: string;
  imageUrl: string;
  description: string;
  pricePkrMinor: number;
  collections: string[];
}

function slugify(value: string): string {
  return value.toLowerCase().replaceAll("'", '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

export const pakistanCakes: readonly PakistanCake[] = rows.map((row, index) => {
  const title = /cake/i.test(row.name) ? row.name : `${row.name} Cake`;
  return {
    title,
    slug: slugify(title),
    sku: `PKCAKE-${String(index + 1).padStart(2, '0')}`,
    imageUrl: `${IMAGE_BASE}${row.image}`,
    description: `${row.description} (Approximately 2.5 lb)`,
    pricePkrMinor: row.pricePkr * 100,
    collections: [...EVERY_CAKE, ...row.categories],
  };
});

/** Collection path → product tag, matching the captured catalog ("/cakes/birthday" → "cakes--birthday"). */
function tagFor(path: string): string {
  return path.slice(1).replaceAll('/', '--');
}

/** PKR minor units → AED minor units, rounded up to a whole dirham. `pkrPerAedMicros` is PKR per 1 AED × 1e6. */
export function aedBaseMinor(pkrMinor: number, pkrPerAedMicros: number): number {
  return Math.ceil((pkrMinor * 1_000_000) / (pkrPerAedMicros * 100)) * 100;
}

export interface CopiedImage {
  sourceUrl: string;
  storageKey: string;
  originUrl: string;
}

export interface ImportResult {
  created: string[];
  skipped: string[];
  collectionsUpdated: string[];
  missingCollections: string[];
}

/**
 * Insert-only: creates the cakes that don't exist yet, then puts every cake from this range at the top of
 * the existing categories it belongs to. Never creates categories and never changes other products.
 */
export async function importPakistanCakes(
  orgId: string,
  options: { pkrPerAedMicros: number; copyImage: (url: string) => Promise<CopiedImage> },
): Promise<ImportResult> {
  if (!Number.isSafeInteger(options.pkrPerAedMicros) || options.pkrPerAedMicros <= 0) throw new Error('A positive PK rate is required');

  const existing = await Product.find({ orgId, slug: { $in: pakistanCakes.map((cake) => cake.slug) } }, { slug: 1, source: 1 }).lean();
  const existingBySlug = new Map(existing.map((product) => [product.slug, product]));
  const created: string[] = [];
  const skipped: string[] = [];
  const ours = new Set<string>();

  for (const cake of pakistanCakes) {
    const found = existingBySlug.get(cake.slug);
    if (found) {
      skipped.push(cake.slug);
      if (found.source?.externalId === `${SOURCE_PREFIX}${cake.sku}`) ours.add(cake.slug);
      continue;
    }
    const image = await options.copyImage(cake.imageUrl);
    await Product.create({
      orgId,
      title: cake.title,
      slug: cake.slug,
      description: cake.description,
      status: 'ACTIVE',
      productType: 'Cakes',
      vendor: 'giftsnmoments',
      tags: cake.collections.map(tagFor),
      storeIds: [],
      personalizationFields: [],
      variants: [{
        sku: cake.sku,
        title: '2.5 lb',
        price: { amountMinor: aedBaseMinor(cake.pricePkrMinor, options.pkrPerAedMicros), currency: 'AED' },
        marketPrices: [{ marketCode: 'PK', amountMinor: cake.pricePkrMinor, currency: 'PKR' }],
        optionValues: {},
        inventoryTracked: false,
      }],
      media: [{ ...image, alt: cake.title, position: 0 }],
      source: { kind: 'CMS', externalId: `${SOURCE_PREFIX}${cake.sku}`, importedAt: new Date() },
    });
    created.push(cake.slug);
    ours.add(cake.slug);
  }

  const paths = [...new Set(pakistanCakes.flatMap((cake) => cake.collections))];
  const collections = await Collection.find({ orgId, path: { $in: paths } }, { path: 1, productSlugs: 1 }).lean();
  const collectionsUpdated: string[] = [];
  for (const collection of collections) {
    const present = new Set(collection.productSlugs);
    const toAdd = pakistanCakes
      .filter((cake) => ours.has(cake.slug) && cake.collections.includes(collection.path) && !present.has(cake.slug))
      .map((cake) => cake.slug);
    if (!toAdd.length) continue;
    await Collection.updateOne({ orgId, _id: collection._id }, { $push: { productSlugs: { $each: toAdd, $position: 0 } } });
    collectionsUpdated.push(collection.path);
  }
  const found = new Set(collections.map((collection) => collection.path));
  return { created, skipped, collectionsUpdated, missingCollections: paths.filter((path) => !found.has(path)) };
}

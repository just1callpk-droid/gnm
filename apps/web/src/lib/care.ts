/** General care tips by kind of gift, used when a product has no care instructions of its own. */
const DEFAULTS: Array<{ match: RegExp; tips: string[] }> = [
  {
    match: /cake|pastr|cupcake|brownie/i,
    tips: [
      'Store the cake in the refrigerator as soon as it arrives.',
      'Take it out about 30 minutes before serving for the best taste.',
      'Use a serrated knife to cut fondant cakes.',
      'Best eaten within 24 hours of delivery.',
    ],
  },
  {
    match: /plant|succulent|bonsai|money tree|lucky bamboo/i,
    tips: [
      'Keep the plant in bright, indirect sunlight.',
      'Water only when the top of the soil feels dry.',
      'Avoid placing it near air conditioners or heaters.',
      'Wipe the leaves now and then to keep them dust-free.',
    ],
  },
  {
    match: /jewel|necklace|ring|bracelet|earring|pendant|gold|silver/i,
    tips: [
      'Keep your jewellery in a box or pouch, in a dry place.',
      'Keep it away from water and perfume.',
      'Do not leave it near excessive heat.',
      'Wipe each piece with a soft, clean cloth after wearing it.',
    ],
  },
  {
    match: /chocolate|truffle|sweet|mithai|dry fruit/i,
    tips: [
      'Store in a cool, dry place away from direct sunlight.',
      'Refrigerate in hot weather and bring to room temperature before eating.',
      'Keep the box sealed once opened.',
    ],
  },
  {
    match: /flower|rose|lil(y|ies)|orchid|tulip|bouquet|carnation|gerbera|bloom/i,
    tips: [
      'Trim the stems at an angle and place them in fresh water right away.',
      'Change the water every day and remove leaves below the water line.',
      'Keep the flowers away from direct sunlight, heat and ripening fruit.',
      'Remove wilted blooms to keep the rest fresh for longer.',
    ],
  },
];

/** The product's own care tips (one per line), or general tips for its kind; empty when neither applies. */
export function careTips(product: { careInstructions?: string; productType?: string; title: string; tags?: string[] }): string[] {
  const own = (product.careInstructions ?? '').split('\n').map((line) => line.replace(/^\s*[-•*]\s*/, '').trim()).filter(Boolean);
  if (own.length) return own;
  // Product type first: a "cake with roses" filed under Cakes should get cake tips.
  for (const haystack of [product.productType ?? '', `${product.title} ${(product.tags ?? []).join(' ')}`]) {
    const found = DEFAULTS.find((entry) => entry.match.test(haystack));
    if (found) return found.tips;
  }
  return [];
}

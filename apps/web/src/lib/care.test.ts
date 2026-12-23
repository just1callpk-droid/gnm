import { describe, expect, it } from 'vitest';
import { careTips } from './care';

describe('careTips', () => {
  it('uses the product’s own lines, without bullets or blanks', () => {
    expect(careTips({ title: 'x', careInstructions: '- Keep dry\n\n• Avoid heat\n' })).toEqual(['Keep dry', 'Avoid heat']);
  });

  it('prefers the product type over words in the title', () => {
    expect(careTips({ title: 'Red velvet cake with 50 roses', productType: 'Cakes' })[0]).toMatch(/refrigerator/);
  });

  it('falls back to the title when the type says nothing', () => {
    expect(careTips({ title: '18K Gold and Pearl Necklace', productType: 'Combos' })[0]).toMatch(/jewellery/);
  });

  it('returns nothing for gifts it cannot classify', () => {
    expect(careTips({ title: 'Personalised mug', productType: 'Mugs' })).toEqual([]);
  });
});

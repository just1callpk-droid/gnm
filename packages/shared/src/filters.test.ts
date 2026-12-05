import { describe, expect, it } from 'vitest';
import { buildFacets, deriveFilterValues, parseFacetQuery, parseSort, type FacetVocabulary } from './index.js';

const vocabulary: FacetVocabulary = {
  vocabulary: {
    FLAVOUR: ['CHOCOLATE', 'RED VELVET', 'VANILLA', 'With Flowers'],
    OCCASION: ['Birthday', '1st Birthday', 'Anniversary', 'Love N Romance', 'Mothers Day'],
    RECIPIENT: ['HER', 'Wife', 'Him', 'For Friend'],
    PACKAGING_TYPE: ['Cake', 'WITH FLOWERS', 'With Balloons', 'With Chocolates', 'Bouquet'],
    FLOWER_COLOR: ['RED', 'PINK', 'WHITE'],
    FLOWER_TYPE: ['OPTION 1', 'Combo', 'FLOWER', 'Boy', 'Girl'],
    DELIVERY: ['Today', 'Tomorrow'],
  },
  categories: {
    cakes: { name: 'Cakes', sub: { 'red-velvet-cake': 'Red Velvet Cake', 'chocolate-cake': 'Chocolate Cake' } },
    combos: { name: 'Combos', sub: { 'flower-and-cake': 'Flower And Cake' } },
    flowers: { name: 'Flowers', sub: { roses: 'Roses' } },
  },
};

describe('deriveFilterValues', () => {
  it('reads category, flavour, occasion and packaging for a cake', () => {
    const values = deriveFilterValues(
      { title: 'Red Velvet Cake For Birthday', productType: 'Cakes', tags: ['cakes--birthday', 'red-velvet-cakes', 'gifts--for-her'], category: { l1: 'cakes', l2: 'red-velvet-cake' } },
      vocabulary,
    );
    expect(values).toEqual(
      expect.arrayContaining([
        'category_hierarchy:Cakes',
        'category_hierarchy:Cakes/Red Velvet Cake',
        'FLAVOUR:RED VELVET',
        'OCCASION:Birthday',
        'RECIPIENT:HER',
        'PACKAGING_TYPE:Cake',
        'DELIVERY:Today',
        'DELIVERY:Tomorrow',
      ]),
    );
    expect(values).not.toContain('OCCASION:1st Birthday');
    expect(values).not.toContain('FLAVOUR:CHOCOLATE');
    expect(values).not.toContain('FLOWER_COLOR:RED');
  });

  it('reads what a combo adds and does not give flowers a cake flavour', () => {
    const values = deriveFilterValues(
      { title: 'Red Roses Bouquet With Chocolates', productType: 'Combos', tags: ['flowers-n-chocolates--anniversary', 'gifts--love-n-romance'] },
      vocabulary,
    );
    expect(values).toEqual(expect.arrayContaining(['category_hierarchy:Combos', 'PACKAGING_TYPE:With Chocolates', 'FLOWER_COLOR:RED', 'OCCASION:Anniversary', 'OCCASION:Love N Romance']));
    expect(values.filter((value) => value.startsWith('FLAVOUR:'))).toEqual([]);
    expect(values).not.toContain('FLOWER_TYPE:Combo');
  });

  it('matches recipients written as "for-" collections', () => {
    expect(deriveFilterValues({ title: 'Mug', tags: ['gifts--for-friend'] }, vocabulary)).toContain('RECIPIENT:For Friend');
  });
});

describe('buildFacets', () => {
  const items = [
    { filterValues: ['OCCASION:Birthday', 'category_hierarchy:Cakes', 'category_hierarchy:Cakes/Red Velvet Cake'], priceMinor: 10_900 },
    { filterValues: ['OCCASION:Birthday', 'OCCASION:Anniversary', 'category_hierarchy:Cakes'], priceMinor: 6_900 },
    { filterValues: ['OCCASION:Anniversary', 'category_hierarchy:Combos'], priceMinor: 29_900 },
  ];

  it('counts options, nests sub-categories and builds the price range', () => {
    const { groups, matches } = buildFacets(items, ['category_hierarchy', 'price', 'OCCASION', 'FLAVOUR'], { values: {} });
    expect(groups.map((group) => group.id)).toEqual(['category_hierarchy', 'price', 'OCCASION']);
    expect(groups[0]!.options[0]).toMatchObject({ value: 'Cakes', count: 2, children: [{ value: 'Cakes/Red Velvet Cake', label: 'Red Velvet Cake', count: 1 }] });
    expect(groups[1]!.range).toEqual({ min: 69, max: 299, selectedMin: 69, selectedMax: 299 });
    expect(groups[1]!.histogram!.reduce((sum, bucket) => sum + bucket.count, 0)).toBe(3);
    expect(groups[2]!.options.map((option) => [option.value, option.count])).toEqual([
      ['Anniversary', 2],
      ['Birthday', 2],
    ]);
    expect(matches).toEqual([true, true, true]);
  });

  it('filters within a group with OR and across groups with AND', () => {
    const { groups, matches } = buildFacets(items, ['category_hierarchy', 'price', 'OCCASION'], {
      values: { OCCASION: ['Birthday'], category_hierarchy: ['Cakes'] },
      price: { max: 100 },
    });
    expect(matches).toEqual([false, true, false]);
    const occasion = groups.find((group) => group.id === 'OCCASION')!;
    expect(occasion.options.find((option) => option.value === 'Birthday')).toMatchObject({ selected: true, count: 1 });
  });
});

describe('query parsing', () => {
  it('reads repeated values, price and sort', () => {
    expect(parseFacetQuery({ occasion: ['Birthday', 'Birthday', 'Anniversary'], price: '49-300', page: '2' })).toEqual({
      values: { OCCASION: ['Birthday', 'Anniversary'] },
      price: { min: 49, max: 300 },
    });
    expect(parseFacetQuery({ price: 'abc' })).toEqual({ values: {} });
    expect(parseSort('price_low')).toBe('price_low');
    expect(parseSort('drop table')).toBe('relevance');
  });
});

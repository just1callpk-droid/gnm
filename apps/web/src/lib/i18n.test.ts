import { describe, expect, it } from 'vitest';
import { localePath, switchLocalePath } from './i18n';

describe('storefront locale paths', () => {
  it('prefixes Arabic paths and leaves English alone', () => {
    expect(localePath('en', '/roses')).toBe('/roses');
    expect(localePath('ar', '/roses')).toBe('/ar/roses');
    expect(localePath('ar', '/')).toBe('/ar');
    expect(localePath('ar', 'gift/x')).toBe('/ar/gift/x');
  });

  it('switches between the two versions of a page', () => {
    expect(switchLocalePath('/')).toBe('/ar');
    expect(switchLocalePath('/ar')).toBe('/');
    expect(switchLocalePath('/gift/red-roses')).toBe('/ar/gift/red-roses');
    expect(switchLocalePath('/ar/gift/red-roses')).toBe('/gift/red-roses');
    // A path that merely starts with "ar" is English.
    expect(switchLocalePath('/arabic-sweets')).toBe('/ar/arabic-sweets');
  });
});

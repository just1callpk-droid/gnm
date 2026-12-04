import { describe, expect, it } from 'vitest';
import { productSlugFromPath, productSlugSchema } from './index.js';

describe('productSlugFromPath', () => {
  it('keeps plain slugs unchanged', () => {
    expect(productSlugFromPath('10-assorted-latex-balloon')).toBe('10-assorted-latex-balloon');
  });

  it('joins path segments with a double hyphen', () => {
    expect(productSlugFromPath('bahrain/12-red-roses-in-premium-vase')).toBe('bahrain--12-red-roses-in-premium-vase');
  });

  it('replaces symbols and curly quotes', () => {
    expect(productSlugFromPath('red-&-gold-christmas-hamper')).toBe('red-and-gold-christmas-hamper');
    expect(productSlugFromPath('season’s-greetings-mini-hamper')).toBe('season-s-greetings-mini-hamper');
  });

  it('always produces a valid slug', () => {
    for (const path of ['bahrain/12-red-roses', 'christmas-mug-&-treats-hamper', 'usa/Roses!!']) {
      expect(productSlugSchema.safeParse(productSlugFromPath(path)).success).toBe(true);
    }
    expect(productSlugSchema.safeParse('bad---slug').success).toBe(false);
  });
});

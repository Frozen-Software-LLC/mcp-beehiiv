import { describe, expect, it } from 'vitest';
import { BEEHIIV_TOOLS } from '../src/generatedTools.js';

describe('generated tools', () => {
  it('includes core read/write endpoints', () => {
    const names = new Set(BEEHIIV_TOOLS.map((t) => t.name));
    expect(names.has('publications_index')).toBe(true);
    expect(names.has('posts_create')).toBe(true);
    expect(names.has('segments_create')).toBe(true);
    expect(names.has('subscriptions_create')).toBe(true);
    expect(names.has('webhooks_create')).toBe(true);
  });

  it('has unique tool names', () => {
    const names = BEEHIIV_TOOLS.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
  });
});

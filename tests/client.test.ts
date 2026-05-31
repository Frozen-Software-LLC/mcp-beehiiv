import { describe, expect, it } from 'vitest';
import { BeehiivClient } from '../src/client.js';

describe('BeehiivClient', () => {
  it('resolves path params and default publicationId', () => {
    const client = new BeehiivClient({
      apiKey: 'test-key',
      publicationId: 'pub_default',
    });
    expect(
      client.resolvePath('/publications/{publicationId}/posts', {})
    ).toBe('/publications/pub_default/posts');
    expect(
      client.resolvePath('/publications/{publicationId}/posts/{postId}', {
        postId: 'post_123',
      })
    ).toBe('/publications/pub_default/posts/post_123');
  });

  it('builds query strings', () => {
    const client = new BeehiivClient({ apiKey: 'test-key' });
    expect(client.buildQuery({ limit: 5, expand: ['stats'] })).toBe('?limit=5&expand=stats');
  });
});

describe('live API smoke', () => {
  it('lists publications when BEEHIIV_API_KEY is set', async () => {
    const apiKey = process.env.BEEHIIV_API_KEY;
    if (!apiKey) {
      return;
    }

    const client = new BeehiivClient({ apiKey });
    const response = await client.request({ method: 'GET', path: '/publications' });
    expect(response.ok).toBe(true);
    expect(response.data).toMatchObject({ data: expect.any(Array) });
  });
});

import { describe, expect, it } from 'vitest';
import { assetKey, resolveAssetUrl, resolveAssetUrls } from '../src/index.ts';

const key =
  'sites/1295a5d5-645f-4c74-98d7-e871acdb95aa/assets/38e3288e-ccb2-4035-aed2-497a13cbb6bc/960.webp';
const prod = 'https://siteos-edge.example.workers.dev/assets';

describe('asset URLs are environment independent', () => {
  it('finds the storage key in any form of asset URL', () => {
    expect(assetKey(`http://localhost:8787/assets/${key}`)).toBe(key);
    expect(assetKey(`https://cdn.example.com/${key}`)).toBe(key);
    expect(assetKey(key)).toBe(key);
    expect(assetKey('/demo/placeholder.svg')).toBeNull();
    expect(assetKey('https://www.youtube.com/embed/abc')).toBeNull();
  });
  it('rebases asset URLs and leaves everything else alone', () => {
    expect(resolveAssetUrl(`http://localhost:8787/assets/${key}`, prod)).toBe(`${prod}/${key}`);
    expect(resolveAssetUrl(`http://localhost:8787/assets/${key}`, `${prod}/`)).toBe(
      `${prod}/${key}`,
    );
    expect(resolveAssetUrl('/demo/placeholder.svg', prod)).toBe('/demo/placeholder.svg');
  });
  it('walks whole documents, including srcset sources and nested settings', () => {
    const doc = {
      sections: [
        {
          props: {
            media: {
              src: `http://localhost:8787/assets/${key}`,
              sources: [
                { width: 320, src: `http://localhost:8787/assets/${key.replace('960', '320')}` },
              ],
              alt: 'Beans',
            },
            embed: { src: 'https://www.youtube.com/embed/abc' },
          },
        },
      ],
      settings: { logo: { src: key } },
    };
    const out = resolveAssetUrls(doc, prod);
    expect(out.sections[0]?.props.media.src).toBe(`${prod}/${key}`);
    expect(out.sections[0]?.props.media.sources[0]?.src).toBe(
      `${prod}/${key.replace('960', '320')}`,
    );
    expect(out.sections[0]?.props.embed.src).toBe('https://www.youtube.com/embed/abc');
    expect(out.settings.logo.src).toBe(`${prod}/${key}`);
    expect(doc.sections[0]?.props.media.src).toContain('localhost'); // input untouched
  });
});

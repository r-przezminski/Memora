import { describe, expect, it } from 'vitest';
import { anchorKindFor, checkAnchor, MAX_ANCHOR_SECONDS } from './anchors.js';

describe('anchors', () => {
  it('anchor kind depends on the resource type (and PDF for files)', () => {
    expect(anchorKindFor({ resourceType: 'diagram' })).toBe('node');
    expect(anchorKindFor({ resourceType: 'video' })).toBe('time');
    expect(anchorKindFor({ resourceType: 'document' })).toBe('heading');
    expect(anchorKindFor({ resourceType: 'file', mime: 'application/pdf' })).toBe('page');
    expect(anchorKindFor({ resourceType: 'file', mime: 'image/png' })).toBeNull();
    expect(anchorKindFor({ resourceType: 'link' })).toBeNull();
  });

  it('accepts valid anchors', () => {
    expect(checkAnchor({ type: 'node', id: 'A' }, { resourceType: 'diagram' })).toEqual({
      ok: true,
      anchor: { type: 'node', id: 'A' },
    });
    expect(
      checkAnchor(
        { type: 'page', page: 3 },
        { resourceType: 'file', mime: 'application/pdf', pages: 3 },
      ),
    ).toMatchObject({ ok: true });
    expect(
      checkAnchor(
        { type: 'page', page: 300 },
        { resourceType: 'file', mime: 'application/pdf', pages: null },
      ),
    ).toMatchObject({ ok: true });
    expect(checkAnchor({ type: 'time', seconds: 0 }, { resourceType: 'video' })).toMatchObject({
      ok: true,
    });
    expect(
      checkAnchor({ type: 'heading', slug: 'cykl-krebsa' }, { resourceType: 'document' }),
    ).toMatchObject({ ok: true });
    expect(
      checkAnchor({ type: 'heading', slug: 'zażółć-2' }, { resourceType: 'document' }),
    ).toMatchObject({ ok: true });
  });

  it('rejects wrong kinds, shapes, ranges and extra fields', () => {
    const bad: [unknown, Parameters<typeof checkAnchor>[1]][] = [
      [{ type: 'page', page: 1 }, { resourceType: 'diagram' }],
      [{ type: 'node', id: 'A' }, { resourceType: 'link' }],
      [
        { type: 'page', page: 1 },
        { resourceType: 'file', mime: 'image/png' },
      ],
      [
        { type: 'page', page: 4 },
        { resourceType: 'file', mime: 'application/pdf', pages: 3 },
      ],
      [
        { type: 'page', page: 0 },
        { resourceType: 'file', mime: 'application/pdf' },
      ],
      [
        { type: 'page', page: 1.5 },
        { resourceType: 'file', mime: 'application/pdf' },
      ],
      [{ type: 'time', seconds: -1 }, { resourceType: 'video' }],
      [{ type: 'time', seconds: MAX_ANCHOR_SECONDS + 1 }, { resourceType: 'video' }],
      [{ type: 'time', seconds: '42' }, { resourceType: 'video' }],
      [{ type: 'node', id: 'A"><script>' }, { resourceType: 'diagram' }],
      [{ type: 'node', id: '' }, { resourceType: 'diagram' }],
      [{ type: 'node', id: 'A', label: 'x' }, { resourceType: 'diagram' }],
      [{ type: 'heading', slug: '../x' }, { resourceType: 'document' }],
      [['node', 'A'], { resourceType: 'diagram' }],
      [null, { resourceType: 'diagram' }],
    ];
    for (const [anchor, target] of bad)
      expect(checkAnchor(anchor, target).ok, JSON.stringify([anchor, target])).toBe(false);
  });
});

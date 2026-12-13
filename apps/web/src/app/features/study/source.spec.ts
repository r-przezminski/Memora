import {
  formatSeconds,
  pdfViewerUrl,
  readAnchor,
  sourceView,
  sourceVisible,
  type SourceResource,
} from './source';
import type { StudyCard } from './study-types';

const card = (over: Partial<StudyCard> = {}): StudyCard =>
  ({
    id: 'c',
    noteId: 'n',
    ord: 0,
    state: 'new',
    due: '2026-12-13T00:00:00Z',
    queue: 'new',
    template: 'basic',
    fields: { front: 'a', back: 'b' },
    sourceResourceId: '01a26abd-96b6-7265-ad4c-c96243d42083',
    sourceAnchor: null,
    sourceReveal: 'after_answer',
    ...over,
  }) as StudyCard;

const resource = (over: Partial<SourceResource>): SourceResource =>
  ({ type: 'document', file: null, embed: null, ...over }) as SourceResource;

describe('card source', () => {
  it('is shown only after the answer, unless the note allows it before', () => {
    expect(sourceVisible(card(), false)).toBe(false);
    expect(sourceVisible(card(), true)).toBe(true);
    expect(sourceVisible(card({ sourceReveal: 'always' }), false)).toBe(true);
    expect(sourceVisible(card({ sourceResourceId: null }), true)).toBe(false);
    expect(sourceVisible(null, true)).toBe(false);
  });

  it('reads anchors and ignores unknown shapes', () => {
    expect(readAnchor({ type: 'page', page: 3 })).toEqual({ type: 'page', page: 3 });
    expect(readAnchor({ type: 'time', seconds: 42 })).toEqual({ type: 'time', seconds: 42 });
    expect(readAnchor({ type: 'heading', slug: 'cykl-krebsa' })).toEqual({
      type: 'heading',
      slug: 'cykl-krebsa',
    });
    expect(readAnchor({ type: 'page', page: '3' })).toBeNull();
    expect(readAnchor({ type: 'other' })).toBeNull();
    expect(readAnchor(null)).toBeNull();
  });

  it('picks the panel view from the resource type and file content', () => {
    expect(sourceView(resource({ type: 'document' }))).toBe('document');
    expect(sourceView(resource({ type: 'video' }))).toBe('video');
    expect(sourceView(resource({ type: 'link' }))).toBe('link');
    expect(sourceView(resource({ type: 'diagram' }))).toBe('diagram');
    const file = (mime: string) =>
      resource({ type: 'file', file: { mime } as SourceResource['file'] });
    expect(sourceView(file('application/pdf'))).toBe('pdf');
    expect(sourceView(file('image/png'))).toBe('image');
    expect(sourceView(file('text/plain'))).toBe('file');
  });

  it('builds the PDF viewer address with the page and refuses other schemes', () => {
    expect(pdfViewerUrl('https://s3.example/b/k?X-Amz-Signature=abc', 4)).toBe(
      'https://s3.example/b/k?X-Amz-Signature=abc#page=4',
    );
    expect(pdfViewerUrl('http://localhost:9000/b/k#old', null)).toBe('http://localhost:9000/b/k');
    expect(pdfViewerUrl('javascript:alert(1)', 1)).toBeNull();
    expect(pdfViewerUrl('not a url', 1)).toBeNull();
  });

  it('formats video times', () => {
    expect(formatSeconds(42)).toBe('0:42');
    expect(formatSeconds(125)).toBe('2:05');
    expect(formatSeconds(3725)).toBe('1:02:05');
  });
});

import { playerUrl } from './embed';

describe('playerUrl', () => {
  it('accepts only trusted player URLs and adds the start time', () => {
    const yt = {
      provider: 'youtube' as const,
      embedUrl: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
      startSeconds: 42,
    };
    expect(playerUrl(yt)).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=42');
    expect(playerUrl(yt, 7)).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=7');
    expect(playerUrl({ ...yt, startSeconds: null })).toBe(
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
    );
    const vimeo = {
      provider: 'vimeo' as const,
      embedUrl: 'https://player.vimeo.com/video/76979871?h=abcdef12&dnt=1',
      startSeconds: null,
    };
    expect(playerUrl(vimeo, 90)).toBe(
      'https://player.vimeo.com/video/76979871?h=abcdef12&dnt=1#t=90s',
    );
    for (const bad of [
      'https://www.youtube.com/embed/dQw4w9WgXcQ',
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1',
      'javascript:alert(1)',
      'https://evil.example/embed/dQw4w9WgXcQ',
    ])
      expect(playerUrl({ ...yt, embedUrl: bad }), bad).toBeNull();
    expect(playerUrl({ ...vimeo, provider: 'youtube' })).toBeNull();
    expect(playerUrl(null)).toBeNull();
  });
});

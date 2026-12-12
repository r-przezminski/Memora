import { describe, expect, it } from 'vitest';
import { parseTimestamp, videoEmbed } from '../../src/library/video.js';

describe('videoEmbed', () => {
  it('recognizes YouTube URLs in all common forms (player via youtube-nocookie)', () => {
    const id = 'dQw4w9WgXcQ';
    for (const url of [
      `https://www.youtube.com/watch?v=${id}`,
      `https://youtube.com/watch?feature=share&v=${id}`,
      `https://m.youtube.com/watch?v=${id}`,
      `https://youtu.be/${id}`,
      `https://www.youtube.com/embed/${id}`,
      `https://www.youtube.com/shorts/${id}`,
      `https://www.youtube.com/live/${id}`,
      `https://www.youtube-nocookie.com/embed/${id}`,
    ])
      expect(videoEmbed(url), url).toEqual({
        provider: 'youtube',
        videoId: id,
        embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
        startSeconds: null,
      });
    expect(videoEmbed(`https://youtu.be/${id}?t=95`)?.startSeconds).toBe(95);
    expect(videoEmbed(`https://www.youtube.com/watch?v=${id}&t=1h2m3s`)?.startSeconds).toBe(3723);
  });

  it('recognizes Vimeo (public, private with hash, channels, player) with dnt=1', () => {
    expect(videoEmbed('https://vimeo.com/76979871')).toEqual({
      provider: 'vimeo',
      videoId: '76979871',
      embedUrl: 'https://player.vimeo.com/video/76979871?dnt=1',
      startSeconds: null,
    });
    expect(videoEmbed('https://vimeo.com/76979871/a1b2c3d4e5')?.embedUrl).toBe(
      'https://player.vimeo.com/video/76979871?h=a1b2c3d4e5&dnt=1',
    );
    expect(videoEmbed('https://vimeo.com/channels/staffpicks/76979871')?.videoId).toBe('76979871');
    expect(videoEmbed('https://player.vimeo.com/video/76979871?h=abcdef12')?.embedUrl).toBe(
      'https://player.vimeo.com/video/76979871?h=abcdef12&dnt=1',
    );
    expect(videoEmbed('https://vimeo.com/76979871#t=90s')?.startSeconds).toBe(90);
  });

  it('anything else is not embeddable', () => {
    for (const url of [
      'https://www.youtube.com/watch?v=short',
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ"><script>',
      'https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ',
      'https://evil.example/youtube.com/watch?v=dQw4w9WgXcQ',
      'https://www.youtube.com/@kanal',
      'https://vimeo.com/channels/staffpicks',
      'https://player.vimeo.com/video/abc',
      'https://example.com/film.mp4',
      'javascript:alert(1)',
      'nie url',
    ])
      expect(videoEmbed(url), url).toBeNull();
  });

  it('parses timestamps', () => {
    expect(parseTimestamp('90')).toBe(90);
    expect(parseTimestamp('2m')).toBe(120);
    expect(parseTimestamp('1h')).toBe(3600);
    expect(parseTimestamp('1h2m3s')).toBe(3723);
    for (const bad of ['', 'abc', '1x', 'h', null]) expect(parseTimestamp(bad)).toBeNull();
  });
});

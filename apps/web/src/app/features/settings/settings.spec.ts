import { zoneOptions } from './settings';

describe('zoneOptions', () => {
  it('always offers UTC and the current zone, without duplicates', () => {
    expect(zoneOptions('UTC', ['Europe/Warsaw'])).toEqual(['UTC', 'Europe/Warsaw']);
    expect(zoneOptions('Etc/GMT+3', ['Europe/Warsaw'])).toEqual([
      'UTC',
      'Etc/GMT+3',
      'Europe/Warsaw',
    ]);
    expect(zoneOptions('Europe/Warsaw', ['Europe/Warsaw', 'UTC'])).toEqual([
      'UTC',
      'Europe/Warsaw',
    ]);
    expect(zoneOptions(null).length).toBeGreaterThan(1);
  });
});

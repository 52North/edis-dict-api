import { BadRequestException, Logger } from '@nestjs/common';

import { StationQueryPipe } from './station-query.pipe';

const CELLE = 'b475386c-30cc-453a-b3b7-1d17ace13595';
const MARKLENDORF = '8b4f9f7c-3376-4dd8-95c1-de55b1be4dfd';
// n made-up UUIDs separated by commas
const uuids = (n: number) =>
  Array.from(
    { length: n },
    (_, i) => `00000000-0000-0000-0000-${String(i).padStart(12, '0')}`,
  ).join(',');

describe('StationQueryPipe', () => {
  const pipe = new StationQueryPipe();
  const warn = jest
    .spyOn(Logger.prototype, 'warn')
    .mockImplementation(() => undefined);

  beforeEach(() => warn.mockClear());

  it.each([
    ['no parameters', {}],
    ['a single value per parameter', { q: 'köln', land: 'Sachsen' }],
    ['a bbox', { bbox: '7,52,8,53' }],
    ['a bbox with spaces and decimals', { bbox: ' 7.5, 52 ,8.25,53' }],
    ['the whole world as bbox', { bbox: '-180,-90,180,90' }],
    ['an empty bbox', { bbox: '' }],
    ['a uuid', { uuids: CELLE }],
    ['two uuids', { uuids: `${CELLE},${MARKLENDORF}` }],
    ['uuids in upper case', { uuids: CELLE.toUpperCase() }],
    ['uuids with spaces', { uuids: ` ${CELLE} , ${MARKLENDORF}` }],
    ['the most uuids', { uuids: uuids(100) }],
    ['an empty uuids', { uuids: '' }],
    ['match=exact', { land: 'Sachsen', match: 'exact' }],
    ['match=contains', { land: 'Sachsen', match: 'contains' }],
    ['an empty match', { land: 'Sachsen', match: '' }],
    ['sort=relevance', { q: 'sachsen', sort: 'relevance' }],
    ['an empty sort', { q: 'sachsen', sort: '' }],
    ['a language', { land: 'Saxony', lang: 'en' }],
    ['an ort', { ort: 'Köln' }],
    ['a language with region', { land: 'Saxony', lang: 'de-CH' }],
    ['a language in upper case', { land: 'Saxony', lang: 'EN' }],
    ['an empty lang', { land: 'Saxony', lang: '' }],
  ])('accepts %s', (_, query) => {
    expect(pipe.transform(query)).toBe(query);
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([
    ['a repeated parameter', { q: ['a', 'b'] }],
    ['a bbox with three values', { bbox: '7,52,8' }],
    ['a bbox with five values', { bbox: '7,52,8,53,1' }],
    ['a bbox with text', { bbox: 'a,52,8,53' }],
    ['a bbox with an empty value', { bbox: '7,,8,53' }],
    ['a bbox with swapped corners', { bbox: '8,52,7,53' }],
    ['a bbox outside of the coordinate range', { bbox: '7,52,8,91' }],
    ['uuids with a name', { uuids: 'koeln' }],
    ['uuids with a short group', { uuids: CELLE.slice(0, -1) }],
    ['uuids with an empty entry', { uuids: `${CELLE},,${MARKLENDORF}` }],
    ['uuids with a comma at the end', { uuids: `${CELLE},` }],
    ['too many uuids', { uuids: uuids(101) }],
    ['a repeated uuids', { uuids: [CELLE, MARKLENDORF] }],
    ['an unknown match', { land: 'Sachsen', match: 'fuzzy' }],
    ['a match in upper case', { land: 'Sachsen', match: 'EXACT' }],
    ['a repeated match', { land: 'Sachsen', match: ['exact', 'exact'] }],
    ['an unknown sort', { q: 'sachsen', sort: 'name' }],
    ['a language name', { lang: 'english' }],
    ['a single letter as language', { lang: 'e' }],
    ['a language with underscore', { lang: 'de_CH' }],
    ['a repeated lang', { lang: ['en', 'de'] }],
    ['a repeated ort', { ort: ['Köln', 'Bonn'] }],
  ])('rejects %s', (_, query) => {
    expect(() => pipe.transform(query)).toThrow(BadRequestException);
  });

  it.each([
    [
      'the first entry that is no uuid',
      `${CELLE},koeln,bonn`,
      '"koeln" is none',
    ],
    ['an empty entry', `${CELLE},`, 'an entry is empty'],
    ['the number of uuids', uuids(101), 'at most 100 UUIDs, not 101'],
  ])('names %s in the message on uuids', (_, value, message) => {
    expect(() => pipe.transform({ uuids: value })).toThrow(message);
  });

  it('accepts and logs unknown parameters, also repeated ones', () => {
    const query = { q: 'köln', _: ['1', '2'], utm_source: 'mail' };

    expect(pipe.transform(query)).toBe(query);
    expect(warn).toHaveBeenCalledWith(
      'Ignoring unknown search parameters: _, utm_source',
    );
  });

  it('treats inherited object properties as unknown parameters', () => {
    pipe.transform({ toString: '1' });

    expect(warn).toHaveBeenCalledWith(
      'Ignoring unknown search parameters: toString',
    );
  });
});

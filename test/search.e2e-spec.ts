import { INestApplication, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SchemaObject, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { configureApp } from '../src/configure-app';
import { FacetsController } from '../src/options/facets.controller';
import { OptionsController } from '../src/options/options.controller';
import { QueryController } from '../src/query/query.controller';
import { StationStore } from '../src/stations/station-store';
import { StationsService } from '../src/stations/stations.service';
import { STATIONS } from './fixtures';

describe('Search API (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    Logger.overrideLogger(false);
    const config: Record<string, string> = {
      PEGELONLINE_BASE_URL: 'http://pegelonline',
    };
    const module = await Test.createTestingModule({
      controllers: [QueryController, OptionsController, FacetsController],
      providers: [
        StationsService,
        StationStore,
        {
          provide: ConfigService,
          useValue: {
            get: (key: string, defaultValue?: string) =>
              config[key] ?? defaultValue,
          },
        },
      ],
    }).compile();

    app = module.createNestApplication();
    configureApp(app);
    await app.init();
    app.get(StationStore)['stations'] = structuredClone(STATIONS);
  });

  afterAll(() => app.close());

  const uuids = (res: request.Response) =>
    res.body.stations.map((st: { uuid: string }) => st.uuid);

  it('searches with combined parameters', async () => {
    const res = await request(app.getHttpServer())
      .get('/search')
      .query({ gewaesser: 'Rhine', parameter: 'WT' })
      .expect(200);

    expect(uuids(res)).toEqual(['koeln']);
    expect(res.body.mqtttopics).toEqual(['edis/pegelonline/+/+/+/+/koeln/+']);
    expect(res.body.pegelonlinelinks).toHaveLength(2);
  });

  it('searches with q and bbox', async () => {
    const res = await request(app.getHttpServer())
      .get('/search')
      .query({ q: 'sachsen', bbox: '12,52,13,53' })
      .expect(200);

    expect(uuids(res)).toEqual(['genthin']);
  });

  it('returns all stations without parameters', async () => {
    const res = await request(app.getHttpServer()).get('/search').expect(200);

    expect(uuids(res)).toHaveLength(STATIONS.length);
  });

  it('compresses the response if the client accepts it', async () => {
    const res = await request(app.getHttpServer())
      .get('/search')
      .set('Accept-Encoding', 'gzip')
      .expect(200);

    expect(res.headers['content-encoding']).toBe('gzip');
    expect(uuids(res)).toHaveLength(STATIONS.length);
  });

  it('answers uncompressed if the client accepts only identity', async () => {
    const res = await request(app.getHttpServer())
      .get('/search')
      .set('Accept-Encoding', 'identity')
      .expect(200);

    expect(res.headers['content-encoding']).toBeUndefined();
    expect(uuids(res)).toHaveLength(STATIONS.length);
  });

  it('allows requests from all origins', async () => {
    const res = await request(app.getHttpServer())
      .get('/search')
      .set('Origin', 'http://client')
      .expect(200);

    expect(res.headers['access-control-allow-origin']).toBe('*');
  });

  it('ignores unknown parameters like cache busters', async () => {
    const res = await request(app.getHttpServer())
      .get('/search')
      .query({ q: 'sachsen', bbox: '12,52,13,53', _: '1729339200000' })
      .expect(200);

    expect(uuids(res)).toEqual(['genthin']);
  });

  it('searches a land exactly with match=exact', async () => {
    const res = await request(app.getHttpServer())
      .get('/search')
      .query({ land: 'Sachsen', match: 'exact' })
      .expect(200);

    expect(uuids(res)).toEqual(['dresden']);
  });

  it('sorts the hits of q by relevance with sort=relevance', async () => {
    const res = await request(app.getHttpServer())
      .get('/search')
      .query({ q: 'sachsen', sort: 'relevance' })
      .expect(200);

    // the land Sachsen exactly before Niedersachsen and Sachsen-Anhalt
    expect(uuids(res)).toEqual(['dresden', 'herbrum', 'genthin']);
  });

  it.each([
    ['an invalid bbox', 'bbox=abc', 'Parameter bbox must have the form'],
    ['a repeated parameter', 'q=a&q=b', 'Parameter q must be a single value'],
    [
      'an unknown match',
      'land=Sachsen&match=fuzzy',
      'Parameter match must be contains or exact',
    ],
    ['an unknown sort', 'q=elbe&sort=name', 'Parameter sort must be relevance'],
    [
      'uuids with a name',
      'uuids=koeln',
      'Parameter uuids must be station UUIDs',
    ],
    [
      'too many uuids',
      `uuids=${Array.from(
        { length: 101 },
        (_, i) => `00000000-0000-0000-0000-${String(i).padStart(12, '0')}`,
      ).join(',')}`,
      'Parameter uuids takes at most 100 UUIDs',
    ],
  ])('rejects %s', async (_, query, message) => {
    const res = await request(app.getHttpServer())
      .get(`/search?${query}`)
      .expect(400);

    expect(res.body.message).toContain(message);
  });

  it('lists the options of a parameter', async () => {
    const res = await request(app.getHttpServer())
      .get('/options')
      .query({ parameter: 'country' })
      .expect(200);

    expect(res.body).toEqual(['Deutschland', 'Germany']);
  });

  it('lists the options grouped with their alternatives', async () => {
    const res = await request(app.getHttpServer())
      .get('/options')
      .query({ parameter: 'kreis', grouped: 'true' })
      .expect(200);

    expect(res.body).toEqual([
      { value: 'Dresden', alternatives: [], names: {} },
      { value: 'Köln', alternatives: ['Koeln'], names: {} },
      { value: 'Landkreis Emsland', alternatives: [], names: {} },
    ]);
  });

  it('lists the grouped options in a language', async () => {
    const store = app.get(StationStore);
    const stations = store['stations'];
    const named = structuredClone(stations);
    const dresden = named.find((st) => st.uuid === 'dresden')!;
    dresden.land_alternatives = ['Saxony', 'Saksonia'];
    dresden.land_names = { en: 'Saxony', pl: 'Saksonia' };
    store['stations'] = named;

    try {
      const res = await request(app.getHttpServer())
        .get('/options')
        .query({ parameter: 'land', grouped: 'true', lang: 'en' })
        .expect(200);

      expect(res.body).toContainEqual({
        value: 'Sachsen',
        alternatives: ['Saxony'],
        names: { en: 'Saxony' },
      });
    } finally {
      store['stations'] = stations;
    }
  });

  it.each([
    ['missing', {}],
    ['unsupported', { parameter: 'unknown' }],
  ])('rejects a %s options parameter', async (_, query) => {
    await request(app.getHttpServer()).get('/options').query(query).expect(400);
  });

  it.each([
    ['an invalid', 'parameter=kreis&grouped=yes'],
    ['a repeated', 'parameter=kreis&grouped=true&grouped=true'],
  ])('rejects %s grouped parameter', async (_, query) => {
    const res = await request(app.getHttpServer())
      .get(`/options?${query}`)
      .expect(400);

    expect(res.body.message).toBe('grouped must be true or false');
  });

  it('describes the options with their parameters', () => {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );
    const schemas = document.components?.schemas as Record<
      string,
      SchemaObject
    >;

    expect(
      document.paths['/options']?.get?.parameters?.map((p) =>
        'name' in p ? p.name : undefined,
      ),
    ).toEqual(['parameter', 'grouped', 'lang']);
    expect(
      document.paths['/options']?.get?.parameters?.find(
        (p) => 'name' in p && p.name === 'lang',
      ),
    ).toMatchObject({ schema: { type: 'string' } });
    expect(Object.keys(schemas.OptionGroup.properties ?? {})).toEqual([
      'value',
      'alternatives',
      'names',
    ]);
  });

  it.each([
    ['match', ['contains', 'exact']],
    ['sort', ['relevance']],
  ])('describes the %s modes of the search', (name, modes) => {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );
    const parameter = document.paths['/search']?.get?.parameters?.find(
      (p) => 'name' in p && p.name === name,
    );

    expect(parameter).toMatchObject({
      in: 'query',
      required: false,
      schema: { enum: modes },
    });
  });

  it('describes the timeseries of a station as an array', () => {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );
    const schemas = document.components?.schemas as Record<
      string,
      SchemaObject
    >;

    expect(schemas.PegelonlineStation.properties?.timeseries).toMatchObject({
      type: 'array',
      items: { $ref: '#/components/schemas/PegelonlineTimeseries' },
    });
  });

  it('describes the fields taken from pegelonline', () => {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );
    const schemas = document.components?.schemas as Record<
      string,
      SchemaObject
    >;

    // with a description, the reference is wrapped in allOf
    expect(schemas.PegelonlineStation.properties).toMatchObject({
      water: { allOf: [{ $ref: '#/components/schemas/PegelonlineWater' }] },
      voiceServiceNumber: { type: 'string' },
      remark: { type: 'string' },
    });
    expect(schemas.PegelonlineTimeseries.properties).toMatchObject({
      gaugeZero: {
        allOf: [{ $ref: '#/components/schemas/PegelonlineGaugeZero' }],
      },
      comment: {
        allOf: [{ $ref: '#/components/schemas/PegelonlineComment' }],
      },
    });
    expect(Object.keys(schemas.PegelonlineWater.properties ?? {})).toEqual([
      'shortname',
      'longname',
    ]);
    expect(Object.keys(schemas.PegelonlineGaugeZero.properties ?? {})).toEqual([
      'unit',
      'value',
      'validFrom',
    ]);
    expect(Object.keys(schemas.PegelonlineComment.properties ?? {})).toEqual([
      'shortDescription',
      'longDescription',
    ]);
  });

  it('describes the mqtt topic of a timeseries as optional for forecasts', () => {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );
    const schemas = document.components?.schemas as Record<
      string,
      SchemaObject
    >;

    expect(schemas.PegelonlineTimeseries.required).toContain('pegelonlinelink');
    expect(schemas.PegelonlineTimeseries.required).not.toContain('mqtttopic');
    // unlike the timeseries topic, the station topic is always set
    expect(schemas.PegelonlineStation.required).toContain('mqtttopic');
  });

  it('describes the Sensor Web link of a timeseries as optional', () => {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );
    const schemas = document.components?.schemas as Record<
      string,
      SchemaObject
    >;

    expect(schemas.PegelonlineTimeseries.properties).toHaveProperty(
      'sensorweblink',
    );
    expect(schemas.PegelonlineTimeseries.required).not.toContain(
      'sensorweblink',
    );
  });

  it('describes the names by language as optional maps', () => {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );
    const schemas = document.components?.schemas as Record<
      string,
      SchemaObject
    >;

    for (const field of [
      'water',
      'country',
      'land',
      'kreis',
      'city',
      'einzugsgebiet',
    ]) {
      expect(
        schemas.PegelonlineStation.properties?.[`${field}_names`],
      ).toMatchObject({
        type: 'object',
        additionalProperties: { type: 'string' },
      });
      expect(schemas.PegelonlineStation.required).not.toContain(
        `${field}_names`,
      );
    }
  });

  it('compares the alternatives of the language with lang', async () => {
    const store = app.get(StationStore);
    const stations = store['stations'];
    const named = structuredClone(stations);
    const dresden = named.find((st) => st.uuid === 'dresden')!;
    dresden.land_alternatives = ['Saxony', 'Saksonia'];
    dresden.land_names = { en: 'Saxony', pl: 'Saksonia' };
    store['stations'] = named;
    const search = (lang: string) =>
      request(app.getHttpServer())
        .get('/search')
        .query({ land: 'Saxony', match: 'exact', lang })
        .expect(200);

    try {
      expect(uuids(await search('en'))).toEqual(['dresden']);
      expect(uuids(await search('pl'))).toEqual([]);
    } finally {
      store['stations'] = stations;
    }
  });

  it('rejects a lang of another form', async () => {
    const res = await request(app.getHttpServer())
      .get('/search')
      .query({ land: 'Saxony', lang: 'english' })
      .expect(400);

    expect(res.body.message).toBe(
      'Parameter lang must be a language like en or de-CH',
    );
  });

  it.each(['lang', 'uuids'])(
    'describes %s as optional parameter of the search',
    (name) => {
      const document = SwaggerModule.createDocument(
        app,
        new DocumentBuilder().build(),
      );

      expect(
        document.paths['/search']?.get?.parameters?.find(
          (p) => 'name' in p && p.name === name,
        ),
      ).toMatchObject({ in: 'query', required: false });
    },
  );

  it('searches and lists places', async () => {
    const search = await request(app.getHttpServer())
      .get('/search')
      .query({ ort: 'köln' })
      .expect(200);
    const facets = await request(app.getHttpServer())
      .get('/facets')
      .query({ fields: 'ort', land: 'Nordrhein-Westfalen', match: 'exact' })
      .expect(200);
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );

    expect(uuids(search)).toEqual(['koeln']);
    expect(facets.body.facets.ort.values).toEqual([
      { value: 'Köln', count: 1, alternatives: ['Koeln'], names: {} },
    ]);
    expect(
      document.paths['/search']?.get?.parameters?.find(
        (p) => 'name' in p && p.name === 'ort',
      ),
    ).toMatchObject({ in: 'query', required: false });
  });

  it('lists the values of the fields among the hits, each without its own filter', async () => {
    const res = await request(app.getHttpServer())
      .get('/facets')
      .query({ fields: 'land,kreis', land: 'Sachsen', match: 'exact' })
      .expect(200);

    expect(res.body.count).toBe(1);
    expect(
      res.body.facets.land.values.map((v: { value: string }) => v.value),
    ).toEqual([
      'Niedersachsen',
      'Nordrhein-Westfalen',
      'Sachsen',
      'Sachsen-Anhalt',
    ]);
    expect(res.body.facets.land.missing).toBe(1);
    expect(res.body.facets.kreis).toEqual({
      values: [{ value: 'Dresden', count: 1, alternatives: [], names: {} }],
      missing: 0,
    });
  });

  it.each([
    ['missing fields', {}, 'missing fields'],
    ['an unknown field', { fields: 'region' }, 'unsupported field region'],
    [
      'an invalid filter',
      { fields: 'land', match: 'fuzzy' },
      'Parameter match must be contains or exact',
    ],
  ])('rejects facets with %s', async (_, query, message) => {
    const res = await request(app.getHttpServer())
      .get('/facets')
      .query(query)
      .expect(400);

    expect(res.body.message).toBe(message);
  });

  it('describes the facets with fields and the filters of the search', () => {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );
    const parameters = document.paths['/facets']?.get?.parameters ?? [];
    const named = (name: string) =>
      parameters.find((p) => 'name' in p && p.name === name);
    const schemas = document.components?.schemas as Record<
      string,
      SchemaObject
    >;

    expect(named('fields')).toMatchObject({ in: 'query', required: true });
    for (const name of [
      'q',
      'land',
      'parameter',
      'bbox',
      'uuids',
      'match',
      'lang',
    ]) {
      expect(named(name)).toMatchObject({ in: 'query', required: false });
    }
    expect(named('sort')).toBeUndefined();
    expect(Object.keys(schemas.FacetsResponse.properties ?? {})).toEqual([
      'count',
      'facets',
    ]);
    expect(schemas.FacetsResponse.properties?.facets).toMatchObject({
      additionalProperties: { $ref: '#/components/schemas/Facet' },
    });
    expect(Object.keys(schemas.FacetValue.properties ?? {})).toEqual([
      'value',
      'alternatives',
      'names',
      'count',
    ]);
  });

  it('returns the stored Sensor Web links of the timeseries', async () => {
    const store = app.get(StationStore);
    const stations = store['stations'];
    const linked = structuredClone(stations);
    linked[0].timeseries[0].sensorweblink =
      'http://sensorweb/api/datasets/7/data.csv';
    store['stations'] = linked;

    try {
      const res = await request(app.getHttpServer())
        .get('/search')
        .query({ station: linked[0].shortname, match: 'exact' })
        .expect(200);

      expect(res.body.stations[0].timeseries[0].sensorweblink).toBe(
        'http://sensorweb/api/datasets/7/data.csv',
      );
      expect(res.body.stations[0].timeseries[1]).not.toHaveProperty(
        'sensorweblink',
      );
    } finally {
      store['stations'] = stations;
    }
  });

  it('searches the stations of uuids, also for facets', async () => {
    // the pipe takes only real UUIDs, the fixtures have short ones
    const KOELN = 'a6ee8177-107b-47dd-bcfd-30960ccc6e9c';
    const DRESDEN = '70272185-b2b3-4178-96b8-43bea330dcae';
    const REAL: Record<string, string> = { koeln: KOELN, dresden: DRESDEN };
    const store = app.get(StationStore);
    const stations = store['stations'];
    store['stations'] = structuredClone(stations).map((st) => ({
      ...st,
      uuid: REAL[st.uuid] ?? st.uuid,
    }));

    try {
      const res = await request(app.getHttpServer())
        .get('/search')
        .query({
          uuids: `${DRESDEN.toUpperCase()},${KOELN},00000000-0000-0000-0000-000000000000`,
        })
        .expect(200);

      // in stored order, the unknown UUID matches nothing
      expect(uuids(res)).toEqual([KOELN, DRESDEN]);

      const facets = await request(app.getHttpServer())
        .get('/facets')
        .query({ fields: 'land', uuids: `${KOELN},${DRESDEN}` })
        .expect(200);

      expect(facets.body.count).toBe(2);
      expect(
        facets.body.facets.land.values.map((v: { value: string }) => v.value),
      ).toEqual(['Nordrhein-Westfalen', 'Sachsen']);
    } finally {
      store['stations'] = stations;
    }
  });
});

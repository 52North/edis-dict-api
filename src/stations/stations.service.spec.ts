import { ConfigService } from '@nestjs/config';

import { createStation, STATIONS } from '../../test/fixtures';
import { StationQuery } from '../query/station-query';
import { StationStore } from './station-store';
import { StationsService } from './stations.service';
import { PegelonlineStation } from './station.model';

describe('StationsService', () => {
  let service: StationsService;

  beforeEach(() => {
    const config: Record<string, string> = {
      PEGELONLINE_BASE_URL: 'http://pegelonline',
    };
    service = new StationsService(
      { getAll: () => STATIONS } as unknown as StationStore,
      {
        get: (key: string, defaultValue?: string) =>
          config[key] ?? defaultValue,
      } as ConfigService,
    );
  });

  const search = (query: StationQuery) =>
    service.getStations(query).map((st) => st.uuid);

  it.each<[string, StationQuery, string[]]>([
    [
      'no parameter',
      {},
      ['koeln', 'herbrum', 'genthin', 'dresden', 'rossdorf'],
    ],
    ['station', { station: 'köln' }, ['koeln']],
    ['station without coordinates', { station: 'roßdorf' }, ['rossdorf']],
    ['number', { number: '2730010' }, ['koeln']],
    ['number by part of the number', { number: '2730' }, []],
    ['gewaesser by short name', { gewaesser: 'rhein' }, ['koeln']],
    ['gewaesser by synonym', { gewaesser: 'Rhine' }, ['koeln']],
    [
      'gewaesser by whole long name',
      { gewaesser: 'dortmund-ems-kanal' },
      ['herbrum'],
    ],
    ['gewaesser by part of the long name', { gewaesser: 'Dortmund' }, []],
    [
      'gewaesser without canals named after it',
      { gewaesser: 'Elbe' },
      ['dresden'],
    ],
    [
      'gewaesser including stations without coordinates',
      { gewaesser: 'elbe-havel-kanal' },
      ['genthin', 'rossdorf'],
    ],
    ['land', { land: 'sachsen' }, ['herbrum', 'genthin', 'dresden']],
    ['kreis by alternative', { kreis: 'koeln' }, ['koeln']],
    ['ort by part of the name', { ort: 'kö' }, ['koeln']],
    ['ort by alternative', { ort: 'koeln' }, ['koeln']],
    ['ort exactly', { ort: 'KÖLN', match: 'exact' }, ['koeln']],
    ['ort exactly, not by part', { ort: 'kö', match: 'exact' }, []],
    // Roßdorf has no coordinates and therefore no ort
    ['ort without a station lacking it', { ort: 'rossdorf' }, []],
    ['country by alternative', { country: 'germany' }, ['koeln']],
    ['agency', { agency: 'dresden' }, ['dresden']],
    ['einzugsgebiet', { einzugsgebiet: 'rhein' }, ['koeln']],
    ['parameter by short name', { parameter: 'WT' }, ['koeln', 'dresden']],
    [
      'parameter by long name',
      { parameter: 'wassertemperatur' },
      ['koeln', 'dresden'],
    ],
    ['parameter by part of the name', { parameter: 'wasser' }, []],
    [
      'parameter by long name without ROHDATEN',
      { parameter: 'fliessgeschwindigkeit' },
      ['herbrum'],
    ],
    [
      'parameter by whole long name',
      { parameter: 'FLIESSGESCHWINDIGKEIT_ROHDATEN' },
      ['herbrum'],
    ],
    [
      'parameter with space instead of underscore',
      { parameter: 'Fliessgeschwindigkeit Rohdaten' },
      ['herbrum'],
    ],
    ['parameter with ß', { parameter: 'Fließgeschwindigkeit' }, ['herbrum']],
    ['parameter by ROHDATEN only', { parameter: 'rohdaten' }, []],
    ['forecast by short name', { parameter: 'WV' }, ['dresden']],
    [
      'forecast by long name',
      { parameter: 'wasserstandvorhersage' },
      ['dresden'],
    ],
    ['bbox', { bbox: '6,50,8,54' }, ['koeln', 'herbrum']],
    [
      'bbox without stations lacking coordinates',
      { gewaesser: 'elbe-havel-kanal', bbox: '12,52,13,53' },
      ['genthin'],
    ],
    ['q', { q: 'rhein' }, ['koeln']],
    ['q in timeseries', { q: 'wassertemperatur' }, ['koeln', 'dresden']],
    [
      'q in a long name with underscores',
      { q: 'fliessgeschwindigkeit rohdaten' },
      ['herbrum'],
    ],
    ['q in alternatives', { q: 'germany' }, ['koeln']],
    [
      'q in the long name of the water',
      { q: 'havel' },
      ['genthin', 'rossdorf'],
    ],
    ['q in kreis', { q: 'emsland' }, ['herbrum']],
    ['q in number', { q: '2730010' }, ['koeln']],
    ['q in part of the number', { q: '5010' }, ['dresden']],
    ['q and land', { q: 'wassertemperatur', land: 'sachsen' }, ['dresden']],
    ['q and bbox', { q: 'sachsen', bbox: '12,52,13,53' }, ['genthin']],
    ['land exactly', { land: 'sachsen', match: 'exact' }, ['dresden']],
    [
      'land by part with match=contains',
      { land: 'sachsen', match: 'contains' },
      ['herbrum', 'genthin', 'dresden'],
    ],
    [
      'kreis exactly by alternative',
      { kreis: 'KOELN', match: 'exact' },
      ['koeln'],
    ],
    ['kreis exactly, not by part', { kreis: 'emsland', match: 'exact' }, []],
    ['station exactly', { station: 'köln', match: 'exact' }, ['koeln']],
    ['station exactly, not by part', { station: 'kö', match: 'exact' }, []],
    [
      'gewaesser exactly by alternative',
      { gewaesser: 'rhine', match: 'exact' },
      ['koeln'],
    ],
    [
      'gewaesser exactly, not by part',
      { gewaesser: 'rhei', match: 'exact' },
      [],
    ],
    ['agency exactly, not by part', { agency: 'standort', match: 'exact' }, []],
    [
      'country exactly by alternative',
      { country: 'germany', match: 'exact' },
      ['koeln'],
    ],
    [
      'einzugsgebiet exactly',
      { einzugsgebiet: 'rhein', match: 'exact' },
      ['koeln'],
    ],
    [
      'q by part also with match=exact',
      { q: 'sachsen', match: 'exact' },
      ['herbrum', 'genthin', 'dresden'],
    ],
    ['uuids', { uuids: 'koeln,dresden' }, ['koeln', 'dresden']],
    ['uuids in upper case', { uuids: 'KOELN' }, ['koeln']],
    ['uuids with spaces', { uuids: ' koeln , dresden ' }, ['koeln', 'dresden']],
    ['uuids, not by part', { uuids: 'koel' }, []],
    ['unknown uuids', { uuids: 'bonn,kaub' }, []],
    ['uuids with an unknown one', { uuids: 'bonn,dresden' }, ['dresden']],
    [
      'uuids and gewaesser',
      { uuids: 'koeln,genthin,rossdorf', gewaesser: 'ehk' },
      ['genthin', 'rossdorf'],
    ],
    [
      'uuids alike with match=exact',
      { uuids: 'koeln,dresden', match: 'exact' },
      ['koeln', 'dresden'],
    ],
    ['uuids in stored order', { uuids: 'dresden,koeln' }, ['koeln', 'dresden']],
  ])('filters by %s', (_, query, expected) => {
    expect(search(query)).toEqual(expected);
  });

  it.each<[string, StationQuery, string[]]>([
    [
      'the exact water before parts of it',
      { q: 'elbe', sort: 'relevance' },
      ['dresden', 'genthin', 'rossdorf'],
    ],
    [
      'the exact land before parts of it',
      { q: 'sachsen', sort: 'relevance' },
      ['dresden', 'herbrum', 'genthin'],
    ],
    ['nothing without sort', { q: 'elbe' }, ['genthin', 'dresden', 'rossdorf']],
    [
      'nothing without q',
      { land: 'sachsen', sort: 'relevance' },
      ['herbrum', 'genthin', 'dresden'],
    ],
  ])('sorts by relevance: %s', (_, query, expected) => {
    expect(search(query)).toEqual(expected);
  });

  describe('lang', () => {
    // names as the harvest stores them, Koeln and SN without language
    const LANG_STATIONS: PegelonlineStation[] = [
      createStation({
        uuid: 'koeln',
        land: 'Nordrhein-Westfalen',
        city: 'Köln',
        city_alternatives: ['Koeln', 'Cologne', 'Keulen'],
        city_names: { en: 'Cologne', nl: 'Keulen' },
      }),
      createStation({
        uuid: 'dresden',
        land: 'Sachsen',
        land_alternatives: ['SN', 'Saxony', 'Saksonia'],
        land_names: { en: 'Saxony', pl: 'Saksonia' },
        water: { shortname: 'ELBE', longname: 'ELBE' },
        water_alternatives: ['Elb', 'Elbe river'],
        water_names: { en: 'Elbe river' },
      }),
    ];

    const searchIn = (query: StationQuery) => {
      const langService = new StationsService(
        { getAll: () => LANG_STATIONS } as unknown as StationStore,
        { get: () => 'http://pegelonline' } as unknown as ConfigService,
      );
      return langService.getStations(query).map((st) => st.uuid);
    };

    it.each<[string, StationQuery, string[]]>([
      ['a name of the language', { land: 'Saxony', lang: 'en' }, ['dresden']],
      ['no name of another language', { land: 'Saksonia', lang: 'en' }, []],
      ['all languages without lang', { land: 'Saksonia' }, ['dresden']],
      [
        'the German value in any language',
        { land: 'Sachsen', lang: 'en' },
        ['dresden'],
      ],
      [
        'an alternative without language',
        { land: 'SN', lang: 'pl' },
        ['dresden'],
      ],
      [
        'a water by its name of the language',
        { gewaesser: 'Elbe river', lang: 'en' },
        ['dresden'],
      ],
      [
        'no water by a name of another language',
        { gewaesser: 'Elbe river', lang: 'de' },
        [],
      ],
      ['q in the language', { q: 'Cologne', lang: 'en' }, ['koeln']],
      ['ort in the language', { ort: 'Cologne', lang: 'en' }, ['koeln']],
      ['no ort in another language', { ort: 'Cologne', lang: 'nl' }, []],
      ['q not in another language', { q: 'Cologne', lang: 'nl' }, []],
      [
        'q by an alternative without language',
        { q: 'Koeln', lang: 'nl' },
        ['koeln'],
      ],
      [
        'with exact match',
        { land: 'saxony', lang: 'en', match: 'exact' },
        ['dresden'],
      ],
      ['everything with lang alone', { lang: 'en' }, ['koeln', 'dresden']],
    ])('finds %s', (_, query, expected) => {
      expect(searchIn(query)).toEqual(expected);
    });
  });

  it('adds mqtt topics and pegelonline links to the response', () => {
    const response = service.prepareResponse([STATIONS[0]]);

    expect(response.mqtttopics).toEqual(['edis/pegelonline/+/+/+/+/koeln/+']);
    expect(response.pegelonlinelinks).toEqual([
      'http://pegelonline/stations/koeln/W/measurements.json',
      'http://pegelonline/stations/koeln/WT/measurements.json',
    ]);
    expect(response.stations[0].timeseries[1].mqtttopic).toBe(
      'edis/pegelonline/+/+/+/+/koeln/WT',
    );
  });

  it('adds a pegelonline link but no mqtt topic to forecasts', () => {
    const dresden = STATIONS.filter((st) => st.uuid === 'dresden');

    const response = service.prepareResponse(dresden);

    expect(response.pegelonlinelinks).toContain(
      'http://pegelonline/stations/dresden/WV/measurements.json',
    );
    expect(response.stations[0].timeseries[2].shortname).toBe('WV');
    expect(response.stations[0].timeseries[2]).not.toHaveProperty('mqtttopic');
  });

  it('passes the stored Sensor Web link of a timeseries on', () => {
    const koeln = structuredClone(STATIONS[0]);
    koeln.timeseries[0].sensorweblink = 'http://sensorweb/datasets/7/data.csv';

    const response = service.prepareResponse([koeln]);

    expect(response.stations[0].timeseries[0].sensorweblink).toBe(
      'http://sensorweb/datasets/7/data.csv',
    );
    expect(response.stations[0].timeseries[1]).not.toHaveProperty(
      'sensorweblink',
    );
  });
});

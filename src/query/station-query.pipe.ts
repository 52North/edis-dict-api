import {
  BadRequestException,
  Injectable,
  Logger,
  PipeTransform,
} from '@nestjs/common';

import {
  LANGUAGE_TAG,
  MATCH_MODES,
  MAX_UUIDS,
  parseBbox,
  SORT_MODES,
  splitUuids,
  StationQuery,
  UUID,
} from './station-query';

// a record, so the compiler reports parameters added to StationQuery but missing here
const PARAMETERS: Record<keyof StationQuery, true> = {
  station: true,
  number: true,
  gewaesser: true,
  agency: true,
  land: true,
  country: true,
  einzugsgebiet: true,
  kreis: true,
  ort: true,
  parameter: true,
  bbox: true,
  uuids: true,
  q: true,
  match: true,
  sort: true,
  lang: true,
};
const PARAMETER_NAMES = new Set(Object.keys(PARAMETERS));

/**
 * Checks the parameters of /search before the filters run. Repeated parameters,
 * invalid bboxes, uuids with an entry that is no UUID or with more than
 * MAX_UUIDS entries, unknown match or sort modes and languages of another form
 * than e.g. en or de-CH are rejected with 400, unknown parameters are only
 * logged and passed on, the filters ignore them.
 */
@Injectable()
export class StationQueryPipe implements PipeTransform<
  Record<string, unknown>,
  StationQuery
> {
  private readonly logger = new Logger(StationQueryPipe.name);

  transform(query: Record<string, unknown>): StationQuery {
    const unknown = Object.keys(query).filter(
      (key) => !PARAMETER_NAMES.has(key),
    );
    // unknown parameters (e.g. cache busters or typos) are ignored, but logged to see if clients send them
    if (unknown.length) {
      this.logger.warn(
        `Ignoring unknown search parameters: ${unknown.join(', ')}`,
      );
    }
    for (const key of PARAMETER_NAMES) {
      // repeated parameters arrive as arrays, which the filters cannot handle
      if (key in query && typeof query[key] !== 'string') {
        throw new BadRequestException(
          `Parameter ${key} must be a single value`,
        );
      }
    }
    if (query.bbox && !parseBbox(query.bbox as string)) {
      throw new BadRequestException(
        'Parameter bbox must have the form minLon,minLat,maxLon,maxLat with valid coordinates, e.g. 7,52,8,53',
      );
    }
    // an empty uuids is not set, like an empty bbox
    if (query.uuids) {
      this.checkUuids(query.uuids as string);
    }
    // an empty match is not set, like an empty bbox
    if (query.match && !MATCH_MODES.includes(query.match as string)) {
      throw new BadRequestException(
        'Parameter match must be contains or exact',
      );
    }
    if (query.sort && !SORT_MODES.includes(query.sort as string)) {
      throw new BadRequestException('Parameter sort must be relevance');
    }
    // an empty lang is not set, like an empty match
    if (query.lang && !LANGUAGE_TAG.test(query.lang as string)) {
      throw new BadRequestException(
        'Parameter lang must be a language like en or de-CH',
      );
    }
    return query as StationQuery;
  }

  // names the first wrong entry, so a client (or a model) can fix its list
  private checkUuids(uuids: string): void {
    const entries = splitUuids(uuids);
    const invalid = entries.find((uuid) => !UUID.test(uuid));
    if (invalid !== undefined) {
      const problem = invalid ? `"${invalid}" is none` : 'an entry is empty';
      throw new BadRequestException(
        `Parameter uuids must be station UUIDs separated by commas, e.g. b475386c-30cc-453a-b3b7-1d17ace13595,8b4f9f7c-3376-4dd8-95c1-de55b1be4dfd; ${problem}`,
      );
    }
    if (entries.length > MAX_UUIDS) {
      throw new BadRequestException(
        `Parameter uuids takes at most ${MAX_UUIDS} UUIDs, not ${entries.length}`,
      );
    }
  }
}

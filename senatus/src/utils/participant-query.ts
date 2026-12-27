import { errors } from '@strapi/utils';
import type { RequestContext, StrapiInstance } from './types';

/**
 * What a participant may ask for. Filters and sorts are allowlisted per endpoint, because a filter on a protected
 * field reveals its value even when the field is never returned ("does a hidden output start with 4?").
 * `populate` and `fields` are ignored: every endpoint returns a fixed shape, see participant-view.ts.
 */
type Filters = Record<string, unknown>;

const OPERATORS = new Set([
  '$eq',
  '$ne',
  '$in',
  '$notIn',
  '$startsWith',
  '$contains',
  '$containsi',
  '$lt',
  '$lte',
  '$gt',
  '$gte',
]);
const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;

const isScalar = (value: unknown) => ['string', 'number', 'boolean'].includes(typeof value);

const isRecord = (value: unknown): value is Filters =>
  !!value && typeof value === 'object' && !Array.isArray(value);

/** Lists with many entries reach us as { 0: ..., 1: ... } instead of an array. */
const toList = (value: unknown): unknown[] | null => {
  if (Array.isArray(value)) return value;
  if (isRecord(value) && Object.keys(value).every((key) => /^\d+$/.test(key))) {
    return Object.values(value);
  }
  return null;
};

const parseOperand = (operator: string, value: unknown) => {
  const list = toList(value);
  if (operator === '$in' || operator === '$notIn') {
    const entries = list ?? [value];
    if (entries.every(isScalar)) return entries;
  } else if (isScalar(value)) {
    return value;
  }
  throw new errors.ValidationError(`Invalid value for ${operator}`);
};

export const parseFilters = (raw: unknown, allowed: readonly string[], path = ''): Filters => {
  if (raw === undefined || raw === null) return {};
  if (!isRecord(raw)) throw new errors.ValidationError('Invalid filters');

  const parsed: Filters = {};
  for (const [key, value] of Object.entries(raw)) {
    if (key === '$and') {
      const conditions = toList(value);
      if (!conditions) throw new errors.ValidationError('Invalid filters');
      parsed.$and = conditions.map((condition) => parseFilters(condition, allowed, path));
      continue;
    }

    if (key.startsWith('$')) {
      if (!allowed.includes(path) || !OPERATORS.has(key)) {
        throw new errors.ValidationError(`Filter ${path || key} is not allowed`);
      }
      parsed[key] = parseOperand(key, value);
      continue;
    }

    const next = path ? `${path}.${key}` : key;
    if (isScalar(value)) {
      if (allowed.includes(next)) parsed[key] = value;
      else if (allowed.includes(`${next}.documentId`)) parsed[key] = { documentId: value };
      else throw new errors.ValidationError(`Filter ${next} is not allowed`);
      continue;
    }

    if (!allowed.some((entry) => entry === next || entry.startsWith(`${next}.`))) {
      throw new errors.ValidationError(`Filter ${next} is not allowed`);
    }
    parsed[key] = parseFilters(value, allowed, next);
  }
  return parsed;
};

const parseSort = (raw: unknown, allowed: readonly string[], fallback: string) => {
  const entries = (toList(raw) ?? (raw === undefined ? [] : [raw])).flatMap((entry) =>
    String(entry).split(','),
  );
  if (entries.length === 0) return [fallback];
  return entries.map((entry) => {
    const [field, direction = 'asc'] = entry.trim().split(':');
    if (!allowed.includes(field) || !['asc', 'desc'].includes(direction.toLowerCase())) {
      throw new errors.ValidationError(`Sort ${entry} is not allowed`);
    }
    return `${field}:${direction.toLowerCase()}`;
  });
};

const positiveInt = (value: unknown, fallback: number) => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

type PageOptions = {
  /** Client filters that are allowed, as dotted paths. */
  filterable: readonly string[];
  sortable: readonly string[];
  defaultSort: string;
  /** Server-side restriction. Applied in the database, so pages and totals only count what the user may see. */
  scope: Filters;
  populate?: Record<string, unknown>;
};

/** One page of published documents, restricted to `scope`. Rows are raw: map them through participant-view. */
export const findParticipantPage = async (
  strapi: StrapiInstance,
  ctx: RequestContext,
  uid: string,
  options: PageOptions,
) => {
  const query = ctx.query as Record<string, unknown>;
  const requested = isRecord(query.pagination) ? query.pagination : {};
  const page = positiveInt(requested.page, 1);
  const pageSize = Math.min(positiveInt(requested.pageSize, DEFAULT_PAGE_SIZE), MAX_PAGE_SIZE);
  const filters = { $and: [parseFilters(query.filters, options.filterable), options.scope] };
  const sort = parseSort(query.sort, options.sortable, options.defaultSort);

  const documents = strapi.documents(uid as 'api::event.event');
  const [rows, total] = await Promise.all([
    documents.findMany({
      filters,
      sort,
      populate: options.populate,
      start: (page - 1) * pageSize,
      limit: pageSize,
      status: 'published',
    } as any),
    documents.count({ filters, status: 'published' } as any),
  ]);

  return {
    rows: rows as any[],
    meta: { pagination: { page, pageSize, pageCount: Math.ceil(total / pageSize), total } },
  };
};

type UnknownRecord = Record<string, unknown>;

const isObject = (value: unknown): value is UnknownRecord =>
  typeof value === 'object' && value !== null;

/** Merge a Strapi `{ id, attributes }` entity into a flat object. */
const flatten = (entity: UnknownRecord): unknown => {
  if (!entity.attributes) {
    return entity;
  }
  const attributes = isObject(entity.attributes) ? entity.attributes : {};
  return { id: entity.id, ...attributes };
};

/** Recursively flatten Strapi v4-style `{ data: { id, attributes } }` responses. */
export const flattenObj = (input: unknown): unknown => {
  if (Array.isArray(input)) {
    return input.map(flattenObj);
  }

  if (!isObject(input)) {
    return input;
  }

  let current: unknown;
  if (Array.isArray(input.data)) {
    current = [...(input.data as unknown[])];
  } else if (isObject(input.data)) {
    current = flatten({ ...input.data });
  } else if (input.data === null) {
    current = null;
  } else {
    current = flatten(input);
  }

  if (!isObject(current) && !Array.isArray(current)) {
    return current;
  }

  const target = current as UnknownRecord;
  for (const key of Object.keys(target)) {
    target[key] = flattenObj(target[key]);
  }
  return target;
};

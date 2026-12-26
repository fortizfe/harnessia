import type { Published } from '@harnessia/core';
import { asFields, asText } from './readJson';

const SHORT = /^(?:([\w-]+(?:\.[\w-]+)+)\/)?(\w[\w.-]*\/[\w.-]+)(?:\/([^#\s]+))?$/;
const URL_OR_SSH = /^(https:\/\/|ssh:\/\/|[\w.-]+@[\w.-]+:)\S+$/;

/**
 * What a dependency of an `apm.yml` points to. Its commit may be a branch, a tag or a range.
 * Undefined for the forms that are not known, such as a folder or a marketplace.
 */
export function readReference(dependency: unknown): Published | undefined {
  const fields = asFields(dependency);
  const [place = '', ...rest] = (asText(dependency) ?? asText(fields.git) ?? '').split(
    '#',
  );
  const commit = rest.join('#') || asText(fields.ref);
  if (commit && !/^[\w.@/+^~<>=*-]+$/.test(commit)) return undefined;
  const more = { ...(commit && { commit }) };
  const inside = asText(fields.path) ?? '';
  if (URL_OR_SSH.test(place)) return { url: place, path: inside, ...more };
  const [, host = 'github.com', name, path = inside] = SHORT.exec(place) ?? [];
  return name ? { url: `https://${host}/${name}`, path, ...more } : undefined;
}

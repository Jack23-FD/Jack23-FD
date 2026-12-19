import fs from 'node:fs/promises';
import path from 'node:path';
import { validateGitHubPayloadSchema } from './github-schema.mjs';

export function validateGitHubData(data) {
  return validateGitHubPayloadSchema(data);
}

/**
 * Safely writes validated GitHub data to cachePath.
 * If validation fails, any existing valid cache file is preserved untouched.
 */
export async function writeValidatedCache(cachePath, newData) {
  const result = validateGitHubData(newData);
  if (!result.valid) {
    throw new Error(`Refusing to overwrite cache; validation failed: ${result.errors.join('; ')}`);
  }

  const absPath = path.resolve(cachePath);
  await fs.mkdir(path.dirname(absPath), { recursive: true });
  const tempPath = `${absPath}.tmp`;
  await fs.writeFile(tempPath, `${JSON.stringify(newData, null, 2)}\n`, 'utf8');
  await fs.rename(tempPath, absPath);
  return absPath;
}

/**
 * Reads and validates an existing GitHub data cache file.
 */
export async function loadValidatedCache(cachePath) {
  const absPath = path.resolve(cachePath);
  const raw = await fs.readFile(absPath, 'utf8');
  const parsed = JSON.parse(raw);
  const result = validateGitHubData(parsed);
  if (!result.valid) {
    throw new Error(`Cached GitHub data at ${cachePath} is invalid: ${result.errors.join('; ')}`);
  }
  return parsed;
}

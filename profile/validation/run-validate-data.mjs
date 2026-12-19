import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadValidatedCache } from './data-validator.mjs';

export async function runValidateData(configPath = 'profile/config.json') {
  const config = JSON.parse(await fs.readFile(path.resolve(configPath), 'utf8'));
  const cachePath = config.github?.cachePath || 'profile/data/github.json';
  const data = await loadValidatedCache(cachePath);
  return {
    cachePath,
    data
  };
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isDirectRun) {
  runValidateData()
    .then(({ cachePath, data }) => {
      console.log(`GitHub Data Validation PASSED (${cachePath}):`);
      console.log(`  - Username: ${data.profile.username}`);
      console.log(`  - FetchedAt: ${data.metadata.fetchedAt}`);
      console.log(`  - Repositories: ${data.repositories.length}`);
      console.log(`  - Calendar days: ${data.contributions.calendar.length}`);
      console.log(`  - Languages: ${data.languages.length}`);
    })
    .catch((err) => {
      console.error(`GitHub Data Validation FAILED: ${err.message}`);
      process.exit(1);
    });
}

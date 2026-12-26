import { readdirSync, statSync } from 'node:fs';
import { resolve, join } from 'node:path';

const MAX_BYTES = 1024 * 1024 * 1024;

function directorySize(directory) {
  let total = 0;
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) total += directorySize(path);
    else if (entry.isFile()) total += statSync(path).size;
  }
  return total;
}

function mib(bytes) {
  return `${(bytes / 1024 / 1024).toFixed(2)} MiB`;
}

const root = resolve(process.cwd());
const apkCandidates = [
  'android/app/build/outputs/apk/debug/app-debug.apk',
  'android/app/build/outputs/apk/release/app-release.apk',
];

const existingApks = apkCandidates
  .map((relative) => resolve(root, relative))
  .filter((absolute) => {
    try {
      return statSync(absolute).isFile();
    } catch {
      return false;
    }
  });

if (existingApks.length === 0) {
  const webBundle = resolve(root, 'dist');
  let total = 0;
  try {
    total = directorySize(webBundle);
  } catch {
    console.log('Release size check: production web bundle is missing. Run npm run build first.');
    process.exit(1);
  }
  if (total > MAX_BYTES) {
    console.error(`Web bundle exceeds 1 GB limit: ${mib(total)}`);
    process.exit(1);
  }
  console.log(`Release size check: web bundle is ${mib(total)} (limit: 1024 MiB).`);
  process.exit(0);
}

for (const apk of existingApks) {
  const bytes = statSync(apk).size;
  if (bytes > MAX_BYTES) {
    console.error(`APK exceeds 1 GB limit: ${apk} is ${mib(bytes)}`);
    process.exit(1);
  }
  console.log(`Release size check: ${apk} is ${mib(bytes)} (limit: 1024 MiB).`);
}

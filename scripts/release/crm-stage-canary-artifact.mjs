import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { stageCanaryReleaseManifest } from './crm-stage-canary-contract.mjs';

export const STAGE_CANARY_RELEASE_FILENAME = 'huddleway-crm-release.json';

const ANDROID_ADMIN_PACKAGE = 'com.sportsweb.sportswebAdmin';
const ANDROID_ADMIN_PLAY_SHA256 =
  '2A:37:30:F2:A1:93:9C:E1:F1:7A:0D:16:3D:19:2F:BC:C2:CC:B3:06:0E:3E:32:C2:CF:DE:60:20:C8:98:AA:A3';

export async function writeStageCanaryAssetLinks(outputDirectory) {
  const path = join(resolve(outputDirectory), '.well-known', 'assetlinks.json');
  const statements = JSON.parse(await readFile(path, 'utf8'));
  const adminTargets = statements.filter(({ target, relation }) =>
    target?.namespace === 'android_app' &&
    target.package_name === ANDROID_ADMIN_PACKAGE &&
    relation?.includes('delegate_permission/common.handle_all_urls')
  ).map(({ target }) => target);
  if (adminTargets.length !== 1 || !Array.isArray(adminTargets[0].sha256_cert_fingerprints)) {
    throw new Error('Expected one Android Admin App Links statement with signing fingerprints.');
  }
  const fingerprints = adminTargets[0].sha256_cert_fingerprints;
  if (fingerprints.some((fingerprint) => fingerprint.toUpperCase() === ANDROID_ADMIN_PLAY_SHA256)) {
    return;
  }
  fingerprints.push(ANDROID_ADMIN_PLAY_SHA256);
  await writeFile(path, `${JSON.stringify(statements, null, 2)}\n`);
}

export async function writeStageCanaryReleaseManifest(outputDirectory, environment) {
  const target = resolve(outputDirectory);
  const manifest = stageCanaryReleaseManifest(environment);
  await mkdir(target, { recursive: true });
  const path = join(target, STAGE_CANARY_RELEASE_FILENAME);
  await writeFile(path, `${JSON.stringify(manifest, null, 2)}\n`);
  return { manifest, path };
}

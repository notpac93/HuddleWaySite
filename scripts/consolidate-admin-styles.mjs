import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Keep lazy feature styles split, but deliver the initial Admin cascade in one
// cacheable request. The bundle stays beside its source files so font/image URLs
// retain their meaning. Other routes still use the original shared stylesheets.
export async function consolidateAdminStyles(directory) {
  const page = join(directory, 'admin/index.html');
  const html = await readFile(page, 'utf8');
  const stylesheetLink = /<link rel="stylesheet" href="(\/_astro\/[^"/]+\.css)">/g;
  const links = [...html.matchAll(stylesheetLink)];
  const entryUrl = html.match(/component-url="(\/_astro\/CrmApp\.[^"/]+\.js)"/)?.[1];
  const entry = entryUrl ? await readFile(join(directory, entryUrl.slice(1)), 'utf8') : '';
  // Vite waits for these feature stylesheets before mounting their lazy views.
  // Leave them out of the startup cascade when the dynamic import names the asset.
  const deferred = new Set(links
    .map((link) => link[1])
    .filter((url) => /\/(?:LiveScoresWorkspace|CommunicationsManager|EventScheduler|FinancialOperationsWorkspace|RosterManager|MyAppStudio|CreateRegistrationForm)\.[^/]+\.css$/.test(url)
      && entry.includes(JSON.stringify(url.slice(1)))));
  const startupLinks = links.filter((link) => !deferred.has(link[1]));
  if (startupLinks.length < 2) {
    if (deferred.size) await writeFile(page, html.replace(stylesheetLink, (link, url) => deferred.has(url) ? '' : link));
    return;
  }
  const css = (await Promise.all(startupLinks.map((link) =>
    readFile(join(directory, link[1].slice(1)), 'utf8')))).join('\n');
  const hash = createHash('sha256').update(css).digest('hex').slice(0, 16);
  const href = `/_astro/admin-initial.${hash}.css`;
  await writeFile(join(directory, href.slice(1)), css);
  let first = true;
  const updated = html.replace(stylesheetLink, (_, url) => {
    if (deferred.has(url) || !first) return '';
    first = false;
    return `<link rel="stylesheet" href="${href}">`;
  });
  await writeFile(page, updated);
}

export default function adminStyles() {
  return {
    name: 'admin-initial-styles',
    hooks: {
      'astro:build:done': ({ dir }) => consolidateAdminStyles(fileURLToPath(dir)),
    },
  };
}

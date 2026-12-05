// Copies the (unmodified) static landing page into /public so Next.js/Vercel can serve it at "/".
// The root files remain the source of truth; the copies in /public are git-ignored.
import { copyFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const files = ['index.html', 'landing.css', 'script.js', 'tailwind-config.js'];
mkdirSync(join(root, 'public'), { recursive: true });
for (const f of files) {
  if (existsSync(join(root, f))) copyFileSync(join(root, f), join(root, 'public', f));
}
console.log(`[sync-static] copied ${files.length} static frontend files to /public`);

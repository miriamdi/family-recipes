// Vite plugin: after the build, writes one small page per recipe, dist/r/<recipe id>/index.html.
// WhatsApp doesn't see what comes after the # in an address, so all "#/recipe/..." links look like the home page to it.
// These pages carry the recipe's name and photo for the preview, and send visitors on to the recipe itself.
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { withTextImages, previewImageOf } from '../src/lib/media.js';
import { splitTitleEmoji } from '../src/lib/emojiUtils.js';

const SITE_NAME = 'בלוג מתכונים דיסין';
const UUID = /^[0-9a-f-]{36}$/i;
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function sharePageHtml({ recipe, image, base }) {
  const title = esc(splitTitleEmoji(recipe.title).name);
  const target = esc(`${base}#/recipe/${recipe.id}?s=wa`); // s=wa: counted as opened from WhatsApp
  return `<!doctype html>
<html lang="he" dir="rtl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex">
<title>${title}</title>
<meta property="og:type" content="article">
<meta property="og:site_name" content="${esc(SITE_NAME)}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${esc(recipe.description || SITE_NAME)}">
<meta property="og:image" content="${esc(image)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/png" href="${esc(base)}favicon.png">
<script>location.replace("${target}")</script>
</head>
<body><a href="${target}">${title}</a></body>
</html>
`;
}

async function fetchTable(env, query) {
  const res = await fetch(`${env.VITE_SUPABASE_URL}/rest/v1/${query}`, {
    headers: { apikey: env.VITE_SUPABASE_ANON_KEY, authorization: `Bearer ${env.VITE_SUPABASE_ANON_KEY}` }
  });
  // Stop the build: publishing without these pages would break links that were already shared
  if (!res.ok) throw new Error(`Share pages: the database answered ${res.status} for ${query.split('?')[0]}`);
  return res.json();
}

export default function sharePages() {
  let config;
  return {
    name: 'share-pages',
    apply: 'build',
    configResolved(c) { config = c; },
    async closeBundle() {
      const { env, base } = config;
      if (!env.VITE_SUPABASE_URL || !env.VITE_SUPABASE_ANON_KEY) {
        config.logger.warn('Share pages skipped: Supabase is not configured');
        return;
      }
      const [recipes, photos] = await Promise.all([
        fetchTable(env, 'recipes?select=id,title,description,steps'),
        fetchTable(env, 'recipe_images?select=recipe_id,image_url')
      ]);
      // Recipes without a photo show the logo; previews need its full address
      const owner = process.env.GITHUB_REPOSITORY_OWNER;
      const logo = `${owner ? `https://${owner.toLowerCase()}.github.io` : ''}${base}logo.png`;
      for (const recipe of recipes) {
        if (!UUID.test(recipe.id)) continue;
        const images = withTextImages(photos.filter(p => p.recipe_id === recipe.id), recipe.steps);
        const image = previewImageOf(images, recipe.id)?.image_url || logo;
        const dir = path.resolve(config.root, config.build.outDir, 'r', recipe.id);
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, 'index.html'), sharePageHtml({ recipe, image, base }));
      }
      config.logger.info(`Share pages: ${recipes.length}`);
    }
  };
}

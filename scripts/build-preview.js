'use strict';

/**
 * Builds preview.html: the overlay's interface as one self-contained web
 * page running on sample data, for looking at the crow and the windows in a
 * browser (or on a phone) without the game.
 *
 *   node scripts/build-preview.js            writes preview.html
 *   node scripts/build-preview.js out.html   writes somewhere else
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const R = path.join(ROOT, 'src', 'renderer');
const read = (...parts) => fs.readFileSync(path.join(R, ...parts), 'utf8');

// The preview is one file, so the fonts the stylesheet points at travel inside it.
const inlineFonts = (text) => text.replace(/url\("?\.\.\/fonts\/([A-Za-z0-9-]+\.woff2)"?\)/g, (_, name) => `url(data:font/woff2;base64,${fs.readFileSync(path.join(R, 'fonts', name)).toString('base64')})`);
const css = inlineFonts([read('css', 'overlay.css'), read('css', 'preview.css')].join('\n'));
const scripts = [
  ...[
    'dom.js',
    'demo-fixtures.js',
    'demo.js',
    'bridge.js',
    'layout.js',
    'theme.js',
    'crow-sprite.js',
    'crow.js',
    'icons.js',
    'panels.js',
    'terms.js',
    'controls.js',
    'panel-coach.js',
    'gear-slim.js',
    'panel-gear.js',
    'panel-settings.js',
    'panel-start.js',
    'panel-pob.js',
    'app.js',
    'demo-world.js',
  ].map((name) => `/* ${name} */\n${read('js', name)}`),
];

const safe = (code) => code.replace(/<\/(script)/gi, '<\\/$1');

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Rook overlay preview</title>
<style>
${css}
</style>
</head>
<body class="is-preview">
<div id="stage"></div>
<script>
${safe(scripts.join('\n\n'))}
</script>
</body>
</html>
`;

const out = path.resolve(process.argv[2] || path.join(ROOT, 'preview.html'));
fs.writeFileSync(out, html);
console.log(`wrote ${out} (${Math.round(html.length / 1024)} KB)`);

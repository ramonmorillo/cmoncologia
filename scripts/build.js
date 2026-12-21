import { cp, mkdir, rm } from 'node:fs/promises';

await rm('dist', { recursive: true, force: true });
await mkdir('dist/src', { recursive: true });
for (const file of ['index.html', 'PRIVACY.md', 'LEGAL_NOTICE.md']) await cp(file, `dist/${file}`);
for (const file of ['clinical.js', 'extractor.js', 'extractor-adapter.js', 'assessment-state.js', 'assessment.js', 'storage.js', 'app.js', 'styles.css', 'cmo-visual.css']) await cp(`src/${file}`, `dist/src/${file}`);
await cp('src/cmo-ds', 'dist/src/cmo-ds', { recursive: true });
console.log('Build estático generado en dist/ (base /cmoncologia/).');

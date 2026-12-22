import {build} from 'esbuild'
import {mkdir, writeFile, copyFile} from 'node:fs/promises'

await mkdir('dist/assets', {recursive:true})
const bundle = await build({
  entryPoints: ['client/main.jsx'], bundle:true, splitting:true,
  format:'esm', target:['es2022'], outdir:'dist/assets', minify:true, metafile:true,
  entryNames:'[name]-[hash]', chunkNames:'chunk-[hash]', assetNames:'[name]-[hash]',
  loader:{'.woff2':'file'}, define:{'process.env.NODE_ENV':'"production"', DEMO_CLIENT:JSON.stringify(process.argv.includes('--demo'))},
  legalComments:'eof', logLevel:'info'
})
const main = Object.entries(bundle.metafile.outputs).find(([,v])=>v.entryPoint==='client/main.jsx')
const asset = p => p.replace(/^dist/, '')
await copyFile('client/aurex.png','dist/aurex.png')
await copyFile('client/mark.svg','dist/mark.svg')
await writeFile('dist/index.html', `<!doctype html>
<html lang="en-IN"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex,nofollow,noarchive">
<meta name="theme-color" content="#144c91">
<meta name="referrer" content="no-referrer">
<title>Aurex HRM · Aurex Biotech</title>
<link rel="icon" type="image/svg+xml" href="/mark.svg">
<link rel="stylesheet" href="${asset(main[1].cssBundle)}">
<script type="module" src="${asset(main[0])}"></script>
</head><body><div id="root"><noscript>Enable JavaScript to sign in to Aurex HRM.</noscript></div></body></html>`)


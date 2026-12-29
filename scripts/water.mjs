// Packs the matches server and its rules into one file for Cloudflare: dist/water/worker.js
import { build } from 'esbuild'
await build({ entryPoints: ['live/water.js'], outfile: 'dist/water/worker.js', bundle: true, format: 'esm', target: 'es2022', external: ['cloudflare:workers'], logLevel: 'info' })

// Builds the practice game as plain files in dist/play, for hosting without Next.js or accounts.
import { build } from 'esbuild'
import { cp, mkdir, writeFile } from 'node:fs/promises'

const out = 'dist/play'
const empty = ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'LIVE_URL', 'WATER_URL', 'GOOGLE_SIGN_IN', 'OFFLINE', 'GAME_FILES'].map((k) => [`process.env.NEXT_PUBLIC_${k}`, '""'])
await mkdir(out, { recursive: true })
await build({
  entryPoints: ['src/game/standalone.tsx'],
  outfile: `${out}/game.js`,
  bundle: true,
  minify: true,
  jsx: 'automatic',
  loader: { '.woff2': 'dataurl' },
  define: { 'process.env.NODE_ENV': '"production"', ...Object.fromEntries(empty) },
  logLevel: 'info',
})
await cp('public/game', out, { recursive: true })
await writeFile(
  `${out}/index.html`,
  `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
<title>People of CMRTC campus game</title>
<meta name="claude:search" content="A realistic 3D campus game. The player picks a character and walks the CMR Technical Campus, with a day that passes in 15 minutes. They do chores, play cricket, basketball and badminton, lift weights, study, buy food and paint on walls to earn points and levels. Single-player practice version of an open-world college game.">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow+Semi+Condensed:wght@500;600;700&display=swap">
<meta name="description" content="Walk a realistic 3D version of the CMR Technical Campus, do chores, play cricket, basketball and badminton, and train in the gym.">
<link rel="stylesheet" href="./game.css">
<style>html, body { margin: 0; height: 100%; background: #141b19; }</style>
</head>
<body>
<div id="root"></div>
<script src="./game.js"></script>
</body>
</html>
`,
)

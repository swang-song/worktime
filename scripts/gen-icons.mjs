// One-off: rasterize the master SVG into the PNGs the PWA/iOS need.
// Run: node scripts/gen-icons.mjs
import sharp from 'sharp'
import { writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const pub = join(dirname(fileURLToPath(import.meta.url)), '..', 'public')
mkdirSync(pub, { recursive: true })

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#1B5E20"/>
  <circle cx="256" cy="256" r="150" fill="none" stroke="#ffffff" stroke-width="24"/>
  <line x1="256" y1="256" x2="256" y2="164" stroke="#ffffff" stroke-width="24" stroke-linecap="round"/>
  <line x1="256" y1="256" x2="322" y2="288" stroke="#ffffff" stroke-width="24" stroke-linecap="round"/>
  <circle cx="256" cy="256" r="18" fill="#ffffff"/>
</svg>`

writeFileSync(join(pub, 'favicon.svg'), svg)

const targets = [
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  ['apple-touch-icon.png', 180],
]

for (const [name, size] of targets) {
  await sharp(Buffer.from(svg)).resize(size, size).png().toFile(join(pub, name))
  console.log('wrote', name, size)
}

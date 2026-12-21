import { build } from 'esbuild'
import { gzipSync } from 'fflate'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
const web = process.argv.includes('--web')
const out = web ? 'dist/web' : 'dist'
await mkdir(out, { recursive: true })
const read = (path) => readFile(path, 'utf8')

// Fetch once at build time. Only verified files can enter the offline HTML,
// including when the build uses a pre-populated cache on a disconnected host.
const cache = process.env.LENSPATH_POSE_CACHE || 'node_modules/.cache/lenspath'
await mkdir(cache, { recursive: true })
async function pinned(name, digest, urls) {
  const path = join(cache, name)
  const valid = (data) => createHash('sha256').update(data).digest('hex') === digest
  const cached = await readFile(path).catch(() => null)
  if (cached && valid(cached)) return cached
  let failure
  for (const url of urls) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(45000) })
      if (!response.ok) throw Error('HTTP ' + response.status)
      const data = Buffer.from(await response.arrayBuffer())
      if (!valid(data)) throw Error('SHA-256 mismatch')
      await writeFile(path, data)
      return data
    } catch (error) {
      failure = error
    }
  }
  throw Error('Could not verify ' + name + '. Place a verified copy in ' + cache, { cause: failure })
}

const modelPath = 'pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'
const modelURL = 'https://storage.googleapis.com/mediapipe-models/' + modelPath
const runtime = 'node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.'
const [model, notice, loader, wasm] = await Promise.all([
  pinned('pose_landmarker_lite.task', '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a', [
    modelURL,
    'https://mediapipe-models.storage.googleapis.com/' + modelPath,
  ]),
  pinned('mediapipe-0.10.21-LICENSE', '8707eef0533987efc5b155d64761eeb6e20793f50b9bd1a68dad1cf4719d0ed8', [
    'https://raw.githubusercontent.com/google-ai-edge/mediapipe/v0.10.21/LICENSE',
    'https://cdn.jsdelivr.net/gh/google-ai-edge/mediapipe@v0.10.21/LICENSE',
  ]),
  readFile(runtime + 'js'),
  readFile(runtime + 'wasm'),
])
const poseAssets = (
  await Promise.all(
    Object.entries({ model, loader, wasm }).map(async ([name, data]) => {
      if (web) {
        const zipped = gzipSync(data, { level: 6, mtime: 0 })
        const hash = createHash('sha256').update(zipped).digest('hex')
        const file = 'capture-' + name + '-' + hash.slice(0, 12) + '.bin'
        await writeFile(join(out, file), zipped)
        return `<script type="application/octet-stream" id="pose-${name}" data-file="${file}" data-sha="${hash}"></script>`
      }
      const payload = Buffer.from(gzipSync(data, { level: 6, mtime: 0 })).toString('base64')
      return '<script type="application/octet-stream" id="pose-' + name + '">' + payload + '</script>'
    }),
  )
).join('\n')
const icons = {}
const names = (
  'folder chevron-down arrow-back-up arrow-forward-up scissors magnet typography file-export upload minus ' +
  'download sparkles wand player-skip-back player-play player-skip-forward player-pause grid-3x3 maximize minimize ' +
  'camera plus trash copy chevron-left chevron-right movie zoom-in zoom-out rotate-360 arrows-horizontal ' +
  'arrow-bar-to-up focus-2 refresh adjustments-horizontal moon sun sunset x ' +
  'file-text file-import file-zip photo device-floppy pencil restore repeat help-circle ' +
  'arrow-up-right square letter-t brand-github search menu-2 photo-edit stack-2 ' +
  'aspect-ratio cube focus-centered layout-grid keyframe route video text-caption file-code map-pin user-plus aperture cut script palette brush wand stars color-filter wave-sine movie command folders history volume volume-off columns-3 arrows-exchange binoculars layout-cards book home chevron-down dots'
).split(' ')
for (const name of names) {
  let svg = await read('node_modules/@tabler/icons/icons/outline/' + name + '.svg')
  icons[name] = svg.replace('<svg', '<svg aria-hidden="true" focusable="false"').replace(/\s+/g, ' ')
}
// Six blades cut around the same hexagonal gate in the site and both editors.
icons.aperture = '<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 0 40 40" fill="currentColor">'+Array.from({length:6},(_,i)=>'<path transform="rotate('+i*60+' 20 20)" d="M5.1 9.93A18 18 0 0 1 18.74 2.04L25.35 14.05L19.72 12Z"/>').join('')+'</svg>'
async function media(file, type) {
  const data = await readFile('src/' + file)
  if (!web) return 'data:' + type + ';base64,' + data.toString('base64')
  await writeFile(join(out, file), data)
  return './' + file + '?v=' + createHash('sha256').update(data).digest('hex').slice(0, 10)
}
const gallery = {}
gallery.alpine = await media('alpine.webp', 'image/webp')
gallery.kits = await media('cover-tools.webp', 'image/webp')
for (const id of [
  'glacier',
  'city',
  'villa',
  'orbital',
  'desert',
  'studio',
  'silver',
  'multi',
  'arc',
  'rain',
  'tide',
]) {
  gallery[id] = await media('cover-' + id + '.webp', 'image/webp')
}
// esbuild inlines string defines at every use. Share each film through the gallery object.
gallery.reel = await media('showreel.mp4', 'video/mp4')
gallery.arcFilm = await media('arc.mp4', 'video/mp4')
const { outputFiles } = await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  write: false,
  minify: true,
  target: 'es2022',
  define: {
    WEB_BUILD: JSON.stringify(web),
    RELEASE_LINKS: JSON.stringify(web && process.argv.includes('--downloads')),
    ICONS: JSON.stringify(icons),
    GALLERY: JSON.stringify(gallery),
  },
  legalComments: 'inline',
})
const licenses = await Promise.all(
  ['three', '@tabler/icons', 'fflate', 'mp4-muxer', 'webm-muxer', 'colorthief', 'cropperjs', 'sortablejs', 'wavesurfer.js', 'mediabunny'].map(
    async (dep) => dep + '\n' + (await read('node_modules/' + dep + '/LICENSE')),
  ),
)
licenses.push(
  'Mediabunny 1.66.8 · unmodified source available at https://registry.npmjs.org/mediabunny/-/mediabunny-1.66.8.tgz',
  'JSON5 2.2.3\n' + await read('node_modules/json5/LICENSE.md'),
  'OpenCut Classic · timeline ruler and zoom adapted to 24 fps\n' + await read('docs/OpenCut-LICENSE.txt'),
  'MediaPipe Tasks Vision 0.10.21 (bundled and minified), Google LLC\n' +
    'Pose Landmarker Lite float16 v1, Google MediaPipe\n' +
    modelURL +
    '\n' +
    notice.toString('utf8'),
)
const style = (await Promise.all([
  read('node_modules/cropperjs/dist/cropper.min.css'),
  ...['style', 'studio', 'home', 'theater', 'finder', 'photomove', 'musiccut', 'shotwall', 'lab', 'editor', 'workspaceLook','panelsLook'].map((s) => read('src/' + s + '.css')),
])).join('\n')
const hero = await media('cover-crossing.webp', 'image/webp')
const html = (await read('src/index.html'))
  .replace('<!--brand-->', () => 'data:image/svg+xml,' + encodeURIComponent(icons.aperture.replace('currentColor', '#fff').replace('><path','><rect width="40" height="40" rx="10" fill="#121318"/><path')))
  .replace('<!--hero-->', () => hero)
  .replace('<!--preload-->', () => (web ? hero : ''))
  .replace('<link rel="preload" as="image" href="" fetchpriority="high">', '')
  .replace('<!--style-->', () => '<style>' + style + '</style>')
  .replace(
    '<!--bundle-->',
    () => poseAssets + '\n<script>' + outputFiles[0].text.replaceAll('</script', '<\\/script') + '</script>',
  )
const artifact = html + '\n<!--\n' + licenses.join('\n') + '\n-->\n'
await writeFile(join(out, 'index.html'), artifact)
console.log('Built', out + '/index.html', Buffer.byteLength(artifact), 'bytes')

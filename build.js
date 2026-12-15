import { build } from 'esbuild'
import { gzipSync } from 'fflate'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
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
const poseAssets = Object.entries({ model, loader, wasm })
  .map(([name, data]) => {
    const payload = Buffer.from(gzipSync(data, { level: 6, mtime: 0 })).toString('base64')
    return '<script type="application/octet-stream" id="pose-' + name + '">' + payload + '</script>'
  })
  .join('\n')
const icons = {}
const names = (
  'folder chevron-down arrow-back-up arrow-forward-up ' +
  'download sparkles wand player-skip-back player-play player-skip-forward player-pause grid-3x3 maximize minimize ' +
  'camera plus trash copy chevron-left chevron-right movie zoom-in zoom-out rotate-360 arrows-horizontal ' +
  'arrow-bar-to-up focus-2 refresh adjustments-horizontal moon sun sunset x ' +
  'file-text file-import file-zip photo device-floppy pencil restore repeat help-circle ' +
  'aspect-ratio cube focus-centered layout-grid keyframe route video text-caption file-code map-pin user-plus'
).split(' ')
for (const name of names) {
  let svg = await read('node_modules/@tabler/icons/icons/outline/' + name + '.svg')
  icons[name] = svg.replace('<svg', '<svg aria-hidden="true" focusable="false"').replace(/\s+/g, ' ')
}
const { outputFiles } = await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  write: false,
  minify: true,
  target: 'es2022',
  define: { ICONS: JSON.stringify(icons) },
  legalComments: 'inline',
})
const licenses = await Promise.all(
  ['three', '@tabler/icons', 'fflate', 'mp4-muxer', 'webm-muxer'].map(
    async (dep) => dep + '\n' + (await read('node_modules/' + dep + '/LICENSE')),
  ),
)
licenses.push(
  'MediaPipe Tasks Vision 0.10.21 (bundled and minified), Google LLC\n' +
    'Pose Landmarker Lite float16 v1, Google MediaPipe\n' +
    modelURL +
    '\n' +
    notice.toString('utf8'),
)
const style = await read('src/style.css')
const html = (await read('src/index.html'))
  .replace('<!--style-->', () => '<style>' + style + '</style>')
  .replace(
    '<!--bundle-->',
    () => poseAssets + '\n<script>' + outputFiles[0].text.replaceAll('</script', '<\\/script') + '</script>',
  )
const artifact = html + '\n<!--\n' + licenses.join('\n') + '\n-->\n'
await mkdir('dist', { recursive: true })
await writeFile('dist/index.html', artifact)
console.log('Built self-contained dist/index.html', Buffer.byteLength(artifact), 'bytes')

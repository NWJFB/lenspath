import { build } from 'esbuild'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
const read = (path) => readFile(path, 'utf8')
const icons = {}
const names = (
  'folder chevron-down arrow-back-up arrow-forward-up ' +
  'download sparkles wand player-skip-back player-play player-skip-forward player-pause grid-3x3 maximize minimize ' +
  'camera plus trash copy chevron-left chevron-right movie zoom-in zoom-out rotate-360 arrows-horizontal ' +
  'arrow-bar-to-up focus-2 refresh adjustments-horizontal moon sun sunset x ' +
  'file-text file-import file-zip photo device-floppy pencil restore repeat help-circle ' +
  'aspect-ratio'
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
  ['three', '@tabler/icons', 'fflate'].map(
    async (dep) => dep + '\n' + (await read('node_modules/' + dep + '/LICENSE')),
  ),
)
const style = await read('src/style.css')
const html = (await read('src/index.html'))
  .replace('<!--style-->', () => '<style>' + style + '</style>')
  .replace(
    '<!--bundle-->',
    () => '<script>' + outputFiles[0].text.replaceAll('</script', '<\\/script') + '</script>',
  )
const artifact = html + '\n<!--\n' + licenses.join('\n') + '\n-->\n'
await mkdir('dist', { recursive: true })
await writeFile('dist/index.html', artifact)
console.log('Built self-contained dist/index.html', Buffer.byteLength(artifact), 'bytes')

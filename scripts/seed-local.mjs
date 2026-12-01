// 本地初始化：应用 D1 迁移 + 如果存在 seed/templates/，把本地示例/模板素材上传到本地 R2（templates/<文件名>）
// 用法：npm run seed:local   （与 vite dev / wrangler dev 共享 .wrangler/state）
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const bucket = readFileSync('wrangler.jsonc', 'utf8').match(/"bucket_name":\s*"([^"]+)"/)?.[1]
if (!bucket) throw new Error('wrangler.jsonc 中找不到 r2_buckets[].bucket_name')

const wrangler = (args) => execFileSync('npx', ['wrangler', ...args], { stdio: 'inherit', shell: process.platform === 'win32' })

wrangler(['d1', 'migrations', 'apply', 'DB', '--local'])

const dir = join('seed', 'templates')
const TYPES = {
  '.mp4': 'video/mp4',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
}
if (existsSync(dir)) {
  for (const file of readdirSync(dir)) {
    const ext = file.slice(file.lastIndexOf('.')).toLowerCase()
    const type = TYPES[ext]
    if (!type) continue
    wrangler(['r2', 'object', 'put', `${bucket}/templates/${file}`, '--file', join(dir, file), '--content-type', type, '--local'])
  }
}

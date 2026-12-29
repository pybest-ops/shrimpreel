#!/usr/bin/env node
// 新工具站脚手架：在复制出来的新项目里运行，一次改好 site.ts / wrangler.jsonc / package.json 里与站点相关的字段，
// 支持按 --modality image|audio|video 初始化多模态配置，再列出必须人工完成的清单。默认只打印计划，加 --write 才写文件。
//
//   node scripts/new-site.mjs --keyword "Denoisa" --domain denoisa.com --modality audio
//   node scripts/new-site.mjs --keyword "Separate Vocals" --domain separate-vocals.com --modality audio --write
//   node scripts/new-site.mjs --keyword "ClearFrame" --domain clearframe.ai --modality image --write
//
// 可选：--modality（image | audio | video，默认 image）--brand（默认 "<keyword> AI"）--logo（默认首字母）
//       --slug（默认 keyword 的 kebab-case）--name（Worker 与 D1/R2/Queue 前缀，默认 slug）
//       --email（默认 support@<domain>）--platform（默认不变）--date（默认今天）
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { site } from '../src/config/site.ts'

const args = process.argv.slice(2)
const arg = (name, fallback) => {
  const index = args.indexOf(`--${name}`)
  return index >= 0 && args[index + 1] && !args[index + 1].startsWith('--') ? args[index + 1] : fallback
}
const write = args.includes('--write')

const keyword = arg('keyword')?.trim()
const domain = arg('domain')
  ?.trim()
  .replace(/^https?:\/\//, '')
  .replace(/\/.*$/, '')
  .toLowerCase()
const modality = (arg('modality', 'image') ?? 'image').trim().toLowerCase()

if (!keyword || !domain) {
  console.error('用法：node scripts/new-site.mjs --keyword "Denoisa" --domain denoisa.com [--modality image|audio|video] [--write]')
  process.exit(1)
}
if (!['image', 'audio', 'video'].includes(modality)) {
  throw new Error(`--modality 仅支持 image、audio、video，收到：${modality}`)
}
if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) throw new Error(`--domain 不像正式域名：${domain}`)

const kebab = (value) =>
  value
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
const slug = arg('slug', kebab(keyword))
if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) throw new Error(`slug 只能是小写字母、数字和短横线：${slug}（中文关键词请用 --slug 指定）`)
const name = arg('name', slug)
const brand = arg('brand', `${keyword} AI`)
const logo = arg(
  'logo',
  keyword
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase(),
)
const email = arg('email', `support@${domain}`)
const platform = arg('platform', site.trendPlatform)
const date = arg('date', new Date().toISOString().slice(0, 10))
if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`--date 需为 YYYY-MM-DD：${date}`)
const extraKeywords = (arg('keywords', '') ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)

const modalityDefaults = {
  image: {
    keywords: [`${keyword} AI`, `AI image tool`, `${keyword} online`],
    articles: { trend: `${slug}-guide`, howTo: `how-to-use-${slug}` },
    heroLayout: 'split',
    outputKind: 'image',
    inputKind: 'image',
    estimateUnit: 'image',
    consentCheckbox: false,
    phoneUpload: true,
  },
  audio: {
    keywords: [`${keyword} AI`, `AI audio tool`, `${keyword} online`],
    articles: { trend: `${slug}-audio-guide`, howTo: `how-to-use-${slug}` },
    heroLayout: 'split',
    outputKind: 'audio',
    inputKind: 'audio',
    estimateUnit: 'minute',
    consentCheckbox: false,
    phoneUpload: false,
  },
  video: {
    keywords: [`${keyword} AI`, `${keyword} video`, `${keyword} trend`],
    articles: { trend: `${slug}-ai-trend`, howTo: `how-to-make-${slug}-ai-video` },
    heroLayout: 'split',
    outputKind: 'video',
    inputKind: 'image',
    estimateUnit: 'video',
    consentCheckbox: true,
    phoneUpload: true,
  },
}[modality]

const secondaryKeywords = [...new Set([...modalityDefaults.keywords, ...extraKeywords])]
const templateId = `${slug}-v1`
const articles = modalityDefaults.articles

const q = (value) => `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
const changes = []

// 每条替换必须恰好命中一次，模板结构变了就直接报错，而不是悄悄漏改
function replaceOnce(source, file, label, pattern, replacement) {
  const matches = source.match(new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`))
  if (!matches || matches.length !== 1) throw new Error(`${file}: "${label}" 应命中 1 处，实际 ${matches?.length ?? 0} 处`)
  const next = source.replace(pattern, replacement)
  if (next !== source) changes.push(`${file}  ${label}`)
  return next
}

// ---------- src/config/site.ts ----------
const siteFile = 'src/config/site.ts'
let siteSrc = readFileSync(siteFile, 'utf8')
const topLevel = { keyword, brandName: brand, logoMark: logo, logoImage: arg('logo') ? '' : site.logoImage, domain, supportEmail: email, trendPlatform: platform }
for (const [key, value] of Object.entries(topLevel)) {
  siteSrc = replaceOnce(siteSrc, siteFile, `${key} = ${value}`, new RegExp(`(\\n  ${key}: )'(?:[^'\\\\]|\\\\.)*'`), `$1${q(value)}`)
}
// 按模态更新 site.tool 与 site.features 关键字段
siteSrc = replaceOnce(siteSrc, siteFile, `tool.heroLayout = ${modalityDefaults.heroLayout}`, /(\n    heroLayout: )'[^']*'/, `$1${q(modalityDefaults.heroLayout)}`)
siteSrc = replaceOnce(siteSrc, siteFile, `tool.outputKind = ${modalityDefaults.outputKind}`, /(\n    outputKind: )'[^']*'/, `$1${q(modalityDefaults.outputKind)}`)
siteSrc = replaceOnce(siteSrc, siteFile, `tool.input.kind = ${modalityDefaults.inputKind}`, /(\n      kind: )'[^']*'( as MediaKind \| 'none')/, `$1${q(modalityDefaults.inputKind)}$2`)
siteSrc = replaceOnce(siteSrc, siteFile, `tool.pricingEstimate.unit = ${modalityDefaults.estimateUnit}`, /(\n      unit: )'[^']*'/, `$1${q(modalityDefaults.estimateUnit)}`)
siteSrc = replaceOnce(
  siteSrc,
  siteFile,
  `features.consentCheckbox = ${modalityDefaults.consentCheckbox}`,
  /(\n    consentCheckbox: )(true|false)/,
  `$1${modalityDefaults.consentCheckbox}`,
)
siteSrc = replaceOnce(
  siteSrc,
  siteFile,
  `features.phoneUpload = ${modalityDefaults.phoneUpload}`,
  /(\n    phoneUpload: )(true|false)/,
  `$1${modalityDefaults.phoneUpload}`,
)

// 视频风格 id 同步更新（仅视频站强依赖，但保持站点内 id 干净一致）
const oldTemplateId = site.styles[0].id
if (oldTemplateId !== templateId) {
  const count = siteSrc.split(oldTemplateId).length - 1
  if (count >= 2) {
    siteSrc = siteSrc.split(oldTemplateId).join(templateId)
    changes.push(`${siteFile}  styles[0].id 与 ${count - 1} 处关联引用 → ${templateId}`)
  }
}
// 视频站的落地页预选风格，避免继承图片站的放大模式。
if (modality === 'video') {
  siteSrc = siteSrc.replace(/(landing: true, )modeId: '[^']*'/g, `$1style: ${q(templateId)}`)
  changes.push(`${siteFile}  视频落地页绑定风格 ${templateId}`)
}
// 新站的页面日期不能沿用母模板的更新日期。
siteSrc = siteSrc.replace(/pageUpdatedAt: \{[^}]*\}/, (block) => block.replace(/'\d{4}-\d{2}-\d{2}'/g, q(date)))
for (const [key, articleSlug] of Object.entries(articles)) {
  siteSrc = replaceOnce(siteSrc, siteFile, `articles[${key}].slug = ${articleSlug}`, new RegExp(`(\\{ key: '${key}', slug: )'[^']*'`), `$1${q(articleSlug)}`)
}
// 文章日期与站点日期一起重置（新站的文章从上线日算起）
let articleDates = 0
siteSrc = siteSrc.replace(/(\{ key: '\w+', slug: '[^']*', publishedAt: )'[^']*'(, updatedAt: )'[^']*'/g, (_, a, b) => {
  articleDates++
  return `${a}${q(date)}${b}${q(date)}`
})
if (articleDates !== site.articles.length) throw new Error(`${siteFile}: 文章日期应命中 ${site.articles.length} 处，实际 ${articleDates} 处`)
changes.push(`${siteFile}  ${articleDates} 篇文章的 publishedAt/updatedAt = ${date}`)
const extraArticles = site.articles.filter((a) => !(a.key in articles)).map((a) => a.key)
siteSrc = replaceOnce(
  siteSrc,
  siteFile,
  `seo.secondaryKeywords = ${secondaryKeywords.join(' / ')}`,
  /(\n    secondaryKeywords: )\[[^\]]*\]/,
  `$1[${secondaryKeywords.map(q).join(', ')}]`,
)
for (const key of ['publishedAt', 'updatedAt']) {
  siteSrc = replaceOnce(siteSrc, siteFile, `seo.${key} = ${date}`, new RegExp(`(\\n    ${key}: )'[^']*'`), `$1${q(date)}`)
}
for (const key of ['googleVerification', 'bingVerification', 'indexNowKey', 'ga4Id', 'cfBeaconToken', 'umamiWebsiteId', 'clarityId']) {
  siteSrc = replaceOnce(siteSrc, siteFile, `${key} 清空`, new RegExp(`(\\n    ${key}: )'[^']*'`), `$1''`)
}
siteSrc = replaceOnce(siteSrc, siteFile, 'seo.sameAs 清空', /(\n    sameAs: )\[[^\]]*\]/, '$1[]')

// ---------- wrangler.jsonc ----------
const wranglerFile = 'wrangler.jsonc'
let wrangler = readFileSync(wranglerFile, 'utf8')
const oldName = wrangler.match(/\n  "name": "([^"]+)"/)?.[1]
if (!oldName) throw new Error(`${wranglerFile}: 找不到顶层 name`)
if (oldName !== name) {
  const count = wrangler.split(`"${oldName}`).length - 1
  wrangler = wrangler.split(`"${oldName}"`).join(`"${name}"`).split(`"${oldName}-`).join(`"${name}-`)
  changes.push(`${wranglerFile}  ${count} 处资源名 ${oldName} → ${name}`)
}
wrangler = wrangler.replace(/("database_id": )"(?!0{8}-)[^"]+"/, (_, p) => {
  changes.push(`${wranglerFile}  database_id 重置为占位值`)
  return `${p}"00000000-0000-0000-0000-000000000000"`
})
wrangler = wrangler.replace(/("binding": "KV", "id": )"(?!0{32})[^"]+"/, (_, p) => {
  changes.push(`${wranglerFile}  KV id 重置为占位值`)
  return `${p}"00000000000000000000000000000000"`
})
const base = 1000 + (parseInt(createHash('sha256').update(name).digest('hex').slice(0, 8), 16) % 8000) * 10
let limiter = 0
const beforeLimiters = wrangler
wrangler = wrangler.replace(/"namespace_id": "\d+"/g, () => `"namespace_id": "${base + ++limiter}"`)
if (wrangler !== beforeLimiters) changes.push(`${wranglerFile}  ${limiter} 个 ratelimit namespace_id → ${base + 1}–${base + limiter}`)
wrangler = replaceOnce(wrangler, wranglerFile, `EMAIL_FROM = noreply@${domain}`, /("EMAIL_FROM": )"[^"]*"/, `$1"noreply@${domain}"`)
const stagingFile = 'wrangler.staging.jsonc'
const removeStaging = existsSync(stagingFile)
if (removeStaging) changes.push(`${stagingFile}  删除（模板自身的预发配置）`)

// ---------- package.json ----------
const pkgFile = 'package.json'
let pkg = readFileSync(pkgFile, 'utf8')
pkg = replaceOnce(pkg, pkgFile, `name = ${name}`, /(\n  "name": )"[^"]*"/, `$1"${name}"`)

// ---------- 输出 ----------
console.log(`新站：${brand}（模态 ${modality}，关键词 "${keyword}"）→ https://${domain}\n`)
console.log(changes.length ? changes.map((c) => `  · ${c}`).join('\n') : '  （没有需要修改的字段）')
if (write) {
  writeFileSync(siteFile, siteSrc)
  writeFileSync(wranglerFile, wrangler)
  writeFileSync(pkgFile, pkg)
  if (removeStaging) rmSync(stagingFile)
  console.log('\n已写入。')
} else {
  console.log('\n仅预览，加 --write 写入。')
}

const oldKeyword = site.keyword
const hardcoded = []
if (oldKeyword !== keyword) {
  for (const file of ['src/content/en.ts', 'src/content/zh.ts', 'src/content/guides.ts']) {
    readFileSync(file, 'utf8')
      .split('\n')
      .forEach((line, i) => {
        if (line.includes(oldKeyword)) hardcoded.push(`${file}:${i + 1}`)
      })
  }
}

const modalityNotes =
  modality === 'audio'
    ? `2. 配置音频输入与对比样例（src/config/site.ts）：
   - 把 site.tool.input.contentTypes 改为 ['audio/mpeg', 'audio/wav', 'audio/mp4', 'audio/flac', 'audio/ogg']，maxBytes 调至 50MB，配 maxDurationSeconds，imageConstraints 设为 null。
   - 把 site.tool.modes 的 billing 设为 per_minute 或 fixed；分轨类站点（如 separate-vocals）在 outputs 里列多轨（vocals / instrumental）。
   - 把 site.tool.samples 改为 kind: 'audio'，替换 public/demo/* 为自有音频前后对比文件，同时替换 public/og.png 与 public/favicon.svg。
3. 接入真实推理接口（src/tool/provider.ts）：
   - 在 src/tool/provider.ts 实现 createToolProvider（对接 Replicate / fal / 自建 GPU 服务，完成后返回 outputs 数组），wrangler.jsonc 设 "VIDEO_PROVIDER": "tool"，保留图片审核默认值（纯音频文件不送审）。`
    : modality === 'image'
      ? `2. 配置图片模式与对比样例（src/config/site.ts）：
   - 按产品调整 site.tool.modes（如去背景 / 2x / 4x 放大）与计费积分；去背景站点在 sample 里加 checkerboard: true。
   - 替换 public/demo/* 为自有前后对比图，同时替换 public/og.png 与 public/favicon.svg。
3. 接入真实推理接口（src/tool/provider.ts）：
   - 在 src/tool/provider.ts 实现 createToolProvider（对接 Replicate / fal 等图片模型），wrangler.jsonc 设 "VIDEO_PROVIDER": "tool"。`
      : `2. 换素材与视频源（src/config/site.ts）：
   - 替换 public/demo/*、public/og.png、public/favicon.svg，并把各时长源视频放入 seed/templates/ 上传至 R2 templates/。
3. 配置视频服务商：
   - wrangler.jsonc 选择 VIDEO_PROVIDER（fal / yir / nanoapi / haomao / tool）并配置对应密钥，保留 MODERATION_PROVIDER=clef 及 AI、IMAGES 绑定。`

console.log(`
接下来必须人工完成：
1. 重写专属文案（避免模板站同质化）：src/content/en.ts 与 zh.ts 的 hero、tool.modes、tool.samples、whatIs、ideas、faq、articles.howTo。指南列表与 articles.trend 只在 src/content/guides.ts 写英文。
   首页正文要自然覆盖长尾词：${secondaryKeywords.join('、')}${hardcoded.length ? `\n   写死旧关键词 "${oldKeyword}" 的行：${hardcoded.join(', ')}` : ''}${extraArticles.length ? `\n   旧站的其他文章（${extraArticles.join('、')}）：重写，或从 site.articles 和对应文案里删掉` : ''}
${modalityNotes}
4. Cloudflare 资源（把 database_id、KV id 写回 wrangler.jsonc）：
   npx wrangler d1 create ${name}
   npx wrangler r2 bucket create ${name}-media
   npx wrangler kv namespace create ${name}-kv
   npx wrangler queues create ${name}-jobs && npx wrangler queues create ${name}-jobs-dlq
   npx wrangler r2 bucket lifecycle add ${name}-media expire-uploads uploads/ --expire-days 8
   npx wrangler r2 bucket lifecycle add ${name}-media expire-outputs outputs/ --expire-days 31
5. 支付商品与回调：
   - Waffo：node scripts/waffo-setup.mjs --store STO_xxx --apply，webhook 指向 https://${domain}/api/webhooks/waffo
   - Dodo：node scripts/dodo-setup.mjs --apply --write-dev-vars --webhook https://${domain}/api/webhooks/dodo
   - Stripe：node scripts/stripe-setup.mjs --apply --write-dev-vars --webhook https://${domain}/api/webhooks/stripe
6. 本地验证：npm run typecheck && npm test && npm run seo:check；部署前 npm run doctor（npm run deploy 会先跑）
7. 上线后：npm run seo:check -- --base https://${domain} --production；在 Search Console 与 Bing Webmaster 提交 https://${domain}/sitemap.xml`)

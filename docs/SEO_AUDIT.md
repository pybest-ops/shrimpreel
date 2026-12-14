# Ship Site 2.1 母模板配置与验收

母模板保留普通指南和工具落地页各一篇。子站按需替换内容，无需改路由或复制工作台组件。

## 菜单和目录

工具按工作台的推荐顺序展示，工具下拉菜单每组最多展示四项。页脚每个内容栏目最多展示三项，最后一项链接到完整目录。价格入口放在产品列。免费工具、场景、对比和指南没有内容时，目录返回 404，导航、页脚、站点地图和 `llms.txt` 同时省略对应入口。

| 入口 | 配置 | 详情地址 |
| --- | --- | --- |
| `/tools`、`/free-tools` | `site.tool.modes` 或视频站的 `site.styles`，可填 `slug` | `/<slug>` 和 `/zh/<slug>`，未填则回首页预选工具 |
| `/use-cases` | `site.articles` 中设置 `section: 'use-cases'` | `/use-cases/<slug>`，只发布英文 |
| `/compare` | `site.articles` 中设置 `section: 'compare'` | `/compare/<slug>`，只发布英文 |
| `/guides` | `site.articles` 中省略 `section` | 普通文章用 `/guides/<slug>`，工具教程沿用原一级地址 |

免费工具所有可选档位的费用均为零。按分钟计费时，单价和最低消费也都必须为零。免费工具仍沿用登录流程。工具调整计费后保持原网址，菜单重新分组。独立工作台只允许使用对应工具，旧草稿不会把免费操作切换为收费操作。

场景和对比页在 `src/content/guides.ts` 写英文正文，可用 `navTitle` 指定菜单短标题。用 `modeId` 或 `style` 关联具体工具，首尾按钮优先打开该工具的独立工作台。不要同时配置 `landing: true`。例如，为图片放大工具新增一篇场景页时，在 `site.articles` 添加以下记录，并在英文正文中添加同名的 `printPhotos`。

```ts
{ key: 'printPhotos', slug: 'upscale-for-print', publishedAt: '2026-12-14',
  updatedAt: '2026-12-14', section: 'use-cases', modeId: 'upscale-4x' }
```

## 新增或替换指南

`/guides` 和 `/guides/<slug>` 只发布英文，不提供语言切换，也不输出 `hreflang`。中文页面直接链接到英文指南。旧普通文章地址 `/<slug>`、`/zh/<slug>` 和带中文前缀的指南路径会 301 到对应的英文地址。工具落地页保留 `/<slug>` 和 `/zh/<slug>`。

1. 在 `site.articles` 填写稳定的 `key`、唯一的 `slug`、`publishedAt` 和 `updatedAt`。文章正文、首页入口和内链通过键查找网址。改名后已有站外链接如需保留，请另行安排重定向。
2. 普通指南只在 `src/content/guides.ts` 写英文，`index` 是列表介绍，`articles` 是文章。工具落地页在 `en.ts` 和 `zh.ts` 各写一份。每篇填写标题、描述、`intro` 和 `sections`。引言第一句回答标题，条件或限制紧随其后。`seoTitle` 可覆盖搜索标题。`cover` 填公开图片路径，`coverSize` 用真实宽高，`coverAlt` 按语言说明画面。未指定尺寸沿用默认分享图尺寸。
3. 每个小节的 `h` 生成锚点，`p` 支持多个段落。`links` 按文章键链接到英文指南或当前语言的工具落地页。四节起自动生成目录，移动端可以展开。复制链接不携带页面查询参数。`related` 指定文末顺序，省略时按更新时间推荐，最多三篇。空数组可关闭推荐。删除文章时同步移除所有文案中的引用。
4. 图片、音频用有效的 `modeId` 预选工具。视频用 `style`。详情页不加载生成器。摘要后和文末各有一个入口，都直达当前语言首页的 `#create`，例如 `/?mode=upscale-4x#create`、`/zh?mode=upscale-4x#create`。未绑定工具的指南直接指向 `/#create`。仅旧站绑定风格时保留兼容逻辑。默认优先恢复草稿，明确预选免费工具时只恢复该工具的草稿。无效落地配置按普通文章渲染且自检报错。`showSteps: false` 只关闭通用步骤，保留正文和回到工具的按钮。

```ts
// 文章配置中的图片工具入口
{ key: 'howTo', slug: 'how-to-upscale-images-with-ai', publishedAt: '2026-10-20',
  updatedAt: '2026-12-13', landing: true, modeId: 'upscale-4x', showSteps: false,
  cover: '/demo/product.jpg', coverSize: { width: 1536, height: 1024 } }

// 另一篇文章的 sections 中引用此入口
{ h: '图片太小怎么办？', p: ['按目标尺寸选择放大倍率。'],
  links: [{ article: 'howTo', label: '查看放大步骤' }] }
```

### 章节媒体与表格

所有媒体填写 `src`、`alt` 和 `caption`，可附 `summary` 说明结果、限制或音视频内容。仅使用有权公开的资源。`table` 的 `head` 和 `rows` 对应表头和行。`faq` 按问题和答案自动生成可见内容和结构化数据。

| media 中的 type | 额外字段 |
| --- | --- |
| image | width、height |
| compare | beforeSrc、beforeAlt、width、height。src 和 alt 用于处理后画面 |
| audio | 可在 summary 提供文字摘要或转录 |
| video | poster、width、height。可提供 captions 对象，含 VTT 文件 src、语言 lang 和 label。填写真实 uploadedAt 后才为该片段输出视频信息 |

## 公开信息的来源

- `site.seo.pageUpdatedAt` 使用无语言前缀的路径，如 `/pricing`、`/privacy-policy`。未单独登记时站点地图沿用 `site.seo.updatedAt`。指南目录取自身和文章的最近日期。只在实质变动时更新。
- `/llms.txt` 复用英文介绍、FAQ、计费配置和公开入口。新站要同步更新与产品相关的正文，不能仅换模式标识。正文不可确认的登录、赠送或水印承诺不要加入摘要。额外事实写在 `site.seo.llmsFacts`，缓存一小时。
- 文件时长上限以秒录入。整分钟用分钟展示，其余保留秒数。按分钟计费向上取整并应用最低消费，档位逐个列出。关闭订阅后检查机器可读报价和可见页面。`llms.txt` 是辅助入口，不代表已被 AI 引用。

## 子站上线检查

运行 `npm run seo:check`，默认检查本地 3000 端口。使用 `-- --base http://127.0.0.1:3410` 可指定本地服务。检查报告位于 `.tmp/seo-check/`。错误阻断验收，警告逐条判断，人工审阅首段和正文链接是否有用。报告中的字数建议不作为排名规则。

正式站使用 `npm run seo:check -- --base https://<域名> --production`。确认正式域名和邮箱、政策日期、真实封面尺寸、索引开关、站点地图和中英文规范地址。无需为验收解除开发和预发环境的抓取限制。

| 检查 | 验收方法 |
| --- | --- |
| Googlebot、Bingbot、OAI-SearchBot | 分别核实正式域名的 robots 适用规则、CDN 防火墙与确认来源的日志，检查公开页面的状态和正文，排除验证挑战。不要靠伪造 User-Agent 证明可访问 |
| 搜索与训练 | OAI-SearchBot 用于搜索。将 `site.seo.blockGPTBot` 设为 `true` 后，正式站仅对 GPTBot 增加整站禁止规则。默认 `false` 沿用通用组。此选项不控制其他训练爬虫。私有文件仍由访问权限保护 |
| 数据 | 复用现有来源识别和统计授权。AI 来源访问看真实点击，引用看固定问题的实际回答与本站出处。单独记录产品、语言、问题和日期，不用流量估算引用率 |

## 历史记录（2026-10-20）

以下为原视频模板当时的页面和检查基线，当前验收以上述规则为准。

## 关键词规划

一个热词站就是一个主关键词加 3–5 个长尾词，按搜索意图分配到页面，避免多个页面争同一个词：

| 搜索意图 | 示例查询 | 落地位置 | 关键词出现处 |
| --- | --- | --- | --- |
| 交易型（主词） | `{keyword} AI`、`{keyword} AI video generator` | 首页 `/` | title 开头、H1、meta description、hero 首段、og:title |
| 信息型 | `what is {keyword}`、`{keyword} trend` | 首页 What is 区块 + 文章 `/guides/{slug}-ai-trend` | H2 `What is {keyword}?`、文章 title/H1 |
| 教程型 | `how to make {keyword} video` | 首页 How it works 区块 + 工具落地页 `/how-to-make-{slug}-ai-video` | H2 `How to make a {keyword} AI video in 3 steps`、文章 title/H1 |
| 商业比较 | `{keyword} AI price` | `/pricing` | title、BreadcrumbList |

- 长尾词写在 `site.seo.secondaryKeywords`，seo-check 检查英文首页正文是否自然覆盖。不输出 `<meta name="keywords">`（Google 不使用）。
- 首页 title 不加品牌后缀（品牌名本身就含关键词，再加会超长），其他页用 `页面名 – 品牌`。
- 中文站 `/zh` 是同一结构的翻译版本，用 hreflang 互指，不和英文站争排名。

## 首页 one-page 结构

| 顺序 | 区块 | 标签 | 作用 |
| --- | --- | --- | --- |
| 1 | Hero + 生成器 | H1（含主词） | 首屏直接转化，生成器在 SSR HTML 中可见 |
| 2 | How it works | H2 + `<ol>` 三步 | 承接教程型查询，链接到教程文章 |
| 3 | Made with | H2 | 照片 → 成片示例，图片 alt 含关键词 |
| 4 | What is | H2 | 承接信息型查询，链接到趋势文章 |
| 5 | Features | H2 + H3 × 6 | 卖点 |
| 6 | Ideas | H2 + H3 × 3 | 使用场景 |
| 7 | Pricing | H2 | 价格（与 AggregateOffer 一致） |
| 8 | FAQ | H2 + FAQPage JSON-LD | 长尾问题 |
| 9 | Final CTA | H2 | 收尾转化 |

HowTo 富结果 Google 已下线，所以三步流程只用语义化有序列表，不输出 HowTo JSON-LD。FAQ 标记不保证搜索结果展示，保留 FAQPage 是为了让搜索引擎和 AI 摘要理解问答内容（[Google 公告](https://developers.google.com/search/blog/2023/08/howto-faq-changes)）。

## 修复前后（本地 SSR，curl 抓取）

工件（只在作者本机，`.tmp/` 不进仓库）：修复前 `.tmp/template-review/ssr/before/`，修复后 `.tmp/template-review/ssr/after/`，检查报告 `.tmp/template-review/seo-check-1/report.md`。

| 项目 | 修复前 | 修复后 |
| --- | --- | --- |
| 首页 title | 82 字符（被截断） | 46：`Neon Shuffle AI Video Generator from One Photo` |
| 中文首页 title 宽度 | 66 字符，约 100 宽 | 约 48 宽 |
| 首页含关键词的 H2 | 2 | 4（新增 How to / What is） |
| 首页 JSON-LD | SoftwareApplication（单一 Offer）、FAQPage | Organization、WebSite、SoftwareApplication（AggregateOffer）、VideoObject、FAQPage |
| 文章 JSON-LD | Article（缺 datePublished、image、author） | Article（完整）+ BreadcrumbList，页面可见面包屑 |
| 价格页 JSON-LD | 无 | BreadcrumbList |
| 法律页 description | 只重复标题（32 字符） | 独立描述（约 120 字符） |
| 图片 alt | 首页 4 张为空 | 全部有描述 |
| og:image 尺寸、og:image:alt、twitter:title/description | 无 | 有 |
| sitemap lastmod | 无 | 文章取各自 `updatedAt`，文章目录取该栏目最新一篇和目录更新日期中的较新值，其余页面取 `site.seo.updatedAt` |
| `/pricing/` | TanStack 307 | 301 → `/pricing`（保留查询参数） |
| HSTS | 无 | production + https 下发 |
| 站长验证、IndexNow | 无 | `site.seo` 配置后自动输出 |

## 已落地的技术项

- **SSR**：所有公开页的 title/meta/canonical/JSON-LD/正文和双语页面的 hreflang 都在首次 HTML 中，不依赖 JS。e2e 验证中英文首页水合无报错，并验证客户端路由切换后 head 同步更新（canonical 不残留上一页、JSON-LD 跟随页面）。
- **canonical / hreflang**：基于 `site.domain` 生成，自指 + `en`/`zh`/`x-default`，与 sitemap 中的 `xhtml:link` 一致。
- **内链**：导航和页脚链接到各自的内容目录，每个目录列出本栏全部文章，页脚另列前 3 篇；文章页有可见面包屑（首页 → 指南 → 文章）和"相关指南"（默认取同一栏目最近更新的其他文章，可用 `related` 指定）。FAQ 答案（`faq.items[].guide`）、价格页和联系页也链到文章或 `/guides`，锚文本用与文章标题不同的长尾词。双语页面的语言切换是带 `hreflang` 的普通链接，在页脚渲染，爬虫可跟随。
- **索引控制**：dashboard、checkout、sign-in、admin 带 noindex；`robots.txt` 只在 `APP_ENV=production` 放开，预览环境整站禁止抓取。
- **结构化数据**：`src/lib/seo.ts` 统一生成，`<` 转义防止提前闭合 script。不编造 aggregateRating/review（违反 [Google 评价摘要政策](https://developers.google.com/search/docs/appearance/structured-data/review-snippet#guidelines)），有真实评价后再加。
- **IndexNow**：`site.seo.indexNowKey` 非空时站点在 `/<key>.txt` 返回 key；`npm run seo:indexnow` 默认只打印 URL，`--submit` 才提交。Google 不支持 IndexNow，用 Search Console。
- **性能**：示例视频 `preload="metadata"` + poster + 固定宽高比容器（无 CLS），进入视口才播放；单个示例视频约 100 KB。`public/_headers` 给带哈希的 `/assets/*` 一年 immutable 缓存，`/demo/*`、`/og.png` 缓存 7 天。文案按语言拆包，浏览器只下载当前语言。

## 工具

| 命令 | 用途 |
| --- | --- |
| `npm run seo:check` | 按 sitemap 抓取全部公开页，检查 title/description 宽度、H1、canonical、hreflang、OG、JSON-LD、alt、noindex、长尾词、尾斜杠 301、soft 404、robots；报告写到 `.tmp/seo-check/` |
| `npm run seo:check -- --base https://<domain> --production` | 上线后检查正式站，占位域名、robots 禁抓、缺 HSTS 都会升级为问题 |
| `npm run seo:indexnow [-- --submit]` | 推送 sitemap URL 到 IndexNow |
| `npx playwright test tests/e2e/seo.spec.ts` | 规则 + 水合 + 客户端路由 head 同步 |

外部审计 skill：[AgriciDaniel/claude-seo](https://github.com/AgriciDaniel/claude-seo)（MIT，19.3k stars，2026-10-04 仍在更新；GitHub 上同类 SEO skill 均不足 10 stars）。作者在本机把它装在项目的 `.claude/skills/seo*`（`.claude/` 不入库，需要的话按该仓库的说明自行安装）。本次用它的 seo-audit / seo-technical / seo-schema / seo-hreflang / seo-sitemap 检查项作为清单，对本地 SSR 输出逐项核对。它的抓取和 PageSpeed 脚本需要公网 URL，部署后运行 `/seo-audit https://<domain>`，可以拿到含 Core Web Vitals 的完整评分。

## 每个新词上线前后

上线前：

1. `node scripts/new-site.mjs --keyword "..." --domain ... --write` 改好配置。
2. 重写 `src/content/en.ts`、`zh.ts` 的 hero、whatIs、ideas、faq 和工具落地页，普通文章只改 `guides.ts`。只换关键词的整站模板内容容易被判为 [scaled content abuse](https://developers.google.com/search/docs/essentials/spam-policies#scaled-content)。
3. 换 `public/og.png`（1200×630）和示例素材。
4. `npm run seo:check` 无 error。

上线后：

1. `npm run seo:check -- --base https://<domain> --production`。
2. Search Console 与 Bing Webmaster 验证（DNS 或填 `site.seo.googleVerification` / `bingVerification`），提交 `https://<domain>/sitemap.xml`。
3. 配置了 IndexNow key 时运行 `npm run seo:indexnow -- --submit`。
4. 热度变化后更新文案：改了哪篇文章就改 `site.articles` 里那篇的 `updatedAt`（页面"最后更新"、Article dateModified、sitemap lastmod 跟随）；改首页等站点页面时更新 `site.seo.updatedAt`。
5. 新增文章：在 `site.articles` 加一条（key、slug、日期），再在 `src/content/guides.ts` 的 `articles` 里加同名 key 的英文正文；`/guides`、页脚、sitemap、相关文章自动跟随。

## 未覆盖

- 真实域名下的 Core Web Vitals、抓取与收录情况（未部署）。
- 外链、社媒 `sameAs` 等站外信号需要每个站单独建设。
- 程序化批量页（例如每个风格一页）：在内容足够差异化之前不建议做。

// 上新词时主要改这个文件：关键词、品牌、模板视频、时长档位、积分包、文章 slug。
// 文案在 src/content/<locale>.ts，通过 {keyword} 等变量自动套用。

import type { ThemeName } from '#/lib/theme'

export const LOCALES = ['en', 'zh'] as const
export type Locale = (typeof LOCALES)[number]
export const DEFAULT_LOCALE: Locale = 'en'

// 每种语言的 BCP 47 标签（<html lang>、日期格式、Turnstile）、og:locale 和切换器里显示的自称。
// 加语言时在这里补一行，并在 src/lib/i18n.ts 的 loaders 里登记文案文件
export const LOCALE_META: Record<Locale, { tag: string; ogLocale: string; name: string }> = {
  en: { tag: 'en', ogLocale: 'en_US', name: 'English' },
  zh: { tag: 'zh-CN', ogLocale: 'zh_CN', name: '简体中文' },
}

export const site = {
  keyword: 'ClearFrame',
  brandName: 'ClearFrame AI',
  logoMark: 'CF',
  // 用户端图标，留空时用品牌缩写；appleTouchIcon 为可选 iOS 桌面图标（如 '/apple-touch-icon.png'）
  logoImage: '/favicon.svg',
  appleTouchIcon: null as string | null,
  domain: 'example.com',
  supportEmail: 'support@example.com',
  // 社媒平台名称（可选，用于趋势标签等）
  trendPlatform: 'Web',
  ogImage: '/og.png',
  // 页面主题，可选值和效果见 src/lib/theme.ts（工具站默认 clean）
  theme: 'clean' as ThemeName,

  // 通用 AI 工具站配置：覆盖音频（denoisa / separate-vocals）、图片（放大 / 去背景）、视频三类模态。
  // 首页版式、前后效果对比、示例文件一键试跑、定价折算、JSON-LD 和 /llms.txt 都从这里读取。
  tool: {
    // 首页首屏版式：centered = 居中大工作台；split = 左工作台 + 右侧媒体预览（默认）
    heroLayout: 'split' as HeroLayout,
    // 主输出模态（audio | image | video）
    outputKind: 'image' as MediaKind,
    // 输入规格（前后端共用；音频站改为 audio/* 与 maxDurationSeconds，纯文本工具用 kind: 'none'）
    input: {
      kind: 'image' as MediaKind | 'none',
      maxFiles: 1,
      maxBytes: 10 * 1024 * 1024,
      contentTypes: ['image/jpeg', 'image/png', 'image/webp'] as const,
      maxDurationSeconds: null as number | null,
      imageConstraints: { minSide: 300, maxRatio: 2.5 } as { minSide: number; maxRatio: number } | null,
    },
    // 工具模式：单模式时界面不显示模式切换；文案写在 src/content/<locale>.ts 的 tool.modes[id]
    modes: [
      {
        id: 'enhance',
        billing: { type: 'fixed', credits: 6 } as BillingRule,
        outputs: [{ key: 'result', kind: 'image' as MediaKind, format: 'PNG' }],
      },
      {
        id: 'upscale-4x',
        icon: 'expand',
        billing: { type: 'fixed', credits: 12 } as BillingRule,
        outputs: [{ key: 'result', kind: 'image' as MediaKind, format: 'PNG' }],
      },
    ] as const,
    featuredModeId: null as string | null,
    // 定价页每个积分包的“可处理量”折算；设为 null 时回退到旧时长折算或不显示
    pricingEstimate: {
      unit: 'image',
      creditsPerUnit: 6,
    } as PricingEstimate | null,
    // 首页前后对比样例：同时驱动 Hero“试试示例”一键装填（走真实上传与队列生成）和 Examples 交互对比区。
    // 文案（名称、说明）写在 src/content/<locale>.ts 的 tool.samples[id]
    samples: [
      {
        id: 'portrait',
        thumb: '/demo/portrait-thumb.jpg',
        modeId: 'enhance',
        kind: 'image',
        before: { src: '/demo/portrait-low.jpg', width: 600, height: 400 },
        after: { src: '/demo/portrait.jpg', width: 1536, height: 1024 },
        aspectRatio: '3/2',
        tryFile: { src: '/demo/portrait-low.jpg', filename: 'sample-portrait.jpg', mimeType: 'image/jpeg' },
      },
      {
        id: 'product',
        thumb: '/demo/product-thumb.jpg',
        modeId: 'upscale-4x',
        kind: 'image',
        before: { src: '/demo/product-low.jpg', width: 600, height: 400 },
        after: { src: '/demo/product.jpg', width: 1536, height: 1024 },
        aspectRatio: '3/2',
        tryFile: { src: '/demo/product-low.jpg', filename: 'sample-product.jpg', mimeType: 'image/jpeg' },
      },
      {
        id: 'landscape',
        kind: 'image',
        thumb: '/demo/landscape-thumb.jpg',
        modeId: 'enhance',
        before: { src: '/demo/landscape-low.jpg', width: 600, height: 400 },
        after: { src: '/demo/landscape.jpg', width: 1536, height: 1024 },
        aspectRatio: '3/2',
        tryFile: { src: '/demo/landscape-low.jpg', filename: 'sample-landscape.jpg', mimeType: 'image/jpeg' },
      },
    ] as readonly ShowcaseSample[],
    // Use Cases 场景区展示风格：icon = 轻图标卡片（默认），sample = 绑定样例对比，image = 图文交替
    useCaseMedia: 'icon' as UseCaseMediaMode,
  },

  // 可选能力开关：按工具形态开关，不需要改公共代码。
  // 音频降噪/去背景类子站通常把 consentCheckbox 和 phoneUpload 设为 false；真人换脸/视频站设为 true
  features: {
    consentCheckbox: true as boolean,
    phoneUpload: true as boolean,
    holidaySnow: false as boolean,
  },

  // 生成模板的共用参数：provider 输出时长 = 源视频时长，所以每种风格的每个时长档位各有一段剪好的源视频（见 styles[].sources）。
  template: {
    aspectRatio: '9:16',
    fullSeconds: 18,
  },

  // 舞蹈风格：一个站点可以配多种，第一个是默认风格；只有一种时界面不显示风格选择。
  // 源视频上传到 R2 的 templates/<文件名>，由 /media/templates/<文件名> 公开提供给 provider 拉取。
  // 风格的展示名和一句话介绍写在 src/content/<locale>.ts 的 styles[id]（缺了 typecheck 报错）。
  styles: [
    {
      // 写入 generations.template_id，发布后不要改
      id: 'neon-shuffle-v1',
      // 双人风格（可选三项，都不写 = 单人照、用 VIDEO_PROVIDER、用全站 durations）：
      //   photos: 2        要两张照片，第 1 张 = 源视频里站左边的人，第 2 张 = 右边的人。需要支持多图的服务商，目前只有 nanoapi，所以必须同时写 provider: 'nanoapi'
      //   provider: '...'  这个风格固定走某个服务商（'fal' | 'yir' | 'nanoapi'），覆盖 VIDEO_PROVIDER；用到的服务商密钥也要配齐（config-health 会检查）
      //   durations: [...] 这个风格自己的时长档位，替换全站 durations，格式同 durations（{ id, seconds, credits, isFull? }）。
      //                    id 写入 generations.duration_id，全站（含 durations 和所有风格）不能重复，发布后不要改
      // 下面的 sources 和 music 的键 = 这个风格实际用的时长档位 id（有 durations 时是它自己的 id）
      // 键 = durations[].id，每个档位都要有
      sources: { short: 'neon-shuffle-v1-6s.mp4', medium: 'neon-shuffle-v1-12s.mp4', full: 'neon-shuffle-v1-18s.mp4' },
      // 这种风格的 prompt，覆盖 video.yir.prompt 和 video.nanoapi.prompt；null = 用默认
      prompt: null as string | null,
      // yir 两步走（可选）：先用图片模型把照片里的人合成进源视频首帧，再拿合成图做动作参考，成片保留源视频的场景。
      // null = 单步，直接用用户照片做参考，背景会变成照片的背景。图片模型等共用参数在 video.yir.sceneImage
      scene: null as StyleScene | null,
      // haomao（Seedance）的参考配乐（可选）：键 = durations[].id，值 = seed/templates/ 里的音频文件，和源视频一起上传到 R2 的 templates/。
      // 成片音轨按 prompt 取自这段音频；null = 不传参考音频，由模型自己生成音轨。其它服务商忽略这个字段
      audio: null as Readonly<Record<string, string>> | null,
      // 多人位置（可选，只有 haomao 支持）：第一项是必填的主角，其余可选，每个位置一张照片，同一个价格。
      // target 用英文描述源视频里要被替换的那个人（外貌、服装、位置），prompt 按用户实际填了的位置拼出来，此时 prompt 字段不再使用。
      // 位置的名称和提示写在 src/content/<locale>.ts 的 styles[id].seats；null = 只传一张照片
      seats: null as readonly StyleSeat[] | null,
      // 背景音乐（可选）：键 = durations[].id，值 = seed/templates/ 里的 .m4a（AAC）文件名，和源视频一样上传到 R2 的 templates/。
      // 每个档位一段，时长等于档位且结尾自带淡出；设了就替换成片原有的音轨（成片存进 R2 后在服务端混流，视频不重编码）。
      // null = 成片保持服务商原样。键是否覆盖所有档位由 tests/unit/styles.test.ts 核对（类型上不能引用 durations，会循环）。音乐必须拥有商用授权（例如自己生成、条款允许商用的 AI 音乐），不能用别人的歌。
      music: null as Readonly<Record<string, string>> | null,
      // 首页展示素材（public/demo/）。换成真实素材时必须拥有授权，credit 写原作者，例如 '@handle · TikTok'。
      examples: {
        original: { video: '/demo/original.mp4', poster: '/demo/original.jpg', credit: 'Demo clip · original' },
        aiVersions: [
          { video: '/demo/ai1.mp4', poster: '/demo/ai1.jpg', credit: 'Demo clip · AI render' },
          { video: '/demo/ai2.mp4', poster: '/demo/ai2.jpg', credit: 'Demo clip · AI render' },
        ],
        madeWith: { photo: '/demo/sample-photo.jpg', video: '/demo/madeWith.mp4', poster: '/demo/madeWith.jpg' },
      },
    },
  ],
  // 主推风格：首页 hero 标签和生成器默认选中它、排在最前面（例如新出的趋势风格）。
  // null = 默认风格（styles[0]）。只影响界面，请求不带 styleId 时仍用默认风格。
  featuredStyleId: null as string | null,

  // 全站共用的首页展示素材
  examples: {
    // “创意”区块：每条 = 一张示例照片 + 一段成片
    ideas: [
      { photo: '/demo/sample-photo.jpg', video: '/demo/ai1.mp4', poster: '/demo/ai1.jpg' },
      { photo: '/demo/sample-photo.jpg', video: '/demo/ai2.mp4', poster: '/demo/ai2.jpg' },
      { photo: '/demo/sample-photo.jpg', video: '/demo/madeWith.mp4', poster: '/demo/madeWith.jpg' },
    ],
  },

  // 视频模型，服务商由 VIDEO_PROVIDER 选择。换模型时同时检查 src/server/video/ 下对应文件的入参与出参。
  video: {
    // fal.ai queue API（默认）
    falModel: 'fal-ai/wan/v2.2-14b/animate/replace',
    resolution: '480p',
    // 成本估算，只用于后台毛利；实际扣费以 fal 账单为准。换模型、分辨率或源视频帧率时同步更新。
    // fal 按帧计费：16 帧 = 1 个“视频秒”，480p $0.04/视频秒（https://fal.ai/models/fal-ai/wan/v2.2-14b/animate/replace）
    costCentsPerVideoSecond: 4,
    sourceFps: 24,
    // yir.ai 网关（可选，VIDEO_PROVIDER=yir）：照片 + 源视频走 Kling Motion Control。prompt 按热词写清要保留什么。
    yir: {
      model: 'klingai/kling-2.6',
      prompt: 'The person in the reference image performs the exact moves from the reference video. Keep their face, hair and outfit.',
      resolution: '720p',
      // 成本估算（美分/秒），只在出片时 yir 账单还没结算时用。按参考视频秒数计费，以 https://yir.ai/models 当前报价为准
      costCentsPerSecond: 7,
      // 用户照片会经过哪些上游渠道。null = 按 API Key 绑定的 Routing Profile 选，失败可换渠道；
      // 填渠道 ID（如 ['official'] 只走 Kling 官方）则只在这些渠道里选，全部失败时任务失败。隐私政策要写明实际经过的渠道
      routingOnly: null as readonly string[] | null,
      // 两步走用的图片模型参数（共用）。哪种风格走两步由 styles[].scene 决定，字段说明见下方 YirSceneImageConfig
      sceneImage: {
        model: 'google/nano-banana-2',
        resolution: '1K',
        aspectRatio: '9:16',
        costCents: 4,
        routingOnly: null as readonly string[] | null,
      } as YirSceneImageConfig,
    },
    // NanoAPI（可选，VIDEO_PROVIDER=nanoapi）：genjutsu 模型，照片 + 源视频。
    // mode：motion_control = 照片里的人做源视频的动作；replace_object = 把源视频里的对象换成照片里的，prompt 要写清换哪个。
    nanoapi: {
      model: 'genjutsu-1.0',
      mode: 'motion_control' as 'motion_control' | 'replace_object',
      prompt: '',
      resolution: '480p',
      // 成本估算（美分/秒），只用于后台毛利；实际扣费以 NanoAPI 账单为准。单价出处 https://nanoapi.ai/docs/genjutsu
      // genjutsu-1.0：480p $0.117/s、720p $0.273/s、1080p $0.78/s。motion_control 计费秒数 = 源视频秒数四舍五入、至少 4 秒；replace_object 向上取整
      costCentsPerSecond: 11.7,
    },
    // haomaotoken（可选，VIDEO_PROVIDER=haomao）：火山引擎方舟 Seedance 2.0 的中转，照片 + 源视频（+ 可选参考配乐 styles[].audio）做参考生视频。
    // 方舟只读 haomaotoken 文件存储里的素材，所以每次提交前先把照片、源视频、配乐从 R2 上传过去。
    // prompt 里用 image 1 / video 1 / audio 1 指代照片、源视频和配乐；风格的 styles[].prompt 优先。
    // Seedance 单条时长上限 15 秒，durations 里超过 15 秒的档位会被接口拒绝（任务失败退积分）
    haomao: {
      model: 'seedance-2.0-fast',
      prompt:
        'Replace the main performer in video 1 with the person in image 1. Keep their face, hairstyle and outfit. Keep the setting, the other people and the camera movement of video 1, with the same moves and timing.',
      resolution: '480p' as '480p' | '720p',
      // 没有参考配乐时是否让模型生成音轨；有 styles[].audio 时总是开启
      generateAudio: false,
      // 成本估算（美分/秒），只用于后台毛利；未核对 haomaotoken 报价，上线前按实际账单改
      costCentsPerSecond: 10,
    },
  },

  durations: [
    { id: 'short', seconds: 6, credits: 6 },
    { id: 'medium', seconds: 12, credits: 12 },
    { id: 'full', seconds: 18, credits: 18, isFull: true },
  ],

  // 积分包：一次性购买，买的积分永不过期（赠送积分可以设有效期，扣费时先扣快到期的）。价格用于展示与订单记录，实际收费以支付商后台为准。
  // 可选 anchorPriceCents：划线原价，价格卡显示原价和“Save X%”。只能填这个套餐真实卖过的价格
  // （欧盟要求以降价前 30 天内的最低价为准），不能编一个从没卖过的高价；没有就不填
  packages: [
    { id: 'starter', credits: 20, priceCents: 990, currency: 'USD' },
    { id: 'party', credits: 60, priceCents: 1990, currency: 'USD', highlight: true },
    { id: 'squad', credits: 100, priceCents: 2990, currency: 'USD' },
  ],

  // 订阅：按月或按年自动续费，每月发 credits 积分，当期结束时作废（不累积）；年付一次收一年的钱，积分按月发放。
  // 价格同样以支付商后台为准（dodo-setup / waffo-setup 按这里建订阅商品）。改价只影响新订阅，老订阅按订阅时的价格续费。
  // 开关 subscriptionsEnabled：false 时不再卖新订阅（定价页、条款、退款政策和 FAQ 里的订阅内容一起隐藏，下单接口拒绝套餐），
  // 已有订阅照常续费、退款，账单页仍能取消和进门户；这时要保留 *_PRODUCTS 里套餐的商品，支付商 webhook 也别退订订阅事件。
  // 使用手册见 docs/subscriptions.md
  subscriptionsEnabled: true as boolean,
  plans: [
    { id: 'monthly', interval: 'month', credits: 60, priceCents: 1490, currency: 'USD' },
    { id: 'yearly', interval: 'year', credits: 60, priceCents: 14900, currency: 'USD', highlight: true },
  ] as readonly SubscriptionPlan[],

  signupBonusCredits: 2,
  // 注册赠送积分的有效期（天），0 = 永不过期
  signupBonusValidDays: 0 as number,

  // 邀请奖励：被邀请人第一笔付款入账后给邀请人发的积分，0 = 关闭（不显示邀请卡片，/i/ 链接不再绑定）
  referralRewardCredits: 10 as number,
  // 同一邀请人在同一 IP（IPv6 按 /64）下最多绑定几个新账号，超出的不发奖励
  referralMaxPerIp: 3,
  // 每个邀请人 30 天内最多获得几次奖励
  referralMonthlyCap: 20,

  upload: {
    maxBytes: 10 * 1024 * 1024,
    contentTypes: ['image/jpeg', 'image/png', 'image/webp'],
    // 参考图尺寸限制：模板自带的服务商（yir、fal、nanoapi）都走 Kling Motion Control，Kling 要求参考图宽高都不小于 300px、
    // 长宽比在 1:2.5 到 2.5:1 之间（https://kling.ai/document-api/api/video/motion-control.md ）。超出的照片任务会先被接受、
    // 到上游再失败，所以浏览器和上传接口按这两个值提前拦下，提示用户换一张。换了视频服务商按它的限制调
    minSide: 300,
    maxRatio: 2.5,
  },

  // 数据保留（天）：Cron 到期删除 R2 对象并标记 expired；隐私政策与个人中心按这里的值展示。
  // 另在 R2 配同前缀的生命周期规则兜底（README「数据保留」）。0 = 不自动删除。
  retention: {
    uploadDays: 7,
    outputDays: 30,
  },

  // 举报下架的处理时限（小时），TAKE IT DOWN Act 要求 48 小时内删除
  takedownSlaHours: 48,

  // 成片公开分享（/v/<随机串>）：用户在个人中心主动开启，页面 noindex，带 AI 标识和举报入口；
  // 成片到期、下架、删除或停止分享后链接失效。换脸、真人类站点风险高时设为 false（按钮和页面都不出现）
  share: {
    enabled: true,
  },

  // 成片机器可读 AI 标记：开启后成片末尾写入 XMP 元数据（生成方、模型、创建时间、视频 ID），并提供 /verify 验证页和 GET /api/verify/:id。
  // 欧盟 AI Act 第 50(2) 条要求面向欧盟用户的 AI 生成内容带机器可读标记；加州 SB 942 只约束月访问量超过 100 万的服务商。
  // 默认关闭，由站点按受众决定；关闭时成片保持原样，/verify 与接口返回 404，页脚、sitemap 和条款里也不再提
  aiMetadata: {
    enabled: false as boolean,
  },

  // Stripe 早期欺诈预警（actionable）时是否自动经支付商全额退掉剩余金额并立即回收剩余积分，避免之后的拒付。
  // 默认开启；设为 false 时只通知管理员，由管理员在后台核对后手动退款
  fraudWarningAutoRefund: true as boolean,

  // CSP 是否仅上报（Report-Only）。上线观察 [csp] 日志无误报后改为 false 即可切到强制执行 Content-Security-Policy
  cspReportOnly: true as boolean,

  // 普通文章只在 src/content/guides.ts 写英文，地址为 /guides/<slug>。
  // 工具落地页在 en.ts 和 zh.ts 的 articles 补同名 key，沿用 /<slug> 与 /zh/<slug>。
  // 首页优先链接 trend、howTo，未配置对应文章时跳到指南目录。删除文章时同步移除正文与问答引用。
  // 日期写进 Article 的 datePublished/dateModified、页面上的“最后更新”和 sitemap lastmod，改正文时同步改 updatedAt
  // cover 可选：public/ 下的图片路径（尺寸由 coverSize 指定），用在列表卡片、文章顶部、og:image 和 Article 的 image；
  // 用 scripts/article-cover.mjs 从站点自己的视频截帧生成（带标题、标签，可选多种版式）。不填时卡片没有图，og:image 用站点默认图
  // style 可选：填 styles[].id，文章页在导语后显示该风格的原片和 AI 样片，文末按钮跳到 /?style=<id>#create 预选风格；id 不存在就当没填
  // landing 可选：图片和音频填 modeId，视频填 style。正文已有步骤时可用 showSteps: false 关闭通用步骤。
  // 文章正文的 faq 可选（content 的 articles[key].faq）：有就在正文后展示完整问答并输出 FAQPage 结构化数据
  // 段落的 table 可选（sections[i].table，{ head, rows }）：渲染在该段文字之后，第一列作行标题，适合对比表和规格表；窄屏横向滚动
  // section 可选：use-cases 为场景页，compare 为对比页，默认归入 Guides。
  articles: [
    { key: 'trend', slug: 'ai-image-enhancement-guide', publishedAt: '2026-10-20', updatedAt: '2026-12-13', cover: '/demo/portrait.jpg', coverSize: { width: 1536, height: 1024 } },
    { key: 'howTo', slug: 'how-to-upscale-images-with-ai', publishedAt: '2026-10-20', updatedAt: '2026-12-13', landing: true, modeId: 'upscale-4x', showSteps: false, cover: '/demo/product.jpg', coverSize: { width: 1536, height: 1024 } },
  ],

  seo: {
    // 长尾词：不输出 meta keywords（Google 不用），由 npm run seo:check 检查首页正文是否覆盖
    secondaryKeywords: ['ClearFrame AI', 'AI image enhancer', 'AI image upscaler', 'photo restoration'],
    // 首次上线日期与站点页面（首页、价格、法律页等）最近一次内容更新日期：首页视频 uploadDate、sitemap lastmod。文章用各自的日期
    publishedAt: '2026-10-20',
    updatedAt: '2026-10-20',
    // 按无语言前缀的公开路径登记实质更新，未指定时用站点日期。
    pageUpdatedAt: {
      '/': '2026-12-13', '/pricing': '2026-12-13', '/tools': '2026-12-14',
      '/privacy-policy': '2026-10-21', '/terms-of-service': '2026-10-21', '/refund-policy': '2026-10-21',
    } as Partial<Record<string, string>>,
    // Search Console / Bing Webmaster 选“HTML 标记”验证时填 content 值；用 DNS 验证则留空
    googleVerification: '',
    bingVerification: '',
    // 仅限制 GPTBot 的训练抓取，不影响搜索爬虫。默认沿用公开路径规则。
    blockGPTBot: false as boolean,
    // IndexNow key（8–128 位字母数字）：填了才会公开 /<key>.txt，配合 npm run seo:indexnow 推送
    indexNowKey: '',
    // 品牌社媒主页，写进 Organization.sameAs
    sameAs: [] as string[],
    // 页面上有真实免费档时为 true：结构化数据的最低价写 0，并列出免费 Offer
    hasFreeTier: false as boolean,
    // /llms.txt 的 Key facts 末尾追加的英文事实句（可选）：配置推不出来、AI 又常说错的事，
    // 例如能不能用宠物照片、和名字相近的站点不是一家。只写站内文案已经承诺的事，每句以句号结尾
    llmsFacts: [] as string[],
    ogImageSize: { width: 1200, height: 630 },
  },

  // CSP img-src 额外放行的图片来源，只写确实在用的完整 origin，不用通配。这里是页脚目录站徽章的图片域名
  cspImageHosts: [] as readonly string[],

  // 统计：推荐只填 cfBeaconToken（Cloudflare Web Analytics，不写 Cookie，不需要同意横幅）。
  // 填了 ga4Id 才启用 GA4：同时出现同意横幅和页脚“Cookie 设置”，访客接受前不加载 gtag.js（Consent Mode v2 basic 模式，见 lib/consent.ts）。
  // 填了 umamiWebsiteId 就在所有页面加载同域的 Umami 脚本（/s/script.js，由 Worker 代理，实例地址在 vars.UMAMI_ORIGIN，不进前端）；
  // Umami 不写 Cookie，不受同意横幅控制。
  // 填了 clarityId（Microsoft Clarity 项目 ID）就在正式域名上录制访客会话，同样会出现同意横幅；
  // 访客接受前以无 Cookie 模式录制，接受后才写 Cookie（见 lib/consent.ts）。
  // 同意横幅只对欧洲经济区、英国、瑞士和无法判断国家的访客自动弹出，其他地区默认同意、可在页脚拒绝（按 cf-ipcountry 判断）。
  // 隐私政策的“Cookie 与统计”一节按这几项自动调整
  analytics: {
    ga4Id: '',
    cfBeaconToken: '',
    umamiWebsiteId: '',
    // Clarity 项目 ID；留空不加载，填写后只在正式域名及子域执行官方脚本。
    clarityId: '',
  },
} as const

export type DurationOption = (typeof site.durations)[number]
export type CreditPackage = (typeof site.packages)[number]

// 通用 AI 工具站类型定义（覆盖音频 / 图片 / 视频三类模态）
export type MediaKind = 'audio' | 'image' | 'video'
export type HeroLayout = 'centered' | 'split'
export type UseCaseMediaMode = 'icon' | 'sample' | 'image'

export type BillingRule =
  | { type: 'fixed'; credits: number }
  | { type: 'per_minute'; creditsPerMinute: number; minCredits?: number }
  | { type: 'tiers'; tiers: readonly { id: string; credits: number; default?: boolean }[] }

export interface ToolOutputSpec {
  key: string
  kind: MediaKind
  format: string
}

export interface ToolMode {
  id: string
  // 配置后生成独立的一级工具页。未配置时，菜单直接在首页预选该工具。
  slug?: string
  icon?: 'expand' | 'sparkles'
  billing: BillingRule
  outputs: readonly ToolOutputSpec[]
  provider?: string
}

export interface PricingEstimate {
  unit: 'minute' | 'file' | 'image' | 'video'
  creditsPerUnit: number
}

export interface SampleTryFile {
  src: string
  filename: string
  mimeType: string
}

export type ShowcaseSample =
  | {
      id: string
      modeId?: string
      kind: 'audio'
      before: { src: string }
      after: readonly { key: string; src: string }[]
      durationSeconds?: number
      tryFile?: SampleTryFile
      credit?: string
    }
  | {
      id: string
      modeId?: string
      kind: 'image'
      before: { src: string; width: number; height: number }
      after: { src: string; width: number; height: number }
      aspectRatio?: string
      // 工作台缩略图，避免同时请求所有场景的高清素材
      thumb?: string
      checkerboard?: boolean
      tryFile?: SampleTryFile
      credit?: string
    }
  | {
      id: string
      modeId?: string
      kind: 'video'
      before: { kind: 'image' | 'video'; src: string; poster?: string }
      after: { src: string; poster: string }
      aspectRatio?: '9:16' | '16:9' | '1:1'
      tryFile?: SampleTryFile
      credit?: string
    }

export const TOOL_MODES: readonly ToolMode[] = site.tool.modes
export const defaultToolMode: ToolMode = TOOL_MODES[0]!
export const featuredToolMode: ToolMode =
  (site.tool.featuredModeId === null ? undefined : TOOL_MODES.find((m) => m.id === site.tool.featuredModeId)) ?? defaultToolMode
export const DISPLAY_TOOL_MODES: readonly ToolMode[] = [featuredToolMode, ...TOOL_MODES.filter((m) => m !== featuredToolMode)]
export const TOOL_SAMPLES: readonly ShowcaseSample[] = site.tool.samples

export function findToolMode(id: string): ToolMode | undefined {
  return TOOL_MODES.find((m) => m.id === id)
}

export function findToolSample(id: string): ShowcaseSample | undefined {
  return TOOL_SAMPLES.find((s) => s.id === id)
}

// 积分包可处理量折算：按 site.tool.pricingEstimate 推导（如“约 10 张图”或“约 60 分钟音频”）
export function packageEstimate(credits: number): { count: number; unit: PricingEstimate['unit'] } | null {
  const est = site.tool.pricingEstimate
  if (!est || est.creditsPerUnit <= 0) return null
  const count = Math.floor(credits / est.creditsPerUnit)
  return count > 0 ? { count, unit: est.unit } : null
}

// 通用计费计算：固定按次 / 按音视频时长向上取整按分钟 / 按档位选择（前后端共用，保证扣费与界面展示完全一致）
export function calculateModeCredits(
  mode: ToolMode,
  options: { durationSeconds?: number | null; tierId?: string | null } = {},
): { credits: number; tierId: string | null } | null {
  const rule = mode.billing
  if (rule.type === 'fixed') return { credits: rule.credits, tierId: null }
  if (rule.type === 'per_minute') {
    const secs = typeof options.durationSeconds === 'number' && Number.isFinite(options.durationSeconds) && options.durationSeconds > 0 ? options.durationSeconds : 60
    const minutes = Math.max(1, Math.ceil(secs / 60))
    const raw = minutes * rule.creditsPerMinute
    const min = rule.minCredits ?? rule.creditsPerMinute
    return { credits: Math.max(min, raw), tierId: null }
  }
  const chosen = options.tierId
    ? rule.tiers.find((t) => t.id === options.tierId)
    : (rule.tiers.find((t) => t.default) ?? rule.tiers[rule.tiers.length - 1])
  if (!chosen) return null
  return { credits: chosen.credits, tierId: chosen.id }
}

const FORMAT_TO_MIME: Record<string, string> = {
  PNG: 'image/png',
  JPG: 'image/jpeg',
  JPEG: 'image/jpeg',
  WEBP: 'image/webp',
  WAV: 'audio/wav',
  MP3: 'audio/mpeg',
  M4A: 'audio/mp4',
  FLAC: 'audio/flac',
  OGG: 'audio/ogg',
  MP4: 'video/mp4',
  WEBM: 'video/webm',
  MOV: 'video/quicktime',
}

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'audio/wav': 'wav',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/flac': 'flac',
  'audio/ogg': 'ogg',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
}

export function contentTypeForFormat(format: string) {
  return FORMAT_TO_MIME[format.trim().toUpperCase()] ?? 'application/octet-stream'
}

export function extensionForContentType(contentType: string) {
  const base = contentType.split(';')[0]!.trim().toLowerCase()
  return MIME_TO_EXT[base] ?? 'bin'
}

// 风格的两步走参数（yir）：首帧图和合成 prompt 跟着风格走
export interface StyleScene {
  // 源视频首帧图，放在 seed/templates/，和源视频一起上传到 R2 的 templates/。各时长档位从同一帧开始，共用一张
  frame: string
  prompt: string // Image 1 是首帧，Image 2 是用户照片
}

// 两步走的图片模型参数，所有风格共用
export interface YirSceneImageConfig {
  model: string // 图片编辑模型，如 'google/nano-banana-2'
  resolution: string
  aspectRatio: string // 和源视频一致，如 '9:16'
  costCents: number // 成本估算（美分/张），只在账单还没结算时用
  routingOnly: readonly string[] | null // 同 yir.routingOnly，照片也会经过图片模型的渠道
}

export interface SubscriptionPlan {
  id: string
  interval: 'month' | 'year'
  credits: number // 每月发放的积分
  priceCents: number // 每期价格（年付为一年的价格）
  currency: string
  highlight?: boolean
}

export interface ExampleClip {
  video: string
  poster: string
  credit: string
}

// 多人风格的一个位置：id 写入 generation_seats.seat_id，发布后不要改
export interface StyleSeat {
  id: string
  // 源视频里被替换的那个人，英文描述，用于拼 prompt
  target: string
}

// 风格自己的时长档位（Style.durations），字段同 site.durations
export interface StyleDuration {
  id: string
  seconds: number
  credits: number
  isFull?: boolean
}

export interface Style {
  id: string
  // 配置后生成独立的一级工具页。未配置时，菜单直接在首页预选该工具。
  slug?: string
  photos?: 1 | 2 // 需要几张照片，默认 1；第 1 张 = 源视频左边的人，第 2 张 = 右边的人
  provider?: 'fal' | 'yir' | 'nanoapi' // 固定走某个视频服务商；不写 = 用 VIDEO_PROVIDER
  durations?: readonly StyleDuration[] // 这个风格自己的时长档位，替换 site.durations；id 全站唯一
  sources: Readonly<Record<string, string>> // 键 = 该风格的时长档位 id（styleDurations），值 = seed/templates/ 里的文件名
  prompt: string | null
  scene: StyleScene | null
  // 只有 haomao 用：参考配乐文件，键 = durations[].id
  audio?: Readonly<Record<string, string>> | null
  // 多人位置：第一项是必填的主角（照片存在 generations.upload_id），其余可选（generation_seats）
  seats?: readonly StyleSeat[] | null
  music: Readonly<Record<string, string>> | null // 键 = durations[].id，值 = seed/templates/ 里的 .m4a 文件名；null = 不加背景音乐
  examples: {
    original: ExampleClip
    aiVersions: readonly ExampleClip[]
    madeWith: { photo: string; video: string; poster: string }
  }
}

export const STYLES: readonly Style[] = site.styles
// 第一个风格是默认风格：请求不带 styleId 和首页结构化数据用它
export const defaultStyle: Style = STYLES[0]!
// 首页和生成器默认选中的风格（site.featuredStyleId，没设或 id 不存在时是默认风格）
export const featuredStyle: Style = (site.featuredStyleId === null ? undefined : findStyle(site.featuredStyleId)) ?? defaultStyle
// 界面上的风格顺序：主推风格在前，其余按 site.styles 的顺序
export const DISPLAY_STYLES: readonly Style[] = [featuredStyle, ...STYLES.filter((s) => s !== featuredStyle)]

// 配了多人位置的风格 id：上线检查要求视频服务商支持多张参考图
export const seatStyleIds: readonly string[] = STYLES.filter((s) => s.seats?.length).map((s) => s.id)

export function findStyle(id: string): Style | undefined {
  return STYLES.find((s) => s.id === id)
}

export function findDuration(id: string) {
  return site.durations.find((d) => d.id === id)
}

export function stylePhotoCount(style: Style): 1 | 2 {
  return style.photos ?? 1
}

// 风格实际可选的时长档位：自己配了用自己的，否则用全站的
export function styleDurations(style: Style): readonly StyleDuration[] {
  return style.durations ?? site.durations
}

export function findStyleDuration(style: Style, id: string): StyleDuration | undefined {
  return styleDurations(style).find((d) => d.id === id)
}

export function findPackage(id: string) {
  return site.packages.find((p) => p.id === id)
}

// 在售的订阅套餐：开关关掉时为空。处理已有订阅（续费、退款、账单页）用 findPlan，不受开关影响
export const sellingPlans: readonly SubscriptionPlan[] = site.subscriptionsEnabled ? site.plans : []

export function findPlan(id: string) {
  return site.plans.find((p) => p.id === id)
}

// 套餐填了高于售价的 anchorPriceCents 才返回划线原价和折扣百分比，否则不显示
export function anchorPrice(pack: CreditPackage): { cents: number; percentOff: number } | null {
  const anchor = 'anchorPriceCents' in pack ? pack.anchorPriceCents : undefined
  if (typeof anchor !== 'number' || anchor <= pack.priceCents) return null
  return { cents: anchor, percentOff: Math.round((1 - pack.priceCents / anchor) * 100) }
}

// 积分包能做几条视频：列出“买得起的最长时长”和“最短时长”（相同则只列一项），没有买得起的时长时返回空数组
export function packageMakes(credits: number): { videos: number; seconds: number }[] {
  const affordable = site.durations.filter((d) => d.credits <= credits)
  if (!affordable.length) return []
  const bySeconds = [...affordable].sort((a, b) => a.seconds - b.seconds)
  const shortest = bySeconds[0]!
  const longest = bySeconds[bySeconds.length - 1]!
  const items = longest === shortest ? [longest] : [longest, shortest]
  return items.map((d) => ({ videos: Math.floor(credits / d.credits), seconds: d.seconds }))
}

// 积分 ≥ shortfall 的积分包里最便宜的一个（只看一次性积分包，不含订阅）；没有够用的返回 undefined
export function cheapestPackageCovering(shortfall: number) {
  return site.packages.filter((p) => p.credits >= shortfall).sort((a, b) => a.priceCents - b.priceCents)[0]
}

export type ArticleKey = (typeof site.articles)[number]['key']
export interface Article {
  key: ArticleKey
  slug: string
  publishedAt: string
  updatedAt: string
  related?: readonly ArticleKey[]
  cover?: string
  coverSize?: { width: number; height: number }
  showSteps?: boolean
  style?: string
  // 从文章进入首页时预选的工具模式。已保存的草稿仍优先恢复
  modeId?: string
  landing?: boolean
  section?: 'use-cases' | 'compare'
}
export const ARTICLES: readonly Article[] = site.articles

// 导航、列表和站点地图始终取同一组文章，未发布的栏目不占位。
export const ARTICLE_GROUPS = {
  'use-cases': ARTICLES.filter((a) => a.section === 'use-cases'),
  compare: ARTICLES.filter((a) => a.section === 'compare'),
  guides: ARTICLES.filter((a) => !a.section),
}
export type ArticleGroup = keyof typeof ARTICLE_GROUPS
// 按配置顺序列出有文章的目录。
export const ARTICLE_GROUP_KEYS = (Object.keys(ARTICLE_GROUPS) as ArticleGroup[]).filter((key) => ARTICLE_GROUPS[key].length)

// 只有所有档位都不扣积分的工具才标为免费，赠送积分不影响分类。
function catalogTool(tool: ToolMode | Style) {
  const billing: BillingRule = 'billing' in tool ? tool.billing : { type: 'tiers', tiers: styleDurations(tool) }
  const costs = billing.type === 'tiers' ? billing.tiers.map((t) => t.credits)
    : [billing.type === 'fixed' ? billing.credits : Math.max(billing.creditsPerMinute, billing.minCredits ?? 0)]
  return { id: tool.id, slug: tool.slug, billing, free: costs.length > 0 && costs.every((cost) => cost === 0) }
}

// 工作台的推荐顺序也用于工具菜单和目录。
export const TOOLS = (site.tool.outputKind === 'video' ? DISPLAY_STYLES : DISPLAY_TOOL_MODES).map(catalogTool)
export type CatalogTool = (typeof TOOLS)[number]
// 免费目录只包含实际零扣费的工具。
export const FREE_TOOLS = TOOLS.filter((tool) => tool.free)

// 独立工具页使用稳定地址，计费调整不会改变链接。
export function toolHref(tool: CatalogTool, locale: Locale) {
  if (tool.slug) return localePath(locale, `/${tool.slug}`)
  const param = site.tool.outputKind === 'video' ? 'style' : 'mode'
  return `${localePath(locale, '/')}?${param}=${encodeURIComponent(tool.id)}#create`
}

// 公开目录与站内链接共用同一个地址，配置无效的落地页沿用普通文章布局。
const ARTICLE_PATHS = ARTICLES.map(articleUrlPath)

// 可被索引的公开页面（账户、结账、后台页都带 noindex，不进 sitemap）
export const PUBLIC_PATHS = ['/', '/pricing', '/tools', ...(FREE_TOOLS.length ? ['/free-tools'] : []),
  ...TOOLS.flatMap((tool) => tool.slug ? [`/${tool.slug}`] : []), ...ARTICLE_GROUP_KEYS.map((key) => `/${key}`),
  '/report', ...(site.aiMetadata.enabled ? ['/verify'] : []), '/privacy-policy', '/terms-of-service', '/refund-policy', ...ARTICLE_PATHS]

// 某个风格的落地页文章（landing: true 且 style 指向它的第一篇）
export function styleLandingArticle(styleId: string): Article | undefined {
  return ARTICLES.find((a) => a.landing && a.style === styleId)
}

export function findArticle(slug: string) {
  return ARTICLES.find((a) => a.slug === slug)
}

// 示例页入口在子站未保留对应文章时仍可访问指南目录。
export function guideEntry(key: string) {
  const target = ARTICLES.find((a) => a.key === key)
  return target ? articlePath(target.key) : ARTICLE_GROUPS.guides.length ? '/guides' : '/'
}

export function articlePath(key: ArticleKey) {
  const article = ARTICLES.find((a) => a.key === key)
  if (!article) throw new Error(`Unknown article: ${key}`)
  return articleUrlPath(article)
}

// 只有绑定了有效工具的落地页使用一级路径。
export function articleUrlPath(article: Article) {
  return articleLanding(article) ? `/${article.slug}` : `/${article.section ?? 'guides'}/${article.slug}`
}

// 页面头信息和公开目录共用同一判定，保留旧站仅绑定风格的入口。
export function articleLanding(article: Article, kind: MediaKind = site.tool.outputKind) {
  if (article.section || !article.landing) return null
  const style = article.style ? findStyle(article.style) : undefined
  if (kind === 'video') return style ? { style, mode: undefined } : null
  const mode = article.modeId !== undefined ? findToolMode(article.modeId) : style ? featuredToolMode : undefined
  return mode ? { mode, style: undefined } : null
}

// 两处入口使用相同的首页地址。普通指南也可以绑定模式或风格，不改变文章网址。
export function articleWorkspace(article: Article, locale: Locale) {
  // 未绑定工具的指南直接进入首页默认工作台。
  const home = localePath(locale, '/')
  const mode = articleLanding(article)?.mode ?? (site.tool.outputKind !== 'video' && article.modeId ? findToolMode(article.modeId) : undefined)
  const style = !mode && article.style ? findStyle(article.style) : undefined
  const query = mode ? `?mode=${encodeURIComponent(mode.id)}` : style ? `?style=${encodeURIComponent(style.id)}` : ''
  // 场景和对比页优先直达关联工具，阅读型指南仍回首页。
  const tool = article.section && TOOLS.find((item) => item.id === (mode ?? style)?.id)
  return { href: tool ? toolHref(tool, locale) : `${home}${query}#create`, mode, style }
}

// 相关推荐优先采用手动顺序；无配置时按更新时间排列。
export function relatedArticles(article: Article, limit = 3): Article[] {
  if (article.related) return [...new Set(article.related)].flatMap((key) => ARTICLES.filter((a) => a.key === key && key !== article.key)).slice(0, limit)
  return ARTICLE_GROUPS[article.section ?? 'guides'].filter((a) => a.key !== article.key)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, limit)
}

export function isLocale(value: string | undefined): value is Locale {
  return !!value && (LOCALES as readonly string[]).includes(value)
}

// 指南、场景和对比内容只有英文版，导航、语言切换和搜索引擎都遵循这一规则。
export function isEnglishOnlyPath(path: string) {
  return /^\/(?:guides|use-cases|compare)(?:[/?#]|$)/.test(path)
}

export function localePath(locale: Locale, path: string) {
  const clean = path.startsWith('/') ? path : `/${path}`
  if (locale === DEFAULT_LOCALE || isEnglishOnlyPath(clean)) return clean
  return clean === '/' ? `/${locale}` : `/${locale}${clean}`
}

export function formatPrice(cents: number, currency: string) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100)
}

// 单积分展示价：分母传入本次付款覆盖的全部积分，年付使用每月积分 × 12。
export function formatCreditPrice(priceCents: number, credits: number, currency: string) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency, minimumFractionDigits: 4, maximumFractionDigits: 4 }).format(priceCents / 100 / credits)
}

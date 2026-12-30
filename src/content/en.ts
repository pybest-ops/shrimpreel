// 英文文案。所有关键词/品牌通过 site 配置插值，上新词时通常只需改 site.ts；
// 文章与 FAQ 建议按新趋势重写，保证内容原创、贴合关键词。
import type { ArticleKey, PricingEstimate, site as Site } from '#/config/site'
import { englishGuides } from './guides.ts'

type S = typeof Site
type StyleId = S['styles'][number]['id']
type ToolModeId = S['tool']['modes'][number]['id']
type ToolSampleId = S['tool']['samples'][number]['id']
// seats：多人风格每个位置的名称和一句提示（键 = site.styles[].seats[].id）；seatsNote：位置格子下方的说明
type StyleCopy = { name: string; tagline: string; seats?: Record<string, { name: string; hint: string }>; seatsNote?: string }
type ToolModeCopy = { name: string; tagline: string }
type ToolSampleCopy = { title: string; caption: string; tracks?: Record<string, string> }
// 文章实测媒体：图片说明和视频海报随正文配置，旧文章无需填写。
export type ArticleMedia = {
  src: string
  alt: string
  caption: string
  summary?: string
} & (
  | { type: 'image'; width: number; height: number }
  | { type: 'compare'; beforeSrc: string; beforeAlt: string; width: number; height: number }
  | { type: 'audio' }
  | { type: 'video'; poster: string; width: number; height: number; captions?: { src: string; lang: string; label: string }; uploadedAt?: string }
)
// faq 可选：有就在正文后展示完整问答，并输出 FAQPage 结构化数据
// 文章段落可选的表格（对比、规格），渲染在该段落的文字之后；第一列作为行标题
export type ArticleTable = { head: string[]; rows: string[][] }
// seoTitle 只覆盖搜索标题，页面 H1 仍显示完整文章问题。
// steps 只在工具落地页（site.articles 的 landing）用：替换首页的三步流程，写本风格的上传要求和档位；双人风格的落地页必须写（tests/unit/styles.test.ts 核对）
export type ArticleContent = {
  // 导航和页脚可使用比文章标题更短的文字。
  navTitle?: string
  title: string
  seoTitle?: string
  description: string
  // 标题后的第一段直接回答问题，封面说明和内链文字按语言提供。
  intro: string
  coverAlt?: string
  sections: Array<{ h: string; p: string[]; links?: Array<{ article: ArticleKey; label: string }>; media?: ArticleMedia[]; table?: ArticleTable }>
  faq?: Array<{ q: string; a: string }>
  steps?: Array<{ title: string; body: string }>
}
// FAQ 答案可附一条文章链接；锚文本用与文章标题不同的长尾词
type FaqItem = { q: string; a: string; guide?: { article: ArticleKey; label: string } }
// 首页可选转化区块，设为 null 就不渲染。痛点只写不用本站时的麻烦，不提产品；对比逐行写“自己做”和“用本站”，不承诺生成效果
type ProblemBlock = { eyebrow: string; title: string; items: Array<{ title: string; body: string }> }
type WithWithoutBlock = { eyebrow: string; title: string; without: string; with: string; rows: Array<{ without: string; with: string }> }
// 首页规格表：一行一个能直接引用的事实（输入、时长、格式、价格等），AI 回答常照搬这类规格。值从 site 读取或与配置一致；设为 null 就不渲染
type SpecsBlock = { eyebrow: string; title: string; rows: Array<{ label: string; value: string }> }

export function en(s: S) {
  // 列表和普通文章统一指向英文内容。
  const guides = englishGuides(s)
  // 工作台和指南共用时长取整与最低消费说明。
  const minuteRate = (rate: number, min: number) => `${rate} credits per started minute · minimum ${min} credits`
  const k = s.keyword
  // 是否在卖订阅（site.subscriptionsEnabled 且有套餐），决定订阅相关文案是否出现
  const subs = s.subscriptionsEnabled && s.plans.length > 0
  const b = s.brandName
  const { uploadDays, outputDays } = s.retention
  const photoRetention = uploadDays > 0 ? `deleted automatically ${uploadDays} days after upload` : 'kept until you delete them'
  const videoRetention = outputDays > 0 ? `kept for ${outputDays} days after they finish` : 'kept until you delete them'
  const { clarityId, ga4Id, cfBeaconToken, umamiWebsiteId } = s.analytics
  const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`
  const cheapest = [...s.packages].sort((x, y) => x.priceCents - y.priceCents)[0]!
  const typeNames: Record<string, string> = {
    'image/jpeg': 'JPG',
    'image/png': 'PNG',
    'image/webp': 'WebP',
    'audio/mpeg': 'MP3',
    'audio/wav': 'WAV',
    'audio/mp4': 'M4A',
    'audio/flac': 'FLAC',
    'audio/ogg': 'OGG',
    'video/mp4': 'MP4',
  }
  const uploadTypes = s.tool.input.contentTypes.map((t) => typeNames[t] ?? t).join(', ')
  const uploadMb = Math.round(s.tool.input.maxBytes / 1024 / 1024)
  // 每种风格的展示名和一句话介绍；site.styles 加风格时这里补一项（缺了 typecheck 报错），zh.ts 同
  const styles: Record<StyleId, StyleCopy> = {
    [s.styles[0].id]: { name: `${k} Enhance`, tagline: 'Sharp details and natural textures in one click.' },
  }
  const toolModes: Record<ToolModeId, ToolModeCopy> = {
    enhance: { name: 'Smart Enhance', tagline: 'Reduce blur and compression noise.' },
    'upscale-4x': { name: '4x Upscale', tagline: 'Enlarge images for print or web.' },
  }
  const toolSamples: Record<ToolSampleId, ToolSampleCopy> = {
    portrait: {
      title: 'Portrait',
      caption: 'Move the slider across the eyes to compare eyelashes and backlit strands of hair.',
    },
    product: {
      title: 'Product',
      caption: 'Look at the grain of the ear pads and the reflection on the metal rim.',
    },
    landscape: {
      title: 'Landscape',
      caption: 'Compare distant ridgelines, pine needles and the grain of the timber.',
    },
  }
  return {
    styles,
    tool: {
      modes: toolModes,
      samples: toolSamples,
    },
    studio: {
      reward: (n: number, balance: number) => `Welcome bonus +${n} · Balance: ${balance} credits`,
      workspace: 'Workspace',
      drop: 'Drop your file here',
      paste: 'Drag & drop or paste an image',
      preview: 'Preview',
      drag: 'Drag to compare',
      split: 'Slider',
      paired: 'Side by side',
      expand: 'Full screen',
      closeView: 'Exit full screen',
      useSample: 'Use sample',
      zoom: 'Zoom in',
      fit: 'Fit to view',
      restore: 'Draft restored',
      clear: 'Clear file',
      recent: 'Recent files',
      all: 'View all',
      soon: 'Expires soon',
      reuse: 'Process this file again',
      retry: 'Review and retry',
      leave: 'You can leave this page and check progress in My files.',
      or: 'or',
      contents: 'On this page',
      check: 'Check your file and options, or contact support if this continues.',
    },
    showcase: {
      before: 'Before',
      after: 'After',
      sliderLabel: 'Compare before and after',
      play: 'Play comparison',
      pause: 'Pause comparison',
      tryThis: 'Try this sample',
    },
    meta: {
      // 首页 title 不加品牌后缀：品牌通常已含关键词，控制在 60 字符内（seo:check 会校验）
      homeTitle: `${b} – AI Image Enhancer & Upscaler Online`,
      homeDescription: `Sharpen blurry photos and upscale images online with ${b}. Enhance portraits and product photos online. ${subs ? 'Buy credits once or subscribe monthly.' : 'Pay per run with credits that never expire.'}`,
      pricingTitle: `Pricing – ${b}`,
      pricingDescription: subs
        ? `Credit packs and monthly or yearly plans for ${b}. Pack credits never expire, cancel a plan anytime, failed jobs are refunded automatically.`
        : `Simple credit packs for ${b}. Pay once, credits never expire, failed jobs are refunded automatically.`,
      dashboardTitle: `My files – ${b}`,
      privacyDescription: `How ${b} collects, uses and protects the files and account data behind your ${b} workspace.`,
      termsDescription: `The rules for using ${b}: file rights, acceptable use, credits and liability.`,
      refundDescription: `When ${b} returns credits or refunds a credit pack, and how long refunds take to arrive.`,
      reportTitle: `Report content – ${b}`,
      reportDescription: `Report content processed by ${b} that infringes your rights or breaks our policies. We review every report within ${s.takedownSlaHours} hours.`,
      verifyTitle: `Verify Output – Made with ${b}?`,
      verifyDescription: `Check whether a file was made with ${b}. Choose the file and we read its AI label in your browser; the file is never uploaded.`,
      ogImageAlt: `${b}: AI image enhancer and upscaler online`,
      breadcrumbHome: 'Home',
    },
    alt: {
      inputPhoto: `Example input image for ${b}`,
    },
    catalog: {
      product: 'Product', tools: 'Tools', allTools: 'All tools', paid: 'Uses credits', free: 'Free',
      freeTools: 'Free Tools', allFree: 'All free tools', from: (n: number) => `From ${n} credits`,
      allGuides: 'All guides', related: 'Related pages',
      'use-cases': { title: 'Use Cases', all: 'All use cases', intro: `Find the right ${b} tool for your project and see how to use it.` },
      compare: { title: 'Compare', all: 'All comparisons', intro: `Compare ${b} with other tools by features, output quality and cost.` },
      toolsIntro: `Choose a ${b} tool to open its workspace. Check the credit cost before you start.`,
      freeIntro: `Choose a free ${b} tool and open its workspace. These tools use no credits.`,
    },
    nav: {
      features: 'Features',
      examples: 'Examples',
      pricing: 'Pricing',
      signIn: 'Sign in',
      dashboard: 'My files',
      billing: 'Billing',
      settings: 'Settings',
      admin: 'Admin',
      signOut: 'Sign out',
      language: 'Language',
      toggleTheme: 'Toggle theme',
      credits: (n: number) => `${n} credits`,
      menu: 'Menu',
    },
    hero: {
      title: `${k} AI Image Enhancer`,
      subtitle: `Sharpen blurry photos, bring out fine details and upscale up to 4×.`,
      badge: { image: 'Details worth a closer look', audio: 'Every detail deserves to be heard', video: 'Every frame worth a second look' }[s.tool.outputKind],
      original: 'Original',
      aiVersion: 'Enhanced',
      chips: ['Private files', uploadDays > 0 ? `Uploads deleted after ${uploadDays} days` : 'Delete anytime', 'Credits back on failed jobs'],
      creditNote: `Illustrative demo`,
    },
    generator: {
      // 只给读屏用（sr-only），不放关键词，避免隐藏文字堆词
      title: 'Run the tool',
      stepPhoto: s.tool.input.kind === 'image' ? 'Upload image' : 'Upload file',
      dropTitle: s.tool.input.kind === 'audio' ? 'Choose audio' : s.tool.input.kind === 'video' ? 'Choose video' : 'Choose image',
      dropHint: `${uploadTypes} · up to ${uploadMb} MB`,
      guidance: `Choose a file to preview it here.`,
      trySampleLabel: `Try a sample`,
      change: 'Change file',
      photoLeft: 'Image 1',
      photoRight: 'Image 2',
      duoGuidance: 'This mode uses two images: upload one image per slot.',
      uploading: 'Uploading…',
      uploaded: 'File ready',
      stepStyle: `Processing mode`,
      stepLength: 'Quality & tier',
      seconds: (n: number) => `${n} s`,
      full: 'full',
      perMinute: (n: number) => `${n} credits/min`,
      minuteRate,
      creditsLabel: (n: number) => `${n} credits`,
      consent: `I have permission to process this file and agree to the usage rules.`,
      consentSeats: 'I own every uploaded file or have permission to process them, and they follow our acceptable use policy.',
      optional: 'Optional',
      addPhoto: 'Add an image',
      removePhoto: 'Remove image',
      ctaSignUp: `Sign in to continue`,
      ctaGenerate: (n: number) => `Process now · ${n} credits`,
      ctaBuy: 'Get credits to continue',
      ctaBuyPack: (credits: number, price: string) => `Get ${credits} credits · ${price}`,
      seePacks: 'See all packs',
      balance: (n: number) => `Balance: ${n} credits`,
      needMore: (n: number) => `You need ${n} more credits for this option.`,
      needPhoto: 'Choose a file or a sample first.',
      needConsent: 'Please confirm file rights first.',
      // 生成器的登录弹窗
      signInTitle: 'Sign in to start',
      signInBody: 'Your selected file and options stay ready while you sign in.',
      close: 'Close',
      queued: 'In the queue…',
      processing: `Processing your file…`,
      succeeded: 'Your result is ready',
      failed: 'This job failed.',
      refunded: 'The credits have been returned to your balance.',
      download: 'Download result',
      viewAll: 'Open My files',
      makeAnother: 'Process another',
      aiNotice: 'This output is AI-generated. Review before commercial publication.',
      expiresOn: (date: string) => `Download it before ${date}. Outputs are deleted automatically after that.`,
      draftKept: `Drafts stay in this browser for up to 24 hours.`,
      guestPrice: (credits: number, price: string) => `This run uses ${credits} credits · packs from ${price}`,
      phoneOpen: `Upload from phone`,
      phoneTitle: 'Upload from your phone',
      phoneHelp: 'Point your phone camera at the code and open the link, then pick or take a photo. No sign-in needed on your phone.',
      phoneWaiting: 'Waiting for your file…',
      phoneExpiresIn: (time: string) => `Code expires in ${time}`,
      phoneExpired: 'This code has expired.',
      phoneRenew: 'Get a new code',
      phoneCancel: 'Cancel',
      phoneLinkLabel: 'Or open this link on your phone',
    },
    phoneUpload: {
      title: 'Upload from your phone',
      noToken: 'Scan the code shown on your computer to start.',
      choose: 'Choose or take a photo',
      uploading: 'Sending to your computer…',
      done: 'File sent to your computer. You can close this page.',
    },
    madeWith: {
      eyebrow: 'Before & After',
      title: 'See the details that get lost',
      body: 'Drag to compare two versions of each photo. Viewing these demos uses no credits.',
      photoLabel: 'Original',
      resultLabel: 'Enhanced',
    },
    problem: {
      eyebrow: 'Why manual editing stalls',
      title: 'Fixing low-resolution images by hand takes too long',
      items: [
        { title: 'Sharpen filters create halos', body: 'Traditional unsharp masks amplify JPEG artifacts and noise instead of recovering real texture.' },
        { title: 'Desktop suites are heavy', body: 'Installing plug-ins, tuning sliders and exporting batch files eats up time for a quick fix.' },
        { title: 'Compression ruins small details', body: 'Screenshots, old scans and social exports lose fine edges the moment you zoom in or print.' },
      ],
    } as ProblemBlock | null,
    withWithout: {
      eyebrow: 'Side by side',
      title: `Manual retouching vs. ${b}`,
      without: 'Manual retouching',
      with: `With ${b}`,
      rows: [
        { without: 'Install heavy software and plug-ins', with: 'Runs directly in your browser' },
        { without: 'Tweak denoise and sharpen sliders per photo', with: 'One-click AI image enhancer presets' },
        { without: 'Halos and blocky edges when scaling up', with: 'Clean detail via AI image upscaler' },
        { without: 'Manual file cleanup', with: 'Private storage with automatic expiry' },
      ],
    } as WithWithoutBlock | null,
    // 首页关键词区块（one-page SEO）
    howTo: {
      eyebrow: 'How it works',
      title: `Three steps to a clearer image`,
      steps: [
        { title: 'Upload an image or pick a sample', body: `Drop a ${uploadTypes} file up to ${uploadMb} MB into the workspace or select “Use sample” below the preview.` },
        { title: 'Choose a processing mode', body: 'Enhance a blurry photo or upscale it for a larger print. Check the credit cost before you start.' },
        { title: 'Compare and download', body: 'Zoom in to check details side by side, then download your result now or later from My Files.' },
      ],
      cta: 'Try it in the workspace',
      guide: 'Read the step-by-step guide',
    },
    whatIs: {
      eyebrow: 'About the tool',
      title: `What is ${b}?`,
      paragraphs: [
        `${b} is an online AI image enhancer and upscaler. Reduce blur and compression noise in photos, or enlarge a product shot for your store or a print.`,
        `Choose a mode to see the credit cost upfront. Processing continues in the cloud if you close the tab. Find the result later in My Files.`,
      ],
      guide: `Read the full ${k} guide`,
    },
    specs: {
      eyebrow: 'At a glance',
      title: `${b} specs`,
      rows: [
        { label: 'Input', value: `${uploadTypes}, up to ${uploadMb} MB` },
        { label: 'Modes', value: s.tool.modes.map((m) => toolModes[m.id].name).join(', ') },
        { label: 'Output', value: `${[...new Set(s.tool.modes.flatMap((m) => m.outputs.map((o) => o.format)))].join(', ')}, no visible watermark` },
        { label: 'Price', value: `Packs from ${usd(cheapest.priceCents)} for ${cheapest.credits} credits` },
        { label: 'Credits', value: subs ? 'Pack credits never expire; plan credits refresh monthly' : 'Never expire, no subscription' },
        { label: 'Privacy', value: `Uploads ${photoRetention}; outputs ${videoRetention}` },
        { label: 'Failed jobs', value: 'Credits refunded automatically' },
      ],
    } as SpecsBlock | null,
    features: {
      eyebrow: 'Features',
      title: `Your files, from upload to download`,
      items: [
        { title: 'Work in your browser', body: 'Drop in a file, paste an image or upload from your phone without installing an app.' },
        { title: 'Keep working', body: 'Close the tab while your image processes. Check progress in My Files.' },
        { title: 'Compare details', body: 'Inspect fine detail side by side before downloading your finished file.' },
        { title: 'No watermark', body: 'Download clean files ready for storefronts, decks, print or social media.' },
        { title: 'Private by default', body: `Uploads are stored privately, used only for your job and ${photoRetention}.` },
        {
          title: 'Failed jobs refunded',
          body: subs
            ? 'Credit packs never expire and plans can be canceled anytime. If a job fails, the credits go straight back to your balance.'
            : 'Credits never expire. If a job fails, the credits go straight back to your balance.',
        },
      ],
    },
    ideas: {
      eyebrow: 'Use cases',
      title: 'Where teams and creators use it',
      items: [
        { title: 'E-commerce product photos', body: 'Clean up supplier thumbnails and upscale catalog images so every listing looks sharp on retina screens.' },
        { title: 'Portrait & photo restoration', body: 'Recover clarity on soft portraits, old family scans and compressed messaging app photos.' },
        { title: 'Marketing & design assets', body: 'Enlarge screenshots, hero visuals and social graphics without jagged edges or pixelation.' },
      ],
      cta: 'Open the workspace',
    },
    pricing: {
      eyebrow: 'Pricing',
      title: `${b} pricing`,
      subtitle: subs
        ? 'Buy a credit pack that never expires, or subscribe for a fresh monthly credit allowance.'
        : 'Simple credit packs with no subscription and no expiry.',
      popular: 'Recommended',
      // 锚定价（site.packages[].anchorPriceCents）的划线原价和折扣
      was: 'Regular price',
      save: (percent: number) => `Save ${percent}%`,
      buy: 'Buy credits',
      buying: 'Opening checkout…',
      returnedNotice: 'If you didn’t complete payment, no charge was made. You can continue whenever you’re ready.',
      // 后台“暂停收款”打开时代替购买按钮和价格说明
      paused: 'Payments opening soon',
      pausedNote: 'We’re finishing setup with our payment partner, so purchases aren’t open yet. Check back soon.',
      // 单积分价格按实际收费周期计算，四位小数为近似展示值。
      imageCount: (n: number) => `${n} ${n === 1 ? 'image' : 'images'}`,
      perCredit: (price: string) => `About ${price} / credit`,
      credits: (n: number) => `${n} credits`,
      estimate: ({ count, unit }: { count: number; unit: PricingEstimate['unit'] }) => {
        const labels: Record<PricingEstimate['unit'], [string, string]> = {
          minute: ['minute of audio', 'minutes of audio'],
          file: ['file', 'files'],
          image: ['image', 'images'],
          video: ['video', 'videos'],
        }
        const [singular, plural] = labels[unit]
        return `About ${count} ${count === 1 ? singular : plural}`
      },
      makes: (items: { videos: number; seconds: number }[]) =>
        `Makes ${items.map((i) => `${i.videos} × ${i.seconds}s`).join(' or ')} ${items.length === 1 && items[0]!.videos === 1 ? 'video' : 'videos'}`,
      bullets: ['Credits never expire', 'All processing modes', 'Clean download, no watermark', 'Credits returned for failed jobs'],
      note: 'Prices in USD. Taxes are calculated at checkout by our payment partner.',
      waffo: {
        title: 'Secure checkout',
        preview: 'Preview only · No real charges',
        description: 'Waffo processes payments as the merchant of record. You enter your card details on Waffo’s encrypted checkout page. We never receive or store your full card number.',
        encrypted: 'Encrypted payment',
        cards: 'Card details handled by Waffo',
        credits: 'Credits returned if processing fails',
        visa: 'VISA', mastercard: 'Mastercard', applePay: 'Apple Pay', googlePay: 'Google Pay',
        availability: 'Available methods vary by region and device.',
      },
      // 价格页底部的教程链接
      guide: `Before you buy: how to get the best results with ${b}`,
      packages: {
        starter: { name: 'Starter', tagline: 'Try it on a few files' },
        party: { name: 'Pro', tagline: 'Best for regular projects' },
        squad: { name: 'Studio', tagline: 'For creators and teams' },
      } as Record<string, { name: string; tagline: string }>,
      // 订阅套餐（site.plans）
      plansTitle: 'Subscriptions',
      plansBody: 'Credits are added at the start of every month of your plan and expire when that month ends. Cancel anytime and keep your plan until the period ends.',
      packsTitle: 'Credit packs',
      perMonth: '/ month',
      perYear: '/ year',
      monthlyCredits: (n: number) => `${n} credits every month`,
      yearlyMonthly: (price: string) => `${price} / month, billed yearly`,
      subscribe: 'Subscribe',
      planBullets: ['Credits refresh every month', 'All processing modes', 'Clean download, no watermark', 'Cancel anytime'],
      plans: {
        monthly: { name: 'Monthly', tagline: 'Flexible, cancel anytime' },
        yearly: { name: 'Yearly', tagline: 'Best value for regular users' },
      } as Record<string, { name: string; tagline: string }>,
      renewalNote: 'Subscriptions renew automatically at the price shown until you cancel. Unused monthly credits do not roll over.',
    },
    faq: {
      title: 'Questions, answered',
      groups: [
        {
          title: 'Using the tool',
          items: [
            {
              q: `What is ${b}?`,
              a: `${b} is an online AI image enhancer and upscaler that restores sharp detail from blurry or low-resolution photos right in your browser.`,
              guide: { article: 'trend', label: `When to enhance or upscale an image` },
            },
            {
              q: 'Which files work best?',
              a: `Any ${uploadTypes} image up to ${uploadMb} MB. For best results, choose the original file rather than a screenshot.`,
              guide: { article: 'howTo', label: `Tips for sharper results with ${b}` },
            },
            { q: 'How long does processing take?', a: 'Most jobs finish quickly in our cloud queue. You can close the page and download finished results anytime from My files.' },
            { q: 'Can I test it before uploading my own file?', a: 'Drag the slider to compare sample details without using credits. Processing a sample uses the credits shown for your mode.' },
          ] as FaqItem[],
        },
        {
          title: 'Credits and billing',
          items: [
            {
              q: 'How do credits work?',
              a: subs
                ? 'Credits from packs never expire; subscription credits are added every month and expire at the end of that month. Jobs use the credits that expire soonest first, and credits are refunded automatically if a job fails.'
                : 'Credits are bought in packs, never expire and are refunded automatically if a job fails.',
            },
            ...(subs
              ? [{ q: 'How do I cancel my subscription?', a: 'Open My account → Billing and choose Cancel renewal. You won’t be charged again, and your plan and credits stay available until the end of the current period.' }]
              : []),
          ] as FaqItem[],
        },
        {
          title: 'File privacy',
          items: [
            { q: 'What happens to my uploaded files?', a: `Uploads are private, used only for your job and ${photoRetention}. Processed outputs are ${videoRetention}. Deleting your account removes everything right away.` },
          ] as FaqItem[],
        },
      ],
    },
    finalCta: {
      title: `Bring the details back into focus`,
      body: 'Upload your own photo or explore a sample first.',
      cta: 'Back to workspace',
    },
    footer: {
      statement: `Private file processing in your browser and the cloud.`,
      resources: 'Resources',
      legal: 'Legal',
      privacy: 'Privacy Policy',
      terms: 'Terms of Service',
      refund: 'Refund Policy',
      report: 'Report content',
      verify: 'Verify a video',
      rights: `© ${new Date().getFullYear()} ${b}. All rights reserved.`,
      // 页脚“问问 AI”：llms.txt 链接 + 几个带预填提问的 AI 按钮
      agentDocs: 'AI & agent docs',
      askAi: `See what ChatGPT, Claude, Perplexity, Gemini or Grok say about ${b}.`,
      askAiLabel: (ai: string) => `Ask ${ai} about ${b}`,
      askAiPrompt: (url: string, llms: string) => `What is ${b} (${url})? Summarize what it does, how pricing works and who it is for. Site summary for AI: ${llms}`,
    },
    // 右下角反馈浮窗（components/FeedbackWidget.tsx）
    feedback: {
      desktopButton: 'Feedback',
      button: 'Feedback',
      eyebrow: 'Product feedback',
      title: 'Send feedback',
      body: 'Tell us what happened or share an idea. For billing questions, include your order ID. Leave an email if you need a reply.',
      typeLegend: 'Feedback type',
      types: { idea: 'Idea', bug: 'Bug', praise: 'Praise', other: 'Other' } as Record<string, string>,
      message: 'Your message',
      placeholder: 'What worked, what didn’t, what you wish existed…',
      email: 'Email or handle',
      optional: 'optional',
      emailPlaceholder: 'So we can reply (optional)',
      send: 'Send feedback',
      sentTitle: 'Thanks, message received',
      sentBody: 'Every message gets read. If you left an email, we may reply.',
      done: 'Done',
      close: 'Close feedback dialog',
      discardDraft: 'Discard draft',
      draftSaved: 'Draft saved',
    },
    support: { label: 'Help & support' },
    // 统计同意横幅：配置了 GA4 或 Clarity 时出现；bodyOptOut 用于默认开启统计 Cookie 的地区（从页脚打开时）
    consent: {
      title: 'Analytics cookies',
      body: clarityId
        ? `We use ${ga4Id ? 'Google Analytics, ' : ''}Microsoft Clarity session recordings and a first-party referral cookie to see how the site is used. Until you accept, Clarity records without cookies and nothing else is set; change it any time under “Cookie settings”.`
        : 'We use Google Analytics and a first-party referral cookie to see how the site is used. Nothing is set unless you accept; change it any time under “Cookie settings”.',
      bodyOptOut: clarityId
        ? `Analytics cookies are on by default in your region. We use ${ga4Id ? 'Google Analytics, ' : ''}Microsoft Clarity session recordings and a first-party referral cookie to see how the site is used. Choose “Reject” to turn them off; Clarity then records without cookies.`
        : 'Analytics cookies are on by default in your region. We use Google Analytics and a first-party referral cookie to see how the site is used. Choose “Reject” to turn them off.',
      learnMore: 'Privacy Policy',
      accept: 'Accept',
      reject: 'Reject',
      settings: 'Cookie settings',
      // × 只收起本次，不记录选择
      dismiss: 'Dismiss',
    },
    signIn: {
      title: `Sign in to ${b}`,
      body: 'Use your Google account or your email. New here? An account is created automatically.',
      google: 'Continue with Google',
      // 邮箱验证码登录
      or: 'or',
      emailLabel: 'Email',
      sendCode: 'Email me a sign-in code',
      codeSent: (email: string) => `We sent a 6-digit code to ${email}. It expires in 10 minutes.`,
      codeLabel: 'Sign-in code',
      verify: 'Sign in',
      resend: 'Send a new code',
      resendIn: (seconds: number) => `Send a new code in ${seconds}s`,
      useOther: 'Use a different email',
      devTitle: 'Developer login (local only)',
      devEmail: 'Email',
      devSubmit: 'Sign in as this email',
      legal: 'By continuing you agree to our Terms of Service and Privacy Policy.',
      legalParts: {
        prefix: 'By continuing you agree to our ',
        terms: 'Terms of Service',
        and: ' and ',
        privacy: 'Privacy Policy',
        suffix: '.',
      },
      notConfigured: 'Google sign-in is not configured yet.',
    },
    dashboard: {
      title: 'My account',
      tabs: { videos: 'My files', billing: 'Billing', settings: 'Settings' },
      buyCredits: 'Buy credits',
      newVideo: `New task`,
      empty: `Your finished files will appear here. Start with a file or a sample.`,
      status: { queued: 'Queued', processing: 'Processing', succeeded: 'Ready', failed: 'Failed', expired: 'Expired', removed: 'Removed' } as Record<string, string>,
      refundedNote: 'Credits refunded',
      delete: 'Delete',
      confirmDelete: `Delete this file permanently?`,
      download: 'Download',
      seconds: (n: number) => `${n} s`,
      expired: 'The retention period ended and this file was deleted.',
      removed: 'Removed after a content report',
      expiresOn: (date: string) => `Available until ${date}`,
      share: 'Share',
      confirmShare: 'Create a public link to this video? Anyone with the link can watch it. Your name and email are not shown, and you can stop sharing at any time.',
      sharedNote: 'Anyone with the link can watch this video.',
      openSharePage: 'Open page',
      copyLink: 'Copy link',
      linkCopied: 'Copied',
      copyPrompt: 'Copy this link:',
      stopSharing: 'Stop sharing',
      confirmStopSharing: 'Stop sharing? The current link will stop working for everyone.',
    },
    billing: {
      orders: 'Orders',
      ledger: 'Credit history',
      noOrders: 'No orders yet.',
      noLedger: 'No credit activity yet.',
      expiring: (credits: number, date: string) => `${credits} ${credits === 1 ? 'credit expires' : 'credits expire'} on ${date}.`,
      expiringHint: 'Renders use the credits that expire soonest first.',
      columns: { date: 'Date', pack: 'Pack', amount: 'Amount', status: 'Status', change: 'Change', reason: 'Reason' },
      orderStatus: { pending: 'Pending', paid: 'Paid', partially_refunded: 'Partially refunded', failed: 'Failed', refunded: 'Refunded', canceled: 'Canceled' } as Record<string, string>,
      refundedLine: (amount: string, credits: number) => `Refunded ${amount} · ${credits} credits`,
      details: 'Details',
      loadMore: 'Load more',
      order: {
        title: 'Order details',
        back: 'Back to billing',
        orderId: 'Order ID',
        status: 'Status',
        pack: 'Pack',
        price: 'Price',
        amountPaid: 'Amount paid',
        refunded: 'Refunded',
        created: 'Created',
        paidAt: 'Paid on',
        refundedAt: 'Refunded on',
        provider: 'Payment processor',
        providers: { waffo: 'Waffo', dodo: 'Dodo Payments', stripe: 'Stripe', mock: 'Test checkout' } as Record<string, string>,
        print: 'Print',
        invoiceNote: 'Payments are handled by our payment processor as the merchant of record, and it emails your receipt or tax invoice. Can’t find it? Include this order ID and your email in Feedback.',
        mockNote: 'This is a test order from the local mock checkout. No money was charged and no invoice is issued.',
        unpaidNote: 'This order was not paid. If you were charged anyway, include this order ID and your email in Feedback.',
      },
      reasons: {
        purchase: 'Credit purchase',
        generation: 'File processing',
        generation_refund: 'Failed task refund',
        order_refund: 'Order refunded',
        admin_adjust: 'Adjustment by support',
        expire: 'Credits expired',
        redeem: 'Redeem code',
        referral: 'Referral reward',
        referral_refund: 'Referral reward reversed (order refunded)',
        signup_bonus: 'Welcome bonus',
        account_deleted: 'Account deleted',
        subscription: 'Subscription credits',
      } as Record<string, string>,
      subscription: {
        title: 'Subscription',
        status: { active: 'Active', past_due: 'Payment failed', canceled: 'Canceled', expired: 'Ended' } as Record<string, string>,
        monthlyCredits: (n: number) => `${n} credits every month`,
        renewsOn: (date: string, price: string) => `Renews on ${date} for ${price}.`,
        endsOn: (date: string) => `Canceled. Your plan stays active until ${date} and you won’t be charged again.`,
        ended: (date: string) => `Ended on ${date}.`,
        nextGrant: (date: string) => `Next monthly credits on ${date}.`,
        pastDue: 'Your renewal payment failed. Update your payment method to keep your plan; the payment will be retried automatically.',
        cancel: 'Cancel renewal',
        confirmCancel: 'Cancel renewal? You keep your plan and credits until the end of the current period.',
        resume: 'Keep my plan',
        resumeInPortal: 'Changed your mind? Open Manage payment to resume your plan.',
        portal: 'Manage payment',
        seePlans: 'See plans',
      },
    },
    settings: {
      profile: 'Profile',
      email: 'Email',
      memberSince: 'Member since',
      signOut: 'Sign out',
      dataTitle: 'Your data',
      dataBody: 'Download a JSON copy of your account, orders, credit history, uploads, generations, messages and reports. Media files are not included. Download them from your dashboard while they are kept.',
      dataButton: 'Export my data',
      dangerTitle: 'Delete account',
      dangerBody: 'Deletes your uploads and results and signs you out everywhere. Remaining credits are forfeited. Order records are kept for accounting. Signing up again with the same email does not include the sign-up bonus.',
      confirmLabel: 'Type DELETE to confirm',
      deleteButton: 'Delete my account',
      redeemTitle: 'Redeem a code',
      redeemBody: 'Have a promo or gift code? Enter it to add credits to your account. Each code can be used once per account.',
      redeemButton: 'Redeem',
      redeemSuccess: (credits: number, expires: string | null) =>
        `Added ${credits} ${credits === 1 ? 'credit' : 'credits'}${expires ? `, valid until ${expires}` : ''}.`,
      referralTitle: 'Invite friends',
      referralBody: (credits: number) =>
        `Share your link. When a friend signs up through it and makes their first purchase, you get ${credits} ${credits === 1 ? 'credit' : 'credits'}. If that order is refunded, the reward is taken back.`,
      referralCopy: 'Copy link',
      referralCopied: 'Copied',
      referralStats: (invited: number, rewarded: number, credits: number) =>
        `Signed up: ${invited} · Purchased: ${rewarded} · Credits earned: ${credits}`,
    },
    checkout: {
      successTitle: 'Payment received',
      pendingTitle: 'Confirming your payment…',
      pendingBody: 'This usually takes a few seconds. You can keep this tab open.',
      failedTitle: 'Payment was not completed',
      failedBody: 'No charge was made. You can try again from the pricing page.',
      added: (n: number) => `${n} credits were added to your balance.`,
      slowBody: 'Still waiting for the payment provider. Credits will appear automatically; if they don’t within an hour, contact support with your order ID.',
      orderId: 'Order ID',
      start: 'Start creating',
      backToPricing: 'Back to pricing',
      signInButton: 'Sign in to check order',
      refreshStatus: 'Refresh status',
      timeoutBody: 'Confirmation is taking longer than expected. Save your order ID below and tap refresh, or contact support if credits don’t appear.',
      mockTitle: 'Test checkout',
      mockBody: 'This is the local mock payment provider. Nothing is charged.',
      mockPay: 'Simulate successful payment',
      mockFail: 'Simulate failed payment',
    },
    verify: {
      title: 'Verify a video',
      body: `Check whether a video was made with ${b}. Every video we generate carries a machine-readable AI label in its file metadata. Choose a file and your browser looks for that label, then we confirm it against our records. The file is read on your device and is never uploaded.`,
      choose: 'Choose a video file',
      checking: 'Checking…',
      foundTitle: `Made with ${b}`,
      foundBody: 'This video carries our AI label and the label matches a video we generated.',
      foundByIdBody: 'This ID matches a video we generated. Choose the file to check that it carries our label.',
      fields: { generator: 'Generator', model: 'Model', created: 'Created', id: 'Video ID' },
      notFoundTitle: 'No matching record',
      notFoundBody: 'The label points to a video we have no record of. It may have been deleted, or the label may have been copied from another file.',
      noMarkerTitle: 'No AI label found',
      noMarkerBody: `We did not find a ${b} AI label in this file. Videos that a platform re-compressed or re-uploaded usually lose their metadata, so this does not prove the video is real or made by someone else.`,
      readError: 'We could not read this file. Choose an MP4 video.',
      lookupError: 'We could not reach our records right now. Please try again in a minute.',
      caveat: 'The label is metadata: it can be removed, and it can be copied onto another file. A match shows the label belongs to a real generation, not that the pictures are unchanged.',
    },
    report: {
      title: 'Report content or request removal',
      body: `If content made with ${b} shows you without your consent, involves a minor, impersonates someone or infringes your rights, tell us here. A person reviews every report and qualifying content is removed within ${s.takedownSlaHours} hours. Removed photos are blocked from being uploaded again.`,
      name: 'Your full name',
      signature: 'Electronic signature (type your full name)',
      email: 'Email we can reach you at',
      contentRef: 'Where is the content?',
      contentRefHint: 'Paste a link or the file name (downloaded files contain an ID such as gen_…), or describe where you saw it.',
      reason: 'Reason',
      reasons: {
        intimate: 'Intimate or sexual content without consent',
        impersonation: 'Impersonation or a deceptive deepfake',
        minor: 'It shows a minor',
        copyright: 'Copyright or trademark',
        other: 'Something else',
      } as Record<string, string>,
      details: 'Details (optional)',
      isDepicted: 'I am the person shown, or I am authorised to act on their behalf.',
      attest: 'I believe in good faith that this content was made or shared without the consent of the person shown, and the information in this report is accurate.',
      submit: 'Send report',
      sent: (id: string) => `Report received. Your reference is ${id}. We may contact you at the email above if we need more information.`,
      urgent: 'If someone is in immediate danger, contact local emergency services. Child sexual abuse material should also be reported to the NCMEC CyberTipline or your national hotline.',
      cybertip: 'NCMEC CyberTipline',
    },
    // 成片公开分享页 /v/<id>
    share: {
      title: `An AI video made with ${b}`,
      goneTitle: `Video unavailable – ${b}`,
      description: `Watch this AI-generated ${k} video, then turn one photo into your own.`,
      heading: `Made with ${b}`,
      body: `This ${k} video was generated by AI from a single photo. Upload yours to make your own.`,
      disclosure: 'This video is AI-generated and does not show real events.',
      cta: 'Make your own',
      reportPrompt: 'Shows you without consent or breaks our rules?',
      report: 'Report this video',
      gone: { missing: 'This link doesn’t work', expired: 'This video has expired', removed: 'This video was removed' },
      goneBody: 'The video may have been deleted or expired, or its owner stopped sharing it.',
    },
    common: {
      loading: 'Loading…',
      // 示例视频右上角的声音开关
      unmute: 'Play sound',
      mute: 'Mute',
      retry: 'Try again',
      home: 'Back to home',
      notFoundTitle: 'Page not found',
      notFoundBody: 'The page you are looking for does not exist or has moved.',
      errorTitle: 'Something went wrong',
      errorBody: `Please try again. If it keeps happening, email ${s.supportEmail}.`,
      errorRef: (id: string) => `Error ID: ${id} (include it when you contact us)`,
      signInRequired: 'Please sign in to continue.',
      lastUpdated: 'Last updated',
      aiGenerated: 'AI-generated',
      breadcrumb: 'Breadcrumb',
      maintenance: 'We’re doing some maintenance. New tasks and purchases are paused for a short while; your files and credits are safe.',
    },
    // 文章列表页 /guides
    guides: {
      nav: 'Guides',
      copySection: 'Copy section link',
      copyManually: 'Copy this section URL',
      ...guides.index,
      tryNow: 'Try it now',
      related: 'Related guides',
      styleDemo: `See the ${k} routine in action`,
      faqTitle: 'FAQ',
      otherStyles: `More ${k} styles`,
    },
    errors: {
      unauthorized: 'Please sign in first.',
      insufficient_credits: 'Not enough credits for this task.',
      invalid_code: 'This code is invalid or has expired.',
      code_used_up: 'This code has been fully redeemed.',
      already_redeemed: 'You have already redeemed this code.',
      too_many_active_jobs: 'You already have 3 active tasks. Please wait for one to finish.',
      maintenance: 'We’re doing some maintenance. Please try again in a little while.',
      checkout_paused: 'Payments aren’t open yet. Please check back soon.',
      daily_limit: 'We’ve hit today’s rendering capacity. Please try again tomorrow; your credits were not used.',
      rate_limited: 'Too many requests. Please wait a minute and try again.',
      file_too_large: `That file is larger than ${uploadMb} MB.`,
      media_too_long: s.tool.input.maxDurationSeconds
        ? `That file exceeds the ${s.tool.input.maxDurationSeconds}-second limit.`
        : 'That file exceeds the duration limit.',
      photo_too_small: `That image is too small. Please use one at least ${s.tool.input.imageConstraints?.minSide ?? s.upload.minSide} px on its shorter side.`,
      photo_bad_ratio: `That image is too narrow or too wide. Please pick one whose long side is at most ${s.tool.input.imageConstraints?.maxRatio ?? s.upload.maxRatio}× its short side.`,
      heic_unsupported: 'Your browser cannot decode HEIC photos directly. Please convert the photo to JPG or PNG (or use Safari on iPhone/Mac) and try again.',
      length_required: 'Your browser sent the file in a way we can’t accept. Please try again in another browser.',
      unsupported_file_type: `Please upload a supported file (${uploadTypes}).`,
      invalid_upload: 'Please upload your file again.',
      invalid_mode: 'That processing mode isn’t available. Please pick another one.',
      invalid_style: 'That style isn’t available. Please pick another one.',
      invalid_seat: 'One of the extra photos can’t be used. Please add it again.',
      duplicate_photo: 'Each person needs their own photo. Use a different photo for each seat.',
      seats_unsupported: 'Extra people aren’t available right now. Remove the extra photos and try again.',
      queue_unavailable: 'Our render queue is busy. Your credits were returned; please try again.',
      payment_not_configured: 'Payments are not available right now.',
      payment_provider_error: 'The payment provider did not respond. Please try again.',
      invalid_email: 'Please enter a valid email address.',
      too_soon: 'A code was just sent. Please wait a minute before asking for another.',
      too_many_codes: 'Too many codes were sent to this email. Please try again in an hour.',
      email_signin_unavailable: 'Email sign-in is not available right now. Please continue with Google.',
      email_send_failed: 'We couldn’t send the email. Please try again in a moment.',
      invalid_message: 'Please write between 10 and 5000 characters.',
      generation_in_progress: 'This file is still processing.',
      google_not_configured: 'Google sign-in is not configured.',
      oauth_state: 'Sign-in expired. Please try again.',
      oauth_failed: 'Google sign-in failed. Please try again.',
      network_error: 'Network error. Check your connection and try again.',
      content_rejected: 'This photo can’t be used. Choose a different photo that follows our content rules.',
      content_rejected_minor_safety: 'This photo may not meet our child safety guidelines. Please choose another photo. No credits were charged.',
      content_rejected_nudity_or_sexual: 'This photo may contain nudity or sexual content. Please choose another photo. No credits were charged.',
      content_rejected_graphic_violence: 'This photo may show graphic violence or self-harm. Please choose another photo. No credits were charged.',
      moderation_unavailable: 'We couldn’t check this photo right now. Please try again in a minute.',
      moderation_not_configured: 'Uploads are temporarily unavailable.',
      captcha_required: 'Please complete the verification.',
      captcha_failed: 'Verification failed. Please try again.',
      captcha_unavailable: 'The verification service is unavailable. Please try again.',
      captcha_not_configured: `Verification is not available. Please email ${s.supportEmail} instead.`,
      media_expired: 'This file has expired and was deleted.',
      subscription_exists: 'You already have an active subscription. Manage it under My account → Billing.',
      subscription_active: 'Cancel your subscription renewal under Billing before deleting your account.',
      subscription_not_found: 'No active subscription was found.',
      subscription_resume_in_portal: 'Open Manage payment to resume your plan.',
      subscription_portal_unsupported: 'Payment management isn’t available for this subscription. Please contact support.',
      subscription_cancel_unsupported: 'This subscription can’t be canceled here. Please contact support.',
      media_removed: 'This file was removed after a content report.',
      share_rejected: 'The preview image didn’t pass our content check. This share link couldn’t be created.',
      share_rejected_minor_safety: 'The preview image may not meet our child safety guidelines. Please choose another video to share.',
      share_rejected_nudity_or_sexual: 'The preview image may contain nudity or sexual content. Please choose another video to share.',
      share_rejected_graphic_violence: 'The preview image may show graphic violence or self-harm. Please choose another video to share.',
      invalid_report: 'Please fill in every required field, sign and confirm the statement.',
      consent_required: 'Please confirm the consent box before generating.',
      not_found: 'We couldn’t find that. It may belong to a different account.',
      handoff_expired: 'This code has expired. Get a new one on your computer.',
      handoff_used: 'A photo was already sent with this code.',
      internal_error: 'Unexpected error. Please try again.',
      account_disabled: `This account has been disabled. Email ${s.supportEmail} if you think this is a mistake.`,
      account_conflict: `This email is linked to a different Google account. Sign in with that account, or email ${s.supportEmail} for help.`,
    } as Record<string, string>,
    legal: {
      updated: '2026-10-21',
      privacy: {
        title: 'Privacy Policy',
        sections: [
          { h: 'What we collect', p: [`When you sign in with Google we receive your name, email address and profile picture from Google; when you sign in with an email code we only receive your email address. We store the files you upload and the results you request. Payment details are handled by our payment partner; ${b} never sees your card number.`] },
          { h: 'How we use it', p: ['Your upload is used only to process your request. We use your email to operate your account, send receipts and service notices (such as when a report you filed is resolved) and answer support requests. We do not send marketing email. We do not sell personal data and do not use your photos to train models.'] },
          { h: 'Storage and retention', p: [`Files are stored with our infrastructure provider in encrypted form. Uploaded files are ${photoRetention} and results are ${videoRetention}, unless you delete them or your account sooner. Order and payment records are kept as required for tax and accounting. When you delete your account we keep only a one-way hash of your email address, so the same email cannot claim the sign-up bonus twice.`, 'A photo you pick before signing in or buying credits is kept only in your browser and deleted once a render starts or after 24 hours. A photo sent from your phone by QR code passes through our server: it is deleted as soon as it reaches your computer and kept for 1 hour at most.'] },
          { h: 'Safety checks', p: ['We may use Cloudflare Workers AI to check uploaded photos, QR transfers and share previews for nudity, sexual content, child safety risks and graphic violence before storage. The check runs only to enforce our rules, and its result is not used for anything else. Public forms are protected by a bot-detection service that may process your IP address and browser signals. Finished videos may be checked in the same way: a few still frames are taken from the video and sent to the classifier before the video is delivered, and a video that fails the check is not delivered and its credits are refunded.'] },
          {
            h: 'Cookies and analytics',
            p: [
              'The site uses a few cookies and similar browser storage that it needs to work, such as your sign-in session and your light or dark theme preference.',
              'We also set a first-party cookie (vt_attr, kept for 90 days) that records how you first and most recently reached us, such as a referring website or campaign link. We use it only to see which channels lead to sign-ups and purchases, and we do not share it with advertising networks.' +
                (ga4Id || clarityId ? ' It is only set while analytics cookies are on, and turning them off deletes it.' : ''),
              ga4Id || clarityId
                ? 'If you visit from the European Economic Area, the United Kingdom or Switzerland, or we cannot tell where you are visiting from, analytics cookies stay off until you accept them in the banner. Elsewhere they are on by default. Wherever you are, you can turn them on or off at any time under “Cookie settings” in the footer; turning them off deletes them.'
                : '',
              s.referralRewardCredits > 0
                ? 'If you open a friend’s invite link, we set a cookie (vt_ref, kept for up to 30 days and removed once you sign up) so the invite can be credited. To prevent abuse of invite rewards, we store a salted hash of your IP address with the invite, not the address itself. Neither of you can see the other’s account details.'
                : '',
              ga4Id || cfBeaconToken || umamiWebsiteId || clarityId ? '' : 'We do not use third-party analytics or advertising cookies.',
              cfBeaconToken ? 'We count page views with Cloudflare Web Analytics, which does not use cookies or track you across websites.' : '',
              umamiWebsiteId
                ? 'We count visits with Umami, a cookie-free analytics tool loaded from our own domain. It does not set cookies or store your IP address; your IP address is only used to determine your country and to count unique visits.'
                : '',
              clarityId
                ? 'We use Microsoft Clarity to understand how visitors use the site through heatmaps and session recordings of clicks, scrolling and page changes. Text you type into forms is masked and not recorded. While analytics cookies are off, Clarity sets no cookies and cannot link one page view to the next; while they are on, it sets cookies (such as _clck and _clsk) to connect your visits. Microsoft processes this data, including your IP address and device information, on our behalf. Turning analytics cookies off under “Cookie settings” in the footer deletes these cookies.'
                : '',
              ga4Id
                ? 'While analytics cookies are on, we also use Google Analytics. It sets cookies (such as _ga) and lets Google process your IP address and device information to produce usage reports for us. Google Analytics is not loaded while they are off, and turning them off under “Cookie settings” in the footer also deletes these cookies.'
                : '',
            ].filter(Boolean),
          },
          ...(s.share.enabled && s.tool.outputKind === 'video'
            ? [
                {
                  h: 'Shared videos',
                  p: [
                    'If you share a video, anyone with the link can watch it. The share page does not show your name or email and asks search engines not to index it. To make link previews, your browser takes a still frame from the video and we store it with the video. Stopping sharing or deleting the video disables the link and deletes that image; the link also stops working when the video expires or is removed after a report.',
                  ],
                },
              ]
            : []),
          { h: 'Service providers', p: [`We rely on a small number of processors: cloud hosting, storage and email delivery, an AI rendering provider that processes your photo only for your request, a content-safety classifier, a payment provider acting as merchant of record${ga4Id || cfBeaconToken || umamiWebsiteId || clarityId ? ', and the analytics services described above' : ''}.`] },
          { h: 'Children', p: [`${b} is not directed to children under 13 and requires users to be 18 or older. We do not knowingly collect personal data from children under 13. If we learn that we have, we delete it. Email ${s.supportEmail} if you believe a child has given us personal data.`] },
          { h: 'Your rights', p: [`You can download or delete your files at any time. In Settings you can export a copy of your data as JSON or delete your account. For any other privacy request, email ${s.supportEmail}.`] },
        ],
      },
      terms: {
        title: 'Terms of Service',
        sections: [
          { h: 'Using the service', p: [`${b} lets you process files using AI. You must be at least 18 years old, or the age of majority where you live, to use it.`] },
          { h: 'Your content and consent', p: ['Only upload photos of yourself or of adults who have given you permission. Do not upload photos of minors, celebrities or public figures, and do not use the service to harass, impersonate or deceive anyone. We may remove content and close accounts that break these rules.'] },
          s.tool.outputKind !== 'video' ? { h: 'Processed files', p: ['You may use your results for personal and social media purposes. Review AI output before sharing it. Keep AI labels and disclose the use of AI when sharing a result. Never present an artificial result as a record of a real event.'] } : { h: 'Generated videos', p: [`You may use the videos you create for personal and social media purposes. AI output can contain mistakes; review a video before sharing it. Videos are labelled as AI-generated: keep that label, say the video is AI-generated when you share it and never present it as real footage of an event.${s.aiMetadata.enabled ? ' Each video file also contains machine-readable AI metadata (an XMP label with the generator, model, creation time and a video ID, but no personal information); you can check a file on our Verify page.' : ''}`] },
          { h: 'Reports and removal', p: [`Anyone can report content through our report page. We review reports and remove content that breaks these terms or someone’s rights within ${s.takedownSlaHours} hours. Removed photos are blocked from being uploaded again, and accounts involved in serious or repeated violations may be closed without a refund of used credits.`] },
          {
            h: 'Credits and payments',
            p: [
              'Credit packs are one-time purchases. Credits have no cash value, and credits from packs do not expire while the service is operating. Payments are processed by our merchant-of-record partner, whose terms also apply.',
              subs
                ? 'Subscriptions renew automatically at the end of each billing period (monthly or yearly) at the price you subscribed at, until you cancel. You can cancel at any time under Billing in your account; cancellation takes effect at the end of the current period and you keep your plan until then. Subscription credits are added once a month (yearly plans receive them month by month), expire at the end of that month and do not roll over.'
                : '',
            ].filter(Boolean),
          },
          { h: 'Availability and liability', p: ['We work to keep the service available but provide it as is. To the extent permitted by law, our liability is limited to the amount you paid in the 12 months before a claim.'] },
          { h: 'Changes', p: ['We may update these terms. Continued use after an update means you accept the new terms.'] },
        ],
      },
      refund: {
        title: 'Refund Policy',
        sections: [
          { h: 'Failed renders', p: ['If a task fails, the credits are returned to your balance automatically. No action is needed.'] },
          { h: 'Unused credits', p: [`You can request a refund of a credit pack within 14 days of purchase if none of its credits have been used. Email ${s.supportEmail} with your order ID.`] },
          ...(subs
            ? [
                {
                  h: 'Subscriptions',
                  p: [
                    `You can request a refund of a subscription payment within 14 days of the charge if none of its credits have been used. Email ${s.supportEmail} with the order ID from Billing. Refunded credits are removed from your balance.`,
                    'Canceling stops future renewals. The current period is not refunded automatically, and you keep your plan until it ends.',
                  ],
                },
              ]
            : []),
          { h: 'Quality issues', p: ['If a result is clearly broken (for example corrupted or missing the face), contact us with the task ID and we will restore the credits after review.'] },
          { h: 'How refunds are paid', p: ['Approved refunds go back to the original payment method through our payment partner and may take 5–10 business days to appear.'] },
        ],
      },
    },
    articles: {
      ...guides.articles,
      howTo: {
        navTitle: 'How to upscale images',
        title: `How to upscale images with ${k}`,
        description: `Prepare a photo for web or print with ${b}. Choose a mode, check the credit cost and compare your image before downloading.`,
        intro: 'Upload the original, select 4x Upscale and check the credit cost before processing. Zoom in to check text and edges before downloading.',
        coverAlt: 'Leather texture and metal edges on a pair of headphones',
        sections: [
          { h: '1. Choose the source', p: ['Use the original file instead of a screenshot. Avoid repeated compression.'] },
          { h: '2. Choose a mode', p: ['Select an option and check its cost before processing.'],
            links: [{ article: 'trend', label: 'When to enhance and when to upscale' }],
            table: { head: ['Mode', 'Credits'], rows: s.tool.modes.map((m) => [toolModes[m.id].name, m.billing.type === 'fixed' ? String(m.billing.credits)
              : m.billing.type === 'per_minute' ? minuteRate(m.billing.creditsPerMinute, Math.max(m.billing.creditsPerMinute, m.billing.minCredits ?? 0))
              : m.billing.tiers.map((tier) => `${tier.id} · ${tier.credits}`).join(' / ')]) } },
          { h: '3. Check the result', p: ['Zoom in to inspect edges and text. Download your file before the expiry date in My files.'] },
        ],
        faq: [
          { q: 'Can I leave while the file is processing?', a: 'Yes. Open My files to check progress or download the result.' },
          { q: 'Will I get my credits back if processing fails?', a: 'Credits return to your balance automatically if the task fails.' },
        ],
      },
    } satisfies Record<ArticleKey, ArticleContent>,
  }
}

// 语言之间允许使用不同的可选媒体、内链和章节数量。
export type Content = Omit<ReturnType<typeof en>, 'articles'> & { articles: Record<ArticleKey, ArticleContent> }

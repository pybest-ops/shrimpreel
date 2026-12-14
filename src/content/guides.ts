import type { site } from '#/config/site'
import type { ArticleContent } from './en'

// 普通文章只写一份英文。中文页面的页脚和相关推荐也使用这里的标题和摘要。
export function englishGuides({ keyword: k, brandName: b }: typeof site) {
  return {
    index: {
      title: `${k} guides`,
      metaTitle: `${k} Image Enhancement Guides – ${b}`,
      description: `Learn how to choose a source image, reduce blur and enlarge product photos with ${b}. Compare details and download your results.`,
      intro: `Choose the right mode for your photo and learn how to check the result.`,
    },
    articles: {
      trend: {
        navTitle: 'Enhance or upscale?',
        title: `Enhance or upscale? A ${k} guide`,
        description: `Learn when to sharpen portraits and when to upscale product images with ${b}. Check hair, edges and fine textures before downloading.`,
        intro: 'Choose Smart Enhance if your photo is large enough but looks soft. Choose Upscale if you need more pixels. Check small text against the original afterward.',
        coverAlt: 'Portrait in natural light showing hair and eye detail',
        sections: [
          { h: 'Choose enhancement for soft focus', p: ['If the image is large enough but looks soft, compare the eyes, hair and fabric on both sides of the slider.'] },
          { h: 'Choose upscaling for small images', p: ['Check the size you need first. A 400 pixel image enlarged four times becomes 1,600 pixels wide.'],
            links: [{ article: 'howTo', label: 'How to upscale an image 4×' }] },
          { h: 'Which source file should I use?', p: ['Start with the largest original you have. A copy sent through a messaging app may already have lost fine detail.'] },
          { h: 'Check the details', p: ['Compare at full size. AI can invent texture and change small lettering. Keep the original for reference.'] },
        ],
      },
    } satisfies Record<string, ArticleContent>,
  }
}

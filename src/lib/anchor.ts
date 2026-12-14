// 文章小节的锚点 id：由标题生成，服务端和客户端结果一致，方便引用具体小节
export function anchorId(heading: string) {
  return heading
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
}

// 优先保留已有章节地址；同名标题的后缀不能占用另一节的原始地址。
export function sectionIds(sections: readonly { h: string }[]) {
  const bases = sections.map(({ h }) => anchorId(h) || 'section')
  const reserved = new Set(bases)
  const used = new Set(['create', 'style-demo', 'landing-how-to', 'landing-other-styles', 'article-faq', 'related-guides'])
  return bases.map((base) => {
    let id = base
    let suffix = 2
    while (used.has(id) || (id !== base && reserved.has(id))) id = `${base}-${suffix++}`
    used.add(id)
    return id
  })
}

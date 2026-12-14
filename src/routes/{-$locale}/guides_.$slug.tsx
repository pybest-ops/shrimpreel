import { createFileRoute } from '@tanstack/react-router'
import { ArticleRoute } from './-article'
import { articleHead } from './-article-head'
import { loadEntry } from './-collections'

export const Route = createFileRoute('/{-$locale}/guides_/$slug')({
  loader: ({ params, location }) => loadEntry('guides', params, location.searchStr),
  head: ({ loaderData }) => loaderData ? articleHead(loaderData.article, 'en') : {},
  component: () => <ArticleRoute article={Route.useLoaderData().article} />,
})

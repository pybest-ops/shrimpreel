import { createFileRoute } from '@tanstack/react-router'
import { ArticleRoute } from './-article'
import { articleHead } from './-article-head'
import { loadEntry } from './-collections'

export const Route = createFileRoute('/{-$locale}/use-cases_/$slug')({
  loader: ({ params, location }) => loadEntry('use-cases', params, location.searchStr),
  head: ({ loaderData }) => loaderData ? articleHead(loaderData.article, 'en') : {},
  component: () => <ArticleRoute article={Route.useLoaderData().article} />,
})

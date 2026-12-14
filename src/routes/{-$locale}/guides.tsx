import { createFileRoute } from '@tanstack/react-router'
import { checkCollection, collectionHead, CollectionPage } from './-collections'

export const Route = createFileRoute('/{-$locale}/guides')({
  beforeLoad: ({ params, location }) => checkCollection('guides', params.locale, location.searchStr),
  head: () => collectionHead('guides'),
  component: () => <CollectionPage group="guides" />,
})

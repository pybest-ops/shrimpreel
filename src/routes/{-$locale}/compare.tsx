import { createFileRoute } from '@tanstack/react-router'
import { checkCollection, collectionHead, CollectionPage } from './-collections'

export const Route = createFileRoute('/{-$locale}/compare')({
  beforeLoad: ({ params, location }) => checkCollection('compare', params.locale, location.searchStr),
  head: () => collectionHead('compare'),
  component: () => <CollectionPage group="compare" />,
})

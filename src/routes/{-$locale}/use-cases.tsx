import { createFileRoute } from '@tanstack/react-router'
import { checkCollection, collectionHead, CollectionPage } from './-collections'

export const Route = createFileRoute('/{-$locale}/use-cases')({
  beforeLoad: ({ params, location }) => checkCollection('use-cases', params.locale, location.searchStr),
  head: () => collectionHead('use-cases'),
  component: () => <CollectionPage group="use-cases" />,
})

import { createFileRoute, notFound } from '@tanstack/react-router'
import { FREE_TOOLS } from '#/config/site'
import { localeFromParam } from '#/lib/i18n'
import { directoryHead, ToolDirectory } from './-tools'

export const Route = createFileRoute('/{-$locale}/free-tools')({
  beforeLoad: () => { if (!FREE_TOOLS.length) throw notFound() },
  head: ({ params }) => directoryHead(localeFromParam(params.locale), true),
  component: () => <ToolDirectory freeOnly />,
})

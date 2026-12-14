import { createFileRoute } from '@tanstack/react-router'
import { localeFromParam } from '#/lib/i18n'
import { directoryHead, ToolDirectory } from './-tools'

export const Route = createFileRoute('/{-$locale}/tools')({
  head: ({ params }) => directoryHead(localeFromParam(params.locale), false),
  component: () => <ToolDirectory />,
})

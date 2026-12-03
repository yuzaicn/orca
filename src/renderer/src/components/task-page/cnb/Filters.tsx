import type { TaskPageComposerActionsModel } from '../use-task-page-composer-actions'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { RailPageRefreshButton } from '@/components/rail-page/RailPageHeader'
import { RailPageFilterButton } from '@/components/rail-page/RailPageToolbar'
import { TaskPageListBands } from '../ListBands'
import { TaskPageRepositoryScope } from '../RepositoryScope'

function FilterChip({
  label,
  active,
  onSelect
}: {
  label: string
  active: boolean
  onSelect: () => void
}): React.JSX.Element {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onSelect}
      className={cn(
        'rounded-md border px-2 py-1 text-xs transition',
        active
          ? 'border-border/50 bg-foreground/90 text-background backdrop-blur-md'
          : 'border-border/50 bg-transparent text-foreground hover:bg-muted/50'
      )}
    >
      {label}
    </button>
  )
}

export function TaskPageCnbFilters({
  model
}: {
  model: TaskPageComposerActionsModel
}): React.JSX.Element | null {
  const t = useTranslate()
  const { cnbFilter, setCnbFilter, cnbLoading, setCnbRefreshNonce } = model

  const refresh = (
    <RailPageRefreshButton
      label={t('auto.components.TaskPage.cnb.refresh', 'Refresh CNB work items')}
      busy={cnbLoading}
      onRefresh={() => setCnbRefreshNonce((n) => n + 1)}
    />
  )

  const controls = (
    <Popover>
      <PopoverTrigger asChild>
        <RailPageFilterButton activeCount={Number(cnbFilter !== 'opened')} />
      </PopoverTrigger>
      <PopoverContent align="end">
        <div className="flex flex-wrap items-center gap-2 p-2">
          <FilterChip
            label={t('auto.components.TaskPage.cnb.opened', 'Open')}
            active={cnbFilter === 'opened'}
            onSelect={() => {
              setCnbFilter('opened')
              setCnbRefreshNonce((n) => n + 1)
            }}
          />
          <FilterChip
            label={t('auto.components.TaskPage.cnb.closed', 'Closed')}
            active={cnbFilter === 'closed'}
            onSelect={() => {
              setCnbFilter('closed')
              setCnbRefreshNonce((n) => n + 1)
            }}
          />
          <FilterChip
            label={t('auto.components.TaskPage.cnb.all', 'All')}
            active={cnbFilter === 'all'}
            onSelect={() => {
              setCnbFilter('all')
              setCnbRefreshNonce((n) => n + 1)
            }}
          />
        </div>
      </PopoverContent>
    </Popover>
  )

  return (
    <TaskPageListBands
      model={model}
      scope={<TaskPageRepositoryScope model={model} />}
      actions={refresh}
      controls={controls}
    />
  )
}

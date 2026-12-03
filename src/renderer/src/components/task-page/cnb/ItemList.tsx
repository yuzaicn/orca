import { RailPageScroll } from '@/components/rail-page/RailPage'
import type { TaskPageComposerActionsModel } from '../use-task-page-composer-actions'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import { ExternalLink } from 'lucide-react'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import { useCnbLoading } from './use-task-page-cnb-loading'

export function TaskPageCnbItemList({
  model
}: {
  model: TaskPageComposerActionsModel
}): React.JSX.Element | null {
  const t = useTranslate()
  const intlLocale = useIntlLocale()
  useCnbLoading(model)
  const { displayedCnbItems, cnbLoading, cnbError, cnbEmptyState, setCnbDialogItem } = model

  return (
    <div className="flex min-h-0 max-h-full flex-col overflow-hidden bg-background">
      <div className="flex-none grid grid-cols-[80px_minmax(0,3fr)_120px_110px_50px] gap-3 border-b border-border/50 rail-page-row-gutter py-2 text-[10px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
        <span>{t('auto.components.TaskPage.eb10c32872', 'ID')}</span>
        <span>{t('auto.components.TaskPage.16cba35bee', 'Title')}</span>
        <span>{t('auto.components.TaskPage.cnb.state', 'State')}</span>
        <span>{t('auto.components.TaskPage.f362667d55', 'Updated')}</span>
        <span />
      </div>
      <RailPageScroll className="min-h-0 flex-initial overflow-y-auto scrollbar-sleek">
        {cnbError ? (
          <div className="border-b border-border px-4 py-4 text-sm text-destructive">
            {cnbError}
          </div>
        ) : cnbLoading ? (
          <div className="border-b border-border px-4 py-4 text-sm text-muted-foreground">
            {t('auto.components.TaskPage.cnb.loading', 'Loading CNB items...')}
          </div>
        ) : displayedCnbItems.length === 0 ? (
          <div className="border-b border-border px-4 py-4">
            <div className="text-sm font-medium text-foreground">{cnbEmptyState.title}</div>
            <div className="mt-1 text-sm text-muted-foreground">{cnbEmptyState.description}</div>
          </div>
        ) : (
          displayedCnbItems.map((item) => {
            const updatedDate = item.updatedAt
              ? new Date(item.updatedAt).toLocaleDateString(intlLocale, {
                  month: 'short',
                  day: 'numeric'
                })
              : '-'

            return (
              // Why: div role="button" not a <button> — it nests an open-in-browser button, and button-in-button is invalid HTML.
              <div
                role="button"
                tabIndex={0}
                key={`${item.number}-${item.url}`}
                className="grid grid-cols-[80px_minmax(0,3fr)_120px_110px_50px] items-center gap-3 border-b border-border/50 rail-page-row-gutter py-3 text-left hover:bg-muted/30 cursor-pointer transition"
                onClick={() => setCnbDialogItem(item)}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) {
                    return
                  }
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    setCnbDialogItem(item)
                  }
                }}
              >
                <span className="text-sm font-mono text-muted-foreground">#{item.number}</span>
                <div className="flex flex-col gap-1 min-w-0">
                  <span className="text-sm font-medium truncate">{item.title}</span>
                  {item.labels.length > 0 && (
                    <div className="flex gap-1 flex-wrap">
                      {item.labels.slice(0, 3).map((label) => (
                        <span
                          key={label}
                          className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground"
                        >
                          {label}
                        </span>
                      ))}
                      {item.labels.length > 3 && (
                        <span className="text-[10px] text-muted-foreground">
                          +{item.labels.length - 3}
                        </span>
                      )}
                    </div>
                  )}
                </div>
                <span className="text-xs capitalize text-muted-foreground">{item.state}</span>
                <span className="text-xs text-muted-foreground">{updatedDate}</span>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 w-6 p-0"
                  aria-label={t('auto.components.TaskPage.cnb.openExternal', 'Open in CNB')}
                  onClick={(e) => {
                    e.stopPropagation()
                    openAppHttpLink(item.url)
                  }}
                >
                  <ExternalLink className="h-3 w-3" />
                </Button>
              </div>
            )
          })
        )}
      </RailPageScroll>
    </div>
  )
}

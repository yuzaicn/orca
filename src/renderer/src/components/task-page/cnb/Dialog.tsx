import type { TaskPageComposerActionsModel } from '../use-task-page-composer-actions'
import { useTranslate } from '@/i18n/use-translate'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { ExternalLink } from 'lucide-react'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'

export function TaskPageCnbDialog({
  model
}: {
  model: TaskPageComposerActionsModel
}): React.JSX.Element | null {
  const t = useTranslate()
  const { cnbDialogItem, setCnbDialogItem, handleUseCnbItem } = model

  if (!cnbDialogItem) {
    return null
  }

  return (
    <Dialog open={Boolean(cnbDialogItem)} onOpenChange={() => setCnbDialogItem(null)}>
      <DialogContent className="max-w-2xl">
        <div className="space-y-4">
          <DialogHeader>
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1 space-y-1">
                <DialogTitle className="text-xl font-semibold">{cnbDialogItem.title}</DialogTitle>
                <DialogDescription asChild>
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <span>#{cnbDialogItem.number}</span>
                    <span>•</span>
                    <span className="capitalize">{cnbDialogItem.state}</span>
                  </div>
                </DialogDescription>
              </div>
              <Button
                variant="ghost"
                size="sm"
                aria-label={t('auto.components.TaskPage.cnb.openExternal', 'Open in CNB')}
                onClick={() => openAppHttpLink(cnbDialogItem.url)}
              >
                <ExternalLink className="h-4 w-4" />
              </Button>
            </div>
          </DialogHeader>

          {cnbDialogItem.description && (
            <div className="text-sm text-foreground/80">{cnbDialogItem.description}</div>
          )}

          {cnbDialogItem.labels.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {cnbDialogItem.labels.map((label) => (
                <span
                  key={label}
                  className="rounded-full bg-muted px-2 py-1 text-xs text-muted-foreground"
                >
                  {label}
                </span>
              ))}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-4">
            <Button variant="outline" onClick={() => setCnbDialogItem(null)}>
              {t('auto.components.TaskPage.cnb.cancel', 'Cancel')}
            </Button>
            <Button
              onClick={() => {
                handleUseCnbItem(cnbDialogItem)
                setCnbDialogItem(null)
              }}
            >
              {t('auto.components.TaskPage.cnb.use', 'Use')}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

import { GitPullRequestArrow, Terminal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { IntegrationCardShell } from '../presentation/integration-card-shell'
import { useIntegrationCommandRowClass } from '../presentation/integration-card-presentation'
import type { GhStatus } from './integrations-pane-status'
import { usePreflightCardStatuses } from './source-control-preflight-card-status'

type CnbCardStatus = GhStatus | 'unavailable'

function cnbStatusLabel(status: CnbCardStatus, t: Translate): string {
  switch (status) {
    case 'connected':
      return t(
        'auto.components.settings.cli.source.control.integration.cards.statusConnected',
        'Connected'
      )
    case 'unavailable':
      return t(
        'auto.components.settings.cli.source.control.integration.cards.statusUnavailable',
        'Unavailable'
      )
    case 'not-installed':
      return t(
        'auto.components.settings.cli.source.control.integration.cards.statusNotInstalled',
        'Not installed'
      )
    case 'not-authenticated':
      return t(
        'auto.components.settings.cli.source.control.integration.cards.statusNotAuthenticated',
        'Not authenticated'
      )
    case 'checking':
      return ''
  }
}

export function CnbIntegrationCard(): React.JSX.Element {
  const t = useTranslate()
  const { statuses, unavailable, refresh } = usePreflightCardStatuses('cnb')
  const status: CnbCardStatus = unavailable ? 'unavailable' : statuses.cnbStatus
  const connected = status === 'connected'
  const commandRowClass = useIntegrationCommandRowClass()

  return (
    <IntegrationCardShell
      icon={<GitPullRequestArrow className="size-5" />}
      name="CNB"
      description={t(
        'auto.components.settings.cnb.cli.description',
        'Pull requests and issues via the cnb CLI.'
      )}
      checking={status === 'checking'}
      statusTone={connected ? 'connected' : 'attention'}
      statusLabel={cnbStatusLabel(status, t)}
    >
      {status !== 'checking' && !connected ? (
        <>
          <p className="text-xs text-muted-foreground">
            {status === 'not-installed'
              ? t(
                  'auto.components.settings.cnb.cli.notInstalled',
                  'Install the cnb CLI, then sign in with cnb login.'
                )
              : status === 'not-authenticated'
                ? t(
                    'auto.components.settings.cnb.cli.notAuthenticated',
                    'The cnb CLI is installed but not signed in. Run this command in a terminal:'
                  )
                : t(
                    'auto.components.settings.cnb.cli.unavailable',
                    'CNB CLI status is not available in this runtime yet.'
                  )}
          </p>
          {status === 'not-authenticated' ? (
            <div className={commandRowClass}>
              <Terminal className="size-3.5 shrink-0 text-muted-foreground" />
              {t('auto.components.settings.cnb.cli.loginCommand', 'cnb login')}
            </div>
          ) : null}
          <Button variant="ghost" size="sm" onClick={refresh}>
            {t(
              'auto.components.settings.cli.source.control.integration.cards.d5b3be8ecd',
              'Re-check'
            )}
          </Button>
        </>
      ) : null}
    </IntegrationCardShell>
  )
}

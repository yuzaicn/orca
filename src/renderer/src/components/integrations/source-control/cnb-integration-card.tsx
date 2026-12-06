import { ExternalLink, GitPullRequestArrow, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { IntegrationCardShell } from '../presentation/integration-card-shell'
import type { GhStatus } from './integrations-pane-status'
import { usePreflightCardStatuses } from './source-control-preflight-card-status'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import { useState } from 'react'
import { toast } from 'sonner'

type CnbCardStatus = GhStatus | 'unavailable'
type TokenState = 'idle' | 'testing' | 'success' | 'error'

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
  const [token, setToken] = useState<string>('')
  const [tokenState, setTokenState] = useState<TokenState>('idle')
  const [username, setUsername] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string>('')

  const handleSave = async (): Promise<void> => {
    const trimmed = token.trim()
    if (!trimmed) {
      return
    }
    setTokenState('testing')
    setErrorMessage('')
    try {
      await window.api.cnb.configureToken({ token: trimmed })
      const result = await window.api.cnb.testConnection()
      if (result.authenticated) {
        setTokenState('success')
        setUsername(result.username ?? null)
        toast.success(
          result.username
            ? t('auto.components.settings.cnb.token.connectedAs', `Connected as ${result.username}`)
            : t('auto.components.settings.cnb.token.connected', 'CNB connected')
        )
        await refresh()
      } else {
        setTokenState('error')
        setErrorMessage(result.error?.message ?? 'Authentication failed')
        toast.error(t('auto.components.settings.cnb.token.connectFailed', 'CNB connection failed'))
      }
    } catch (err) {
      setTokenState('error')
      setErrorMessage(err instanceof Error ? err.message : 'Unknown error')
      toast.error(t('auto.components.settings.cnb.token.connectFailed', 'CNB connection failed'))
    }
  }

  const handleDisconnect = async (): Promise<void> => {
    await window.api.cnb.configureToken({ token: null })
    setToken('')
    setTokenState('idle')
    setUsername(null)
    await refresh()
  }

  return (
    <IntegrationCardShell
      icon={<GitPullRequestArrow className="size-5" />}
      name="CNB"
      description={t(
        'auto.components.settings.cnb.cli.description',
        'Pull requests and issues via the CNB API.'
      )}
      checking={status === 'checking'}
      statusTone={connected ? 'connected' : 'attention'}
      statusLabel={cnbStatusLabel(status, t)}
    >
      {connected ? (
        <>
          {username && (
            <p className="text-xs text-muted-foreground">
              {t('auto.components.settings.cnb.token.signedInAs', `Signed in as ${username}`)}
            </p>
          )}
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={handleDisconnect}>
              {t('auto.components.settings.cnb.token.disconnect', 'Disconnect')}
            </Button>
            <Button variant="ghost" size="sm" onClick={refresh}>
              {t(
                'auto.components.settings.cli.source.control.integration.cards.d5b3be8ecd',
                'Re-check'
              )}
            </Button>
          </div>
        </>
      ) : status === 'unavailable' ? (
        <>
          <p className="text-xs text-muted-foreground">
            {t(
              'auto.components.settings.cnb.cli.unavailable',
              'CNB status is not available in this runtime yet.'
            )}
          </p>
          <Button variant="ghost" size="sm" onClick={refresh}>
            {t(
              'auto.components.settings.cli.source.control.integration.cards.d5b3be8ecd',
              'Re-check'
            )}
          </Button>
        </>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            {t(
              'auto.components.settings.cnb.token.enterPrompt',
              'Paste a CNB access token to enable pull requests and issues.'
            )}
          </p>
          {tokenState === 'error' && errorMessage && (
            <p className="text-xs text-destructive">{errorMessage}</p>
          )}
          <div className="flex items-center gap-2">
            <Input
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder={t('auto.components.settings.cnb.token.placeholder', 'Access token')}
              className="h-8 max-w-xs"
              autoComplete="off"
            />
            <Button
              variant="outline"
              size="sm"
              onClick={handleSave}
              disabled={tokenState === 'testing' || !token.trim()}
            >
              {tokenState === 'testing' ? (
                <>
                  <Loader2 className="size-3.5 mr-1.5 animate-spin" />
                  {t('auto.components.settings.cnb.token.testing', 'Testing...')}
                </>
              ) : (
                t('auto.components.settings.cnb.token.connect', 'Connect')
              )}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={(event) =>
                openAppHttpLink('https://cnb.cool/-/user/settings/tokens', { event })
              }
            >
              <ExternalLink className="size-3.5 mr-1.5" />
              {t('auto.components.settings.cnb.token.get Token', 'Get token')}
            </Button>
          </div>
          <Button variant="ghost" size="sm" onClick={refresh}>
            {t(
              'auto.components.settings.cli.source.control.integration.cards.d5b3be8ecd',
              'Re-check'
            )}
          </Button>
        </>
      )}
    </IntegrationCardShell>
  )
}

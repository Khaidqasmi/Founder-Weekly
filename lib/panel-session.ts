export type PanelAccount = { id: string; label: string; showAgencyTools: boolean; readOnly?: boolean; brandName?: string }
export type PanelSession = { account: PanelAccount | null }

export function readPanelSession(value: unknown): PanelSession | undefined {
  if (!value || typeof value !== 'object' || !('account' in value)) return undefined
  const account = value.account
  if (account === null) return { account: null }
  if (!account || typeof account !== 'object' || !('id' in account) || !('label' in account) || !('showAgencyTools' in account)) return undefined
  if (typeof account.id !== 'string' || typeof account.label !== 'string' || typeof account.showAgencyTools !== 'boolean') return undefined
  return { account: { id: account.id, label: account.label, showAgencyTools: account.showAgencyTools,
    readOnly: 'readOnly' in account ? account.readOnly === true : false,
    brandName: 'brandName' in account && typeof account.brandName === 'string' ? account.brandName : '',
  } }
}

const authForms = ['/login', '/signup', '/brand-login', '/brand-join', '/reset-password']
export function crossedAuthForm(from: string, to: string) {
  return from !== to && (authForms.includes(from) || authForms.includes(to))
}

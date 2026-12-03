import Link from 'next/link'
import { PendingSubmit } from '@/components/pending-submit'
import { addTeamMember, removeTeamMember } from '@/lib/brand-portal/team-actions'
import { requireTeamAdmin } from '@/lib/brand-portal/team-admin'
import { panelOrigin } from '@/lib/brand-portal/rules'

const card = 'space-y-4 rounded-xl border border-violet-100 bg-white p-5 sm:p-6'
const messages: Record<string, { message: string; error?: true }> = {
  added: { message: 'Team access granted. Share the team sign-in link with this person.' },
  removed: { message: 'Team access removed.' },
  'invalid-email': { message: 'Enter the staff member’s own sign-in email, not the agency owner or a brand-login alias.', error: true },
  'brand-email': { message: 'This email is already assigned to a brand client. Use the staff member’s separate email.', error: true },
  'already-added': { message: 'This email already has team access.' },
  'save-error': { message: 'Could not save team access. Try again.', error: true },
  'remove-error': { message: 'Could not remove that team member.', error: true },
}
type Member = { id: string; email: string }

export default async function AgencyTeamPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { db, agency } = await requireTeamAdmin()
  const [{ status }, result] = await Promise.all([
    searchParams,
    db.from('portal_grants').select('id,email').eq('agency_id', agency.id).eq('role', 'team').order('email'),
  ])
  if (result.error) throw new Error('Could not load the agency team')
  const members: Member[] = result.data || []
  const notice = status && Object.hasOwn(messages, status) ? messages[status] : undefined
  return <main className="mx-auto min-h-[80vh] w-full max-w-5xl space-y-5 px-4 py-7 text-slate-900 sm:px-8">
    <header className="space-y-2">
      <p className="text-sm font-semibold text-violet-700">{agency.name} · Owner only</p>
      <h1 className="text-3xl font-bold">Team</h1>
      <p className="text-sm text-slate-600">Approve staff who can switch between agency brands and view their data. Team members cannot add, edit, delete, or change integrations.</p>
    </header>
    {notice && <p role={notice.error ? 'alert' : 'status'} className={'rounded-xl p-3 text-sm ' + (notice.error ? 'bg-red-50 text-red-800' : 'bg-emerald-50 text-emerald-800')}>{notice.message}</p>}
    <section className={card}>
      <h2 className="text-lg font-bold">Add team access</h2>
      <form action={addTeamMember} className="space-y-3">
        <label htmlFor="team-email" className="block text-sm font-semibold">Staff email</label>
        <input id="team-email" name="email" type="email" maxLength={254} required
          className="block w-full max-w-lg rounded-lg border border-violet-200 px-3 py-2.5 text-sm" autoCapitalize="none" placeholder="staff@example.com" />
        <PendingSubmit className="rounded-lg bg-violet-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Grant view access</PendingSubmit>
      </form>
      <p className="text-sm text-slate-600">Use the staff member’s regular sign-in email. Do not share or grant access through a brand owner’s login.</p>
    </section>
    <section className={card}>
      <h2 className="text-lg font-bold">Approved team ({members.length})</h2>
      {!members.length && <p className="text-sm text-slate-600">No team access has been granted yet.</p>}
      <ul className="divide-y divide-violet-100">
        {members.map(member => <li key={member.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div className="min-w-0">
            <p className="break-all text-sm font-semibold">{member.email}</p>
            <p className="text-xs text-slate-600">View all active agency brands · Read only</p>
          </div>
          <form action={removeTeamMember}>
            <input type="hidden" name="grantId" value={member.id} />
            <PendingSubmit aria-label={'Remove access for ' + member.email} className="rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-800 disabled:opacity-50">Remove</PendingSubmit>
          </form>
        </li>)}
      </ul>
    </section>
    <section className={card}>
      <h2 className="text-lg font-bold">Team sign-in</h2>
      <p className="text-sm text-slate-600">After signing in with their approved email, staff can use Switch brand in the dashboard. If they do not have an account yet, share the one-time setup page.</p>
      <ul className="space-y-2 text-sm">
        <li><a className="break-all font-semibold text-violet-800 underline" href={panelOrigin + '/login?next=/brands'}>Team sign-in</a></li>
        <li><Link prefetch={false} className="font-semibold text-violet-800 underline" href="/brands">Open brand dashboard if already signed in</Link></li>
        <li><a className="break-all font-semibold text-violet-800 underline" href={panelOrigin + '/brand-join'}>Set up a new sign-in</a></li>
      </ul>
    </section>
  </main>
}

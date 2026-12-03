'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { requireBrandCreator } from './brand-creation'
import { uuid } from './rules'

async function setArchived(id: string, archived: boolean) {
  const { db, actor, agency } = await requireBrandCreator()
  if (!uuid.test(id)) redirect('/agency?archive=failed')
  const { data, error } = await db.rpc('portal_set_brand_archived', {
    p_actor: actor.id, p_agency: agency.id, p_workspace: id, p_archived: archived,
  })
  if (error || data !== true) redirect('/agency?archive=failed')
  revalidatePath('/agency')
  revalidatePath('/agency/brands/' + id)
  revalidatePath('/brands')
  redirect('/agency?archive=' + (archived ? 'removed' : 'restored'))
}

export async function removeAgencyBrand(id: string, _form: FormData) {
  await setArchived(id, true)
}
export async function restoreAgencyBrand(id: string, _form: FormData) {
  await setArchived(id, false)
}

'use server'

import { revalidatePath } from 'next/cache'
import { ownedBrand } from './managed-server'
import { isSyncProvider, syncWorkspaceProvider, WorkspaceSyncInputError } from '@/lib/integrations/workspace-sync'

type SyncState = { error?: string; success?: string }
export async function syncAgencyBrand(brand: string, provider: string, _: SyncState, _form: FormData): Promise<SyncState> {
  const { db, workspace } = await ownedBrand(brand)
  if (!isSyncProvider(provider)) return { error: 'This integration does not support manual sync.' }
  try {
    const result = await syncWorkspaceProvider(db, workspace.id, provider)
    revalidatePath('/agency/brands/' + workspace.id)
    revalidatePath('/brands')
    return { success: 'Sync finished. ' + (result.new || 0) + ' new, ' + (result.updated || 0) + ' updated.' }
  } catch (error) {
    if (error instanceof WorkspaceSyncInputError) return { error: error.message }
    return { error: 'Sync could not finish. Check the connection and try again.' }
  }
}

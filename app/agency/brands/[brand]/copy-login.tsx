'use client'

import { useState } from 'react'

export function CopyLogin({ url }: { url: string }) {
  const [message, setMessage] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setMessage('Link copied.')
    } catch {
      setMessage('Select the link field and copy it manually.')
    }
  }
  return <div className="space-y-2">
    <div className="flex flex-wrap gap-2">
      <input aria-label="Owner login link" readOnly value={url}
        className="min-w-0 flex-1 rounded-lg border border-violet-200 px-3 py-2 text-xs" />
      <button type="button" onClick={copy}
        className="rounded-lg border border-violet-200 px-3 py-2 text-xs font-semibold text-violet-800">Copy link</button>
    </div>
    {message && <p role="status" className="text-xs text-violet-800">{message}</p>}
  </div>
}

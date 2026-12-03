'use client'

import { createContext, useContext } from 'react'

export const PanelAccessContext = createContext({ readOnly: true, loading: true, brandName: '' })
export const usePanelAccess = () => useContext(PanelAccessContext)

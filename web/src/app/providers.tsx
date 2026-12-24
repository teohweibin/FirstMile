'use client'

import { ToastProvider } from '@/components/ui/toast'
import { CommandPalette } from '@/components/CommandPalette'
import { AIProvider } from '@/context/AIContext'
import { AIManager } from '@/components/ai/AIManager'

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <AIProvider>
      {children}
      <AIManager />
      <ToastProvider />
      <CommandPalette />
    </AIProvider>
  )
}

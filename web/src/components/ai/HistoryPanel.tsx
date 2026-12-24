'use client'

import { motion, AnimatePresence } from 'framer-motion'
import { cn } from '@/lib/utils'
import { Icons } from '@/components/ui/icons'
import { Button } from '@/components/ui/button'
import type { ChatSession } from '@/context/AIContext'

interface HistoryPanelProps {
  isOpen: boolean
  sessions: ChatSession[]
  currentSessionId: string | null
  onSelect: (id: string) => void
  onDelete: (id: string) => void
  onNewChat: () => void
  onClose: () => void
}

function formatRelative(date: Date): string {
  const diffMs = Date.now() - date.getTime()
  const diffMin = Math.floor(diffMs / 60000)
  if (diffMin < 1) return 'just now'
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  const diffDay = Math.floor(diffHr / 24)
  if (diffDay < 7) return `${diffDay}d ago`
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export function HistoryPanel({
  isOpen,
  sessions,
  currentSessionId,
  onSelect,
  onDelete,
  onNewChat,
  onClose,
}: HistoryPanelProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ x: '-100%' }}
          animate={{ x: 0 }}
          exit={{ x: '-100%' }}
          transition={{ type: 'spring', damping: 28, stiffness: 320 }}
          className="absolute inset-y-0 left-0 z-20 w-72 border-r border-border/40 bg-white/98 backdrop-blur-sm flex flex-col"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-border/30 px-4 py-4">
            <h3 className="text-sm font-semibold text-brand-navy">Chat History</h3>
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onClose}>
              <Icons.close className="h-4 w-4" strokeWidth={1.5} />
            </Button>
          </div>

          {/* New chat button */}
          <div className="px-3 pt-3">
            <Button
              variant="outline"
              size="sm"
              className="w-full justify-start gap-2"
              onClick={onNewChat}
            >
              <Icons.plus className="h-3.5 w-3.5" strokeWidth={1.5} />
              New conversation
            </Button>
          </div>

          {/* Session list */}
          <div className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
            {sessions.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center px-4">
                <Icons.clock className="h-8 w-8 text-muted-foreground/40 mb-2" strokeWidth={1.5} />
                <p className="text-xs text-muted-foreground">No past conversations yet</p>
              </div>
            ) : (
              sessions.map(session => {
                const isActive = session.id === currentSessionId
                const lastMsg = session.messages[session.messages.length - 1]
                return (
                  <div
                    key={session.id}
                    className={cn(
                      'group relative rounded-lg px-3 py-2.5 cursor-pointer transition',
                      isActive ? 'bg-brand-cornflower/10 border border-brand-cornflower/30' : 'hover:bg-slate-50 border border-transparent'
                    )}
                    onClick={() => onSelect(session.id)}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className={cn(
                        'text-xs font-medium leading-snug line-clamp-2',
                        isActive ? 'text-brand-navy' : 'text-slate-700'
                      )}>
                        {session.title}
                      </p>
                      <button
                        onClick={(e) => { e.stopPropagation(); onDelete(session.id) }}
                        className="opacity-0 group-hover:opacity-100 transition shrink-0 text-slate-400 hover:text-red-500"
                        title="Delete conversation"
                      >
                        <Icons.trash className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </button>
                    </div>
                    {lastMsg && (
                      <p className="mt-1 text-[10px] text-muted-foreground line-clamp-1">
                        {lastMsg.role === 'assistant' ? '🤖 ' : ''}{lastMsg.content.slice(0, 60)}
                      </p>
                    )}
                    <p className="mt-1 text-[10px] text-muted-foreground/70">
                      {formatRelative(session.updatedAt)} · {session.messages.length} message{session.messages.length === 1 ? '' : 's'}
                    </p>
                  </div>
                )
              })
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

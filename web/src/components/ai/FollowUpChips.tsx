'use client'

import { motion } from 'framer-motion'
import { cn } from '@/lib/utils'
import { Icons } from '@/components/ui/icons'

interface FollowUpChipsProps {
  suggestions: string[]
  onSelect: (query: string) => void
  disabled?: boolean
}

export function FollowUpChips({ suggestions, onSelect, disabled }: FollowUpChipsProps) {
  if (!suggestions || suggestions.length === 0) return null

  return (
    <div className="flex flex-wrap gap-1.5 pl-11 pt-1">
      {suggestions.map((q, i) => (
        <motion.button
          key={i}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: i * 0.05, duration: 0.2 }}
          onClick={() => !disabled && onSelect(q)}
          disabled={disabled}
          className={cn(
            'flex items-center gap-1.5 rounded-full px-3 py-1.5',
            'bg-white border border-brand-cornflower/25',
            'text-xs text-brand-navy font-medium',
            'shadow-sm transition-all duration-150',
            'hover:bg-brand-cornflower/10 hover:border-brand-cornflower/40',
            'disabled:opacity-50 disabled:cursor-not-allowed',
            'focus:outline-none focus:ring-2 focus:ring-brand-cornflower/40'
          )}
        >
          <Icons.messageCircle className="h-3 w-3 text-brand-cornflower shrink-0" strokeWidth={1.5} />
          {q}
        </motion.button>
      ))}
    </div>
  )
}

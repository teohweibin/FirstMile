'use client'

import { cn } from '@/lib/utils'

interface CardWatermarkProps {
  className?: string
  /**
   * Opacity of the watermark (0-100)
   * @default 3
   */
  opacity?: number
  /**
   * Position of the watermark
   * @default 'bottom-right'
   */
  position?: 'bottom-right' | 'top-right' | 'center'
  /**
   * Size multiplier for the watermark
   * @default 1
   */
  scale?: number
}

/**
 * FirstMile logomark watermark for cards.
 * Creates a subtle branded texture inside card components.
 *
 * @example
 * <Card className="relative overflow-hidden">
 *   <CardWatermark />
 *   <CardContent>...</CardContent>
 * </Card>
 */
export function CardWatermark({
  className,
  opacity = 3,
  position = 'bottom-right',
  scale = 1,
}: CardWatermarkProps) {
  const positionClasses = {
    'bottom-right': '-bottom-12 -right-12',
    'top-right': '-top-12 -right-12',
    center: 'top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2',
  }

  const size = 180 * scale

  return (
    <div
      className={cn(
        'pointer-events-none absolute z-0',
        positionClasses[position],
        className
      )}
      aria-hidden='true'
      style={{
        opacity: opacity / 100,
        width: size,
        height: size,
      }}
    >
      <svg viewBox='0 0 32 32' className='h-full w-full text-brand-navy'>
        <rect width='32' height='32' rx='8' fill='currentColor' />
        <path d='M8 24V9h11M8 16h8' fill='none' stroke='#fff' strokeWidth='3' strokeLinecap='round' strokeLinejoin='round' />
        <circle cx='23' cy='22' r='3.5' fill='#fff' />
      </svg>
    </div>
  )
}


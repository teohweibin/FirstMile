interface LogomarkProps {
  className?: string
  /** 'dark' for light backgrounds, 'light' for dark ones. */
  variant?: 'dark' | 'light'
  size?: number
}

/** The FirstMile mark: an F whose route ends at a pickup point. */
export function Logomark({ className, variant = 'dark', size = 40 }: LogomarkProps) {
  return (
    <svg viewBox="4 4 24 24" width={size} height={size} role="img" aria-label="FirstMile" className={className}>
      <path
        d="M8 24V9h11M8 16h8"
        fill="none"
        stroke={variant === 'light' ? '#fff' : '#1a2340'}
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="23" cy="22" r="3.5" fill="#8289ec" />
    </svg>
  )
}

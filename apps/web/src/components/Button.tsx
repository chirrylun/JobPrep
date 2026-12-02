import { Link } from 'react-router-dom'
import type { ReactNode } from 'react'

const base =
  'inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 text-base font-semibold transition disabled:cursor-not-allowed disabled:opacity-40'
const styles = {
  primary: 'bg-ink text-paper hover:bg-black',
  ghost: 'border border-line bg-white text-ink hover:bg-chip',
}

type Props = { children: ReactNode; variant?: keyof typeof styles; className?: string }

export function ButtonLink({ to, children, variant = 'primary', className = '' }: Props & { to: string }) {
  return (
    <Link to={to} className={`${base} ${styles[variant]} ${className}`}>
      {children}
    </Link>
  )
}

export function Button({
  children,
  variant = 'primary',
  className = '',
  ...rest
}: Props & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button className={`${base} ${styles[variant]} ${className}`} {...rest}>
      {children}
    </button>
  )
}

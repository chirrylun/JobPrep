import { Link } from 'react-router-dom'

export default function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2 text-lg font-extrabold tracking-tight" aria-label="JobPrep home">
      <span className="grid h-7 w-7 place-items-center rounded-lg bg-ink text-sm text-paper" aria-hidden="true">J</span>
      JobPrep
    </Link>
  )
}

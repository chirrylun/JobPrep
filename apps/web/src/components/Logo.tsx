import { Link } from 'react-router-dom'

export default function Logo({ className = '' }: { className?: string }) {
  return (
    <Link
      to="/"
      className={`flex items-center gap-2.5 ${className}`}
      aria-label="JobsPrep home"
    >
      <img
        src="/images/jobsprep-mark.png"
        alt=""
        width={32}          // use a reasonable size, not 776×750
        height={32}
        className="h-7 w-auto"
      />
      <span className="text-[1.65rem] font-extrabold leading-none tracking-[-0.045em]">
        jobsprep
      </span>
    </Link>
  )
}
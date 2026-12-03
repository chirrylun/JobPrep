import { Link } from 'react-router-dom'

export default function Logo({ className = '' }: { className?: string }) {
  return (
    <Link to="/" className={`flex items-center gap-2.5 ${className}`} aria-label="JobPrep home">
      <img src="/images/jobprep-mark.png" alt="" width={776} height={750} className="h-7 w-auto" />
      <span className="text-[1.65rem] font-extrabold leading-none tracking-[-0.045em]">jobprep</span>
    </Link>
  )
}

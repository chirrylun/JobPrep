import { Link } from 'react-router-dom'
import { PRO_TEST_LIMIT } from '../../../../packages/shared/src/index'

/** Shown when a recruiter has used all the live tests their plan allows. */
export default function LimitNotice({ error }: { error: 'FREE_LIMIT' | 'PRO_LIMIT' }) {
  return (
    <p role="alert" className="rounded-2xl bg-accent-soft p-4 font-semibold text-accent">
      {error === 'FREE_LIMIT' ? (
        <>The free plan includes 3 tests. Pro lets you run up to {PRO_TEST_LIMIT}. <Link to="/app/billing" className="underline">See Plans &amp; billing</Link>.</>
      ) : (
        <>Pro includes up to {PRO_TEST_LIMIT} live tests. Archive or delete one to make room. <Link to="/app/billing" className="underline">See Plans &amp; billing</Link>.</>
      )}
    </p>
  )
}

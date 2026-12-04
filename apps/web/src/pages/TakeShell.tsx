import Logo from '../components/Logo'
import { TestRunner } from '../app/Take'

/** A distraction-free page for taking a test. Same for guests and signed-in people: just the logo and the test. */
export default function TakeShell() {
  return (
    <div className="min-h-screen">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-5xl items-center px-5 py-3"><Logo /></div>
      </header>
      <main className="mx-auto max-w-2xl px-5 py-8 pb-20"><TestRunner /></main>
    </div>
  )
}

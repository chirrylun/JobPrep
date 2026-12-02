import { TrackSchema } from '../../../packages/shared/src/index';


export default function App() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-24">
      <p className="text-muted">Interview prep</p>
      <h1 className="mt-4 text-7xl">JobPrep</h1>
      <p className="mt-6 text-xl text-muted">
        Tracks: {TrackSchema.options.join(', ')}
      </p>
      <button className="mt-10 rounded-full bg-ink px-8 py-4 text-paper">
        Start practising
      </button>
    </main>
  )
}
import { useEffect, useState } from 'react'

const QUESTIONS = [
  {
    id: 1,
    text: 'A button needs to work with a keyboard. What should you use?',
    options: [
      { letter: 'A', text: 'A <div> with onClick' },
      { letter: 'B', text: 'A <button> element', correct: true },
      { letter: 'C', text: 'A <span> with cursor:pointer' },
    ],
  },
  {
    id: 2,
    text: 'What does useEffect run after?',
    options: [
      { letter: 'A', text: 'Every render' },
      { letter: 'B', text: 'Paint to the screen', correct: true },
      { letter: 'C', text: 'Component unmount only' },
    ],
  },
  {
    id: 3,
    text: 'How do you prevent a form from submitting?',
    options: [
      { letter: 'A', text: 'return false' },
      { letter: 'B', text: 'e.preventDefault()', correct: true },
      { letter: 'C', text: 'event.stop()' },
    ],
  },
]

type Phase = 'paper' | 'q1' | 'q2' | 'q3' | 'stamp'

export default function HeroTestCard() {
  const [phase, setPhase] = useState<Phase>('paper')

  useEffect(() => {
    const timers = [
      setTimeout(() => setPhase('q1'), 900),
      setTimeout(() => setPhase('q2'), 2400),
      setTimeout(() => setPhase('q3'), 3900),
      setTimeout(() => setPhase('stamp'), 5400),
    ]
    return () => timers.forEach(clearTimeout)
  }, [])

  const visibleCount =
    phase === 'paper' ? 0 :
    phase === 'q1' ? 1 :
    phase === 'q2' ? 2 :
    3

  return (
    <div className="relative mx-auto w-full max-w-[340px] select-none">
      {/* Soft shadow / lift */}
      <div className="absolute -inset-3 rounded-[2rem] bg-gradient-to-br from-black/[0.03] to-transparent blur-xl" />

      {/* The paper */}
      <div className="relative overflow-hidden rounded-2xl border border-line bg-white shadow-[0_20px_50px_-12px_rgba(0,0,0,0.12)]">
        {/* Top bar like a real test header */}
        <div className="flex items-center justify-between border-b border-line bg-chip/60 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="grid h-7 w-7 place-items-center rounded-lg bg-ink text-[11px] font-bold text-paper">
              JP
            </div>
            <div>
              <p className="text-xs font-bold tracking-wide">Frontend Test</p>
              <p className="text-[11px] text-muted">Entry → Mid level</p>
            </div>
          </div>
          <div className="text-right text-[11px] font-medium text-muted">
            <div>Q {Math.min(visibleCount, 3)} / 5</div>
            <div className="mt-0.5 h-1 w-16 overflow-hidden rounded-full bg-line">
              <div
                className="h-full rounded-full bg-leaf transition-all duration-700"
                style={{ width: `${(visibleCount / 3) * 100}%` }}
              />
            </div>
          </div>
        </div>

        {/* Questions area */}
        <div className="relative min-h-[320px] px-5 py-5">
          {/* Empty state lines (paper look) */}
          <div
            className={`absolute inset-x-5 top-6 space-y-3 transition-opacity duration-500 ${
              phase === 'paper' ? 'opacity-100' : 'opacity-0'
            }`}
          >
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-2.5 rounded-full bg-chip" style={{ width: `${70 + i * 5}%` }} />
            ))}
          </div>

          {/* Sliding questions */}
          <div className="space-y-5">
            {QUESTIONS.map((q, idx) => {
              const isVisible = idx < visibleCount
              return (
                <div
                  key={q.id}
                  className={`transition-all duration-700 ease-out ${
                    isVisible
                      ? 'translate-y-0 opacity-100'
                      : 'translate-y-8 opacity-0'
                  }`}
                  style={{ transitionDelay: isVisible ? `${idx * 80}ms` : '0ms' }}
                >
                  <p className="text-[13px] font-semibold leading-snug text-ink">
                    {q.id}. {q.text}
                  </p>
                  <div className="mt-2.5 space-y-1.5">
                    {q.options.map((opt) => (
                      <div
                        key={opt.letter}
                        className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-[12px] ${
                          opt.correct && phase === 'stamp'
                            ? 'border-leaf bg-leaf-soft font-semibold'
                            : 'border-line bg-white'
                        }`}
                      >
                        <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-chip text-[10px] font-bold">
                          {opt.letter}
                        </span>
                        <code className="font-sans text-[12px]">{opt.text}</code>
                      </div>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>

          {/* PASS stamp */}
          <div
            className={`pointer-events-none absolute inset-0 flex items-center justify-center transition-all duration-700 ${
              phase === 'stamp'
                ? 'scale-100 opacity-100'
                : 'scale-150 opacity-0'
            }`}
          >
            <div className="rotate-[-12deg] rounded-xl border-[3px] border-leaf px-6 py-3 shadow-lg">
              <div className="text-center">
                <div className="text-3xl font-black tracking-wider text-leaf">PASS</div>
                <div className="mt-0.5 text-[11px] font-bold uppercase tracking-widest text-leaf/80">
                  94% · Ready
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-line bg-chip/40 px-5 py-3 text-[11px] text-muted">
          <span>jobsprep.online</span>
          <span className="font-medium text-leaf">Score shared with recruiters</span>
        </div>
      </div>
    </div>
  )
}
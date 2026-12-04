import { useEffect, useState } from 'react'

const QUESTIONS = [
  {
    id: 1,
    text: 'A button needs keyboard support. Best choice?',
    options: [
      { letter: 'A', text: '<div onClick>' },
      { letter: 'B', text: '<button>', correct: true },
      { letter: 'C', text: '<span cursor>' },
    ],
  },
  {
    id: 2,
    text: 'When does useEffect run by default?',
    options: [
      { letter: 'A', text: 'Before paint' },
      { letter: 'B', text: 'After paint', correct: true },
      { letter: 'C', text: 'Only on unmount' },
    ],
  },
  {
    id: 3,
    text: 'Stop a form from submitting?',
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
      setTimeout(() => setPhase('q1'), 800),
      setTimeout(() => setPhase('q2'), 2100),
      setTimeout(() => setPhase('q3'), 3400),
      setTimeout(() => setPhase('stamp'), 4700),
    ]
    return () => timers.forEach(clearTimeout)
  }, [])

  const visibleCount =
    phase === 'paper' ? 0 :
    phase === 'q1' ? 1 :
    phase === 'q2' ? 2 : 3

  return (
    <div className="relative mx-auto w-full max-w-[300px]">
      {/* Soft ambient shadow */}
      <div className="absolute -inset-4 rounded-[2rem] bg-gradient-to-br from-black/[0.04] to-transparent blur-2xl" />

      {/* Floating wrapper – gentle continuous motion */}
      <div className="animate-float">
        <div className="relative">
          {/* Stacked depth cards (behind) */}
          <div className="absolute inset-0 translate-y-2 scale-[0.97] rounded-2xl border border-line/60 bg-white/80 shadow-sm" />
          <div className="absolute inset-0 translate-y-4 scale-[0.94] rounded-2xl border border-line/40 bg-white/60 shadow-sm" />

          {/* Main paper */}
          <div className="relative overflow-hidden rounded-2xl border border-line bg-white shadow-[0_25px_50px_-12px_rgba(0,0,0,0.15)]">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-line bg-chip/50 px-4 py-3">
              <div className="flex items-center gap-2">
                <div className="grid h-6 w-6 place-items-center rounded-md bg-ink text-[10px] font-bold text-paper">
                  JP
                </div>
                <div>
                  <p className="text-[11px] font-bold tracking-wide">Frontend Test</p>
                  <p className="text-[10px] text-muted">3 questions</p>
                </div>
              </div>
              <div className="text-right text-[10px] font-medium text-muted">
                <div>Q {Math.min(visibleCount, 3)} / 3</div>
                <div className="mt-0.5 h-1 w-12 overflow-hidden rounded-full bg-line">
                  <div
                    className="h-full rounded-full bg-leaf transition-all duration-700"
                    style={{ width: `${(visibleCount / 3) * 100}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Content area – fixed height so card stays compact */}
            <div className="relative h-[280px] overflow-hidden px-4 py-4">
              {/* Initial paper lines */}
              <div
                className={`absolute inset-x-4 top-5 space-y-2.5 transition-all duration-500 ${
                  phase === 'paper' ? 'opacity-100' : 'opacity-0 -translate-y-2'
                }`}
              >
                {[85, 70, 90, 60, 75].map((w, i) => (
                  <div
                    key={i}
                    className="h-2 rounded-full bg-chip"
                    style={{ width: `${w}%` }}
                  />
                ))}
              </div>

              {/* Stacked question cards */}
              <div className="relative h-full">
                {QUESTIONS.map((q, idx) => {
                  const isVisible = idx < visibleCount
                  // Each card sits a bit higher and slightly smaller than the one below
                  const stackOffset = (visibleCount - 1 - idx) * 8
                  const scale = 1 - (visibleCount - 1 - idx) * 0.03

                  return (
                    <div
                      key={q.id}
                      className={`absolute inset-x-0 transition-all duration-700 ease-out ${
                        isVisible
                          ? 'opacity-100'
                          : 'opacity-0 translate-y-10'
                      }`}
                      style={{
                        bottom: isVisible ? `${stackOffset}px` : 0,
                        transform: isVisible
                          ? `scale(${scale})`
                          : 'scale(0.95) translateY(40px)',
                        zIndex: idx + 1,
                        transitionDelay: isVisible ? `${idx * 60}ms` : '0ms',
                      }}
                    >
                      <div className="rounded-xl border border-line bg-white p-3.5 shadow-sm">
                        <p className="text-[12px] font-semibold leading-snug text-ink">
                          {q.id}. {q.text}
                        </p>
                        <div className="mt-2.5 space-y-1.5">
                          {q.options.map((opt) => (
                            <div
                              key={opt.letter}
                              className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                                opt.correct && phase === 'stamp'
                                  ? 'border-leaf bg-leaf-soft font-semibold'
                                  : 'border-line'
                              }`}
                            >
                              <span className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-chip text-[9px] font-bold">
                                {opt.letter}
                              </span>
                              <code className="font-sans">{opt.text}</code>
                            </div>
                          ))}
                        </div>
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
                <div className="rotate-[-14deg] rounded-xl border-[3px] border-leaf bg-white/90 px-5 py-2.5 shadow-lg backdrop-blur-sm">
                  <div className="text-center">
                    <div className="text-2xl font-black tracking-wider text-leaf">
                      PASS
                    </div>
                    <div className="mt-0.5 text-[10px] font-bold uppercase tracking-widest text-leaf/80">
                      94% · Ready
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between border-t border-line bg-chip/30 px-4 py-2.5 text-[10px] text-muted">
              <span>jobsprep.online</span>
              <span className="font-medium text-leaf">Shared with recruiters</span>
            </div>
          </div>
        </div>
      </div>

      {/* Float animation */}
      <style>{`
        @keyframes float {
          0%, 100% {
            transform: translateY(0px) rotate(-1.5deg);
          }
          50% {
            transform: translateY(-10px) rotate(1.5deg);
          }
        }
        .animate-float {
          animation: float 5.5s ease-in-out infinite;
        }
      `}</style>
    </div>
  )
}
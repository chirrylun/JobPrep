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

const PAPER = '#fcfbf7'
const INK = '#1a1a1a'
const MUTED = '#6b6760'

export default function HeroTestCard() {
  const [loop, setLoop] = useState(0)
  const [visibleLines, setVisibleLines] = useState(0)
  const [showStamp, setShowStamp] = useState(false)
  const [isVisible, setIsVisible] = useState(true)

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = []

    // Reset
    setIsVisible(true)
    setVisibleLines(0)
    setShowStamp(false)

    // 1. Reveal questions one by one (same cadence as Bachs)
    QUESTIONS.forEach((_, i) => {
      timers.push(
        setTimeout(() => setVisibleLines(i + 1), 600 + i * 380)
      )
    })

    // 2. Show PASS stamp after last question
    const stampDelay = 600 + QUESTIONS.length * 380 + 350
    timers.push(setTimeout(() => setShowStamp(true), stampDelay))

    // 3. After a few seconds, slide the card out
    timers.push(
      setTimeout(() => {
        setIsVisible(false)
        // 4. Restart the whole loop
        setTimeout(() => setLoop((c) => c + 1), 700)
      }, stampDelay + 2600)
    )

    return () => timers.forEach(clearTimeout)
  }, [loop])

  return (
    <div className="relative mx-auto w-full max-w-[420px] min-h-[480px]">
      {/* Soft ambient glow behind the tilted card */}
      <div
        className="pointer-events-none absolute left-1/2 top-8 h-[340px] w-[340px] -translate-x-1/2 rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(0,0,0,0.06) 0%, transparent 70%)',
        }}
      />

      {/* The receipt card */}
      <div
        style={{
          position: 'absolute',
          top: 28,
          left: '50%',
          marginLeft: -195,
          width: 390,
          background: PAPER,
          boxShadow:
            '0 2px 0 rgba(0,0,0,.04), 0 18px 36px rgba(0,0,0,.10), 0 1px 2px rgba(0,0,0,.05)',
          transformOrigin: 'top center',
          transform: isVisible
            ? 'translateY(0) rotate(-1.4deg)'
            : 'translateY(120%) rotate(-1.4deg)',
          transition: 'transform .65s cubic-bezier(.7,.05,.4,1)',
          fontFamily: '"JetBrains Mono", ui-monospace, monospace',
          color: INK,
        }}
      >
        {/* Perforated top edge */}
        <div
          style={{
            height: 8,
            display: 'flex',
            background: '#1a1a1a',
            overflow: 'hidden',
          }}
        >
          {Array.from({ length: 28 }).map((_, i) => (
            <span
              key={i}
              style={{
                flex: 1,
                background: PAPER,
                margin: '0 1px',
                clipPath: 'polygon(0 0, 100% 0, 50% 100%)',
              }}
            />
          ))}
        </div>

        {/* Paper content */}
        <div style={{ padding: '18px 22px 0', position: 'relative' }}>
          {/* Brand header */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              marginBottom: 12,
            }}
          >
            <div
              style={{
                width: 22,
                height: 22,
                background: '#000',
                borderRadius: 4,
                display: 'grid',
                placeItems: 'center',
                color: PAPER,
                fontSize: 9,
                fontWeight: 700,
                fontFamily: 'Inter, sans-serif',
              }}
            >
              JP
            </div>
            <div
              style={{
                fontFamily: 'Inter, sans-serif',
                fontWeight: 700,
                fontSize: 13,
                letterSpacing: '0.12em',
              }}
            >
              JOBSPREP
            </div>
          </div>

          {/* Meta row */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 10,
              color: MUTED,
              letterSpacing: '0.04em',
              marginBottom: 2,
            }}
          >
            <span>Frontend Test · 3 Qs</span>
            <span>Q {Math.min(visibleLines, 3)} / 3</span>
          </div>

          {/* Dashed separator */}
          <div
            style={{
              height: 1,
              background: `repeating-linear-gradient(to right, ${INK} 0, ${INK} 4px, transparent 4px, transparent 8px)`,
              margin: '12px 0',
              opacity: 0.55,
            }}
          />

          {/* Questions (line items) */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
              minHeight: 210,
            }}
          >
            {QUESTIONS.map((q, idx) => {
              const isShown = idx < visibleLines
              return (
                <div
                  key={q.id}
                  style={{
                    opacity: isShown ? 1 : 0,
                    transform: isShown ? 'translateY(0)' : 'translateY(6px)',
                    transition: 'opacity .22s, transform .22s',
                  }}
                >
                  <div
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      marginBottom: 6,
                      lineHeight: 1.35,
                    }}
                  >
                    {q.id}. {q.text}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {q.options.map((opt) => (
                      <div
                        key={opt.letter}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          fontSize: 11,
                          color: opt.correct && showStamp ? '#166534' : INK,
                          fontWeight: opt.correct && showStamp ? 600 : 400,
                        }}
                      >
                        <span
                          style={{
                            width: 16,
                            height: 16,
                            borderRadius: 999,
                            background: opt.correct && showStamp ? '#dcfce7' : '#f0efeb',
                            display: 'grid',
                            placeItems: 'center',
                            fontSize: 9,
                            fontWeight: 700,
                            flexShrink: 0,
                          }}
                        >
                          {opt.letter}
                        </span>
                        <code style={{ fontFamily: 'inherit' }}>{opt.text}</code>
                      </div>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>

          {/* Dashed separator before stamp area */}
          <div
            style={{
              height: 1,
              background: `repeating-linear-gradient(to right, ${INK} 0, ${INK} 4px, transparent 4px, transparent 8px)`,
              margin: '16px 0 12px',
              opacity: 0.55,
            }}
          />

          {/* Footer meta */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 10,
              color: MUTED,
              letterSpacing: '0.04em',
              paddingBottom: 18,
            }}
          >
            <span>jobsprep.online</span>
            <span>Shared with recruiters</span>
          </div>

          {/* PASS stamp – exact Bachs spring */}
          <div
            style={{
              position: 'absolute',
              left: '58%',
              top: '58%',
              pointerEvents: 'none',
              opacity: showStamp ? 0.88 : 0,
              transform: showStamp
                ? 'translate(-50%, -50%) rotate(-11deg) scale(1)'
                : 'translate(-50%, -50%) rotate(-11deg) scale(2.4)',
              transition:
                'opacity .12s, transform .35s cubic-bezier(.2, 1.5, .4, 1)',
            }}
          >
            <div
              style={{
                border: '3px solid rgba(22, 101, 52, 0.8)',
                color: 'rgba(22, 101, 52, 0.85)',
                padding: '7px 16px 5px',
                borderRadius: 4,
                textAlign: 'center',
                background:
                  'radial-gradient(circle at 30% 30%, rgba(22, 101, 52, 0.06) 0%, transparent 60%)',
                boxShadow: 'inset 0 0 0 1px rgba(22, 101, 52, 0.15)',
              }}
            >
              <div
                style={{
                  fontFamily: 'Inter, sans-serif',
                  fontWeight: 800,
                  fontSize: 28,
                  letterSpacing: '0.12em',
                  lineHeight: 1,
                }}
              >
                PASS
              </div>
              <div
                style={{
                  fontFamily: '"JetBrains Mono", monospace',
                  fontSize: 8,
                  letterSpacing: '0.18em',
                  marginTop: 3,
                }}
              >
                94% · READY
              </div>
            </div>
          </div>
        </div>

        {/* Perforated bottom edge */}
        <div
          style={{
            height: 8,
            display: 'flex',
            background: PAPER,
            overflow: 'hidden',
            marginTop: 4,
          }}
        >
          {Array.from({ length: 28 }).map((_, i) => (
            <span
              key={i}
              style={{
                flex: 1,
                background: PAPER,
                margin: '0 1px',
                clipPath: 'polygon(0 0, 100% 0, 50% 100%)',
                // Use a slightly darker tone so the notches are visible against the page
                backgroundColor: '#e8e6df',
              }}
            />
          ))}
        </div>
      </div>
    </div>
  )
}
import { useEffect, useState } from 'react'

const QUESTIONS = [
  {
    id: 1,
    text: 'A designer handed you a div that needs to work like a button. What do you do for accessibility?',
    options: [
      { letter: 'A', text: 'Just add onClick' },
      { letter: 'B', text: 'Use a real <button>', correct: true },
      { letter: 'C', text: 'Add cursor: pointer' },
    ],
  },
  {
    id: 2,
    text: 'When does useEffect run by default?',
    options: [
      { letter: 'A', text: 'Before the browser paints' },
      { letter: 'B', text: 'After the browser paints', correct: true },
      { letter: 'C', text: 'Only on unmount' },
    ],
  },
  {
    id: 3,
    text: 'How do you stop a form from submitting when the user clicks the button?',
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
  const [isVisible, setIsVisible] = useState(false) // starts hidden
  const [hasFadedIn, setHasFadedIn] = useState(false)

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = []

    // Reset everything
    setIsVisible(false)
    setHasFadedIn(false)
    setVisibleLines(0)
    setShowStamp(false)

    // 1. Soft fade-in so it never appears behind other content
    timers.push(
      setTimeout(() => {
        setIsVisible(true)
        setHasFadedIn(true)
      }, 120)
    )

    // 2. Reveal questions one by one
    QUESTIONS.forEach((_, i) => {
      timers.push(
        setTimeout(() => setVisibleLines(i + 1), 700 + i * 420)
      )
    })

    // 3. Show PASS stamp
    const stampDelay = 700 + QUESTIONS.length * 420 + 400
    timers.push(setTimeout(() => setShowStamp(true), stampDelay))

    // 4. Slide out and restart
    timers.push(
      setTimeout(() => {
        setIsVisible(false)
        setTimeout(() => setLoop((c) => c + 1), 750)
      }, stampDelay + 2800)
    )

    return () => timers.forEach(clearTimeout)
  }, [loop])

  return (
    <div className="relative mx-auto w-full max-w-[420px] min-h-[480px]">
      {/* Soft ambient glow */}
      <div
        className="pointer-events-none absolute left-1/2 top-10 h-[320px] w-[320px] -translate-x-1/2 rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(0,0,0,0.055) 0%, transparent 70%)',
        }}
      />

      {/* The card */}
      <div
        style={{
          position: 'absolute',
          top: 32,
          left: '50%',
          marginLeft: -195,
          width: 390,
          background: PAPER,
          borderRadius: 6,
          boxShadow:
            '0 2px 0 rgba(0,0,0,.04), 0 18px 36px rgba(0,0,0,.10), 0 1px 2px rgba(0,0,0,.05)',
          transformOrigin: 'top center',
          transform: isVisible
            ? 'translateY(0) rotate(-1.4deg)'
            : 'translateY(110%) rotate(-1.4deg)',
          opacity: hasFadedIn && isVisible ? 1 : 0,
          transition:
            'transform .7s cubic-bezier(.7,.05,.4,1), opacity .45s ease',
          fontFamily: '"JetBrains Mono", ui-monospace, monospace',
          color: INK,
        }}
      >
        {/* Clean top edge (no triangles) */}
        <div
          style={{
            height: 4,
            background: 'linear-gradient(to bottom, #e8e6df, transparent)',
            borderTopLeftRadius: 6,
            borderTopRightRadius: 6,
          }}
        />

        {/* Paper content */}
        <div style={{ padding: '18px 22px 20px', position: 'relative' }}>
          {/* Brand */}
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

          {/* Meta */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 10,
              color: MUTED,
              letterSpacing: '0.04em',
            }}
          >
            <span>Frontend interview · 3 questions</span>
            <span>Q {Math.min(visibleLines, 3)} / 3</span>
          </div>

          {/* Dashed line */}
          <div
            style={{
              height: 1,
              background: `repeating-linear-gradient(to right, ${INK} 0, ${INK} 4px, transparent 4px, transparent 8px)`,
              margin: '13px 0',
              opacity: 0.5,
            }}
          />

          {/* Questions */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
              minHeight: 220,
            }}
          >
            {QUESTIONS.map((q, idx) => {
              const isShown = idx < visibleLines
              return (
                <div
                  key={q.id}
                  style={{
                    opacity: isShown ? 1 : 0,
                    transform: isShown ? 'translateY(0)' : 'translateY(7px)',
                    transition: 'opacity .25s, transform .25s',
                  }}
                >
                  <div
                    style={{
                      fontSize: 12.5,
                      fontWeight: 600,
                      marginBottom: 7,
                      lineHeight: 1.4,
                    }}
                  >
                    {q.id}. {q.text}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    {q.options.map((opt) => (
                      <div
                        key={opt.letter}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          fontSize: 11.5,
                          color: opt.correct && showStamp ? '#166534' : INK,
                          fontWeight: opt.correct && showStamp ? 600 : 400,
                        }}
                      >
                        <span
                          style={{
                            width: 17,
                            height: 17,
                            borderRadius: 999,
                            background:
                              opt.correct && showStamp ? '#dcfce7' : '#f0efeb',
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

          {/* Bottom dashed line */}
          <div
            style={{
              height: 1,
              background: `repeating-linear-gradient(to right, ${INK} 0, ${INK} 4px, transparent 4px, transparent 8px)`,
              margin: '18px 0 12px',
              opacity: 0.5,
            }}
          />

          {/* Footer */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 10,
              color: MUTED,
              letterSpacing: '0.04em',
            }}
          >
            <span>jobsprep.online</span>
            <span>Shared with recruiters</span>
          </div>

          {/* PASS stamp */}
          <div
            style={{
              position: 'absolute',
              left: '57%',
              top: '56%',
              pointerEvents: 'none',
              opacity: showStamp ? 0.9 : 0,
              transform: showStamp
                ? 'translate(-50%, -50%) rotate(-11deg) scale(1)'
                : 'translate(-50%, -50%) rotate(-11deg) scale(2.4)',
              transition:
                'opacity .12s, transform .35s cubic-bezier(.2, 1.5, .4, 1)',
            }}
          >
            <div
              style={{
                border: '3px solid rgba(22, 101, 52, 0.82)',
                color: 'rgba(22, 101, 52, 0.88)',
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
      </div>
    </div>
  )
}
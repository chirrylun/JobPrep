import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useToast } from '../components/toastContext'
import { setVisibility } from '../lib/account'
import { ACCOUNT_KEY } from '../lib/useAccount'

/** "Let recruiters find you". Used on the home page and on the profile. */
export default function VisibilitySwitch({ visible }: { visible: boolean }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [busy, setBusy] = useState(false)

  async function toggle() {
    setBusy(true)
    const err = await setVisibility(!visible)
    if (err) toast.error('Could not save that', 'Check your connection and try again.')
    else {
      await queryClient.invalidateQueries({ queryKey: ACCOUNT_KEY })
      toast.success(visible ? 'Hidden from recruiters' : 'Recruiters can find you')
    }
    setBusy(false)
  }

  return (
    <div className="flex items-center justify-between gap-5">
      <div>
        <p className="text-lg font-semibold leading-snug">Let recruiters find you</p>
        <p className="text-sm text-muted">{visible ? 'On. Recruiters can see your profile.' : 'Off. Nobody can see your profile.'}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={visible}
        aria-label="Let recruiters find you"
        disabled={busy}
        onClick={() => void toggle()}
        className={`relative h-8 w-14 shrink-0 rounded-full transition disabled:opacity-50 ${visible ? 'bg-leaf' : 'bg-muted/40'}`}
      >
        <span className={`absolute top-1 h-6 w-6 rounded-full bg-white transition-all ${visible ? 'left-7' : 'left-1'}`} />
      </button>
    </div>
  )
}

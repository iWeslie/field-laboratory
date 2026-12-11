// tape session: what is missing before the device can record (no web midi, blocked, not connected),
// and the intro shown before a session starts.
import { useState, type ReactElement } from 'react'
import { Link } from 'react-router-dom'
import { midi } from '../../midi/midi'
import { useApp } from '../../state/store'
import { Button } from '../../ui/components/kit'
import { toast } from '../../ui/components/Toast'

export function DeviceNotice(): ReactElement {
  const status = useApp((s) => s.midi.status)
  const error = useApp((s) => s.midi.error)
  const [asking, setAsking] = useState(false)

  const connect = () => {
    if (asking) return
    setAsking(true)
    midi
      .init({ prompt: true })
      .then((st) => {
        if (st === 'denied') toast('midi access was blocked.', 'error')
        else if (st === 'ready' && !midi.connected)
          toast('midi is on. no OP–1 field found yet: plug it in over usb.', 'info')
      })
      .catch(() => toast('could not reach web midi.', 'error'))
      .finally(() => setAsking(false))
  }

  let text: string
  let action: ReactElement | null = null
  if (status === 'unsupported') {
    text = 'this browser has no web midi. the tape session needs chrome or edge on a computer.'
  } else if (status === 'denied') {
    text = 'midi access was blocked. allow midi for this site in the browser settings, then reload.'
  } else {
    text =
      status === 'ready'
        ? 'no OP–1 field found. plug it in over usb (and switch it on).'
        : 'the tape session records onto the real device. connect your OP–1 field first.'
    action = (
      <Button tone="black" size="sm" block={false} onClick={connect} disabled={asking || status === 'requesting'}>
        {asking || status === 'requesting' ? 'asking…' : status === 'ready' ? 'look again.' : 'connect.'}
      </Button>
    )
  }

  return (
    <div className="prs-notice">
      <p className="fs-15">{text}</p>
      {error && status !== 'unsupported' && <p className="fs-15 prs-notice-err">{error}</p>}
      <div className="prs-notice-row">
        {action}
        <Link to="/device" className="prs-notice-link fs-15">
          device settings →
        </Link>
      </div>
    </div>
  )
}

/** what the session is, before it starts */
export function SessionIntro(): ReactElement {
  return (
    <ol className="prs-intro fs-15">
      <li>
        <span>a</span>
        <p>
          the OP–1 field plays one sound at a time over midi. so the song goes onto its tape one track per pass, like a
          person would do it.
        </p>
      </li>
      <li>
        <span>b</span>
        <p>on the field: tempo screen set to midi sync, clock in and notes in on (com → midi). sequencer off.</p>
      </li>
      <li>
        <span>c</span>
        <p>
          for each track you arm it on the device. the app picks the sound, rewinds the tape, presses start and plays
          the part.
        </p>
      </li>
      <li>
        <span>d</span>
        <p>after four passes the field plays its own tape and the app performs a live mix on it.</p>
      </li>
    </ol>
  )
}

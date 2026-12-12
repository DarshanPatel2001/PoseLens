import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { takePhoto, useCamera } from './camera'
import type { Facing } from './camera'

function useImageUrl(blob: Blob | null) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const next = blob ? URL.createObjectURL(blob) : ''
    setUrl(next)
    return () => { if (next) URL.revokeObjectURL(next) }
  }, [blob])
  return url
}

export function App() {
  const [enabled, setEnabled] = useState(false)
  const [facing, setFacing] = useState<Facing>('environment')
  const [attempt, setAttempt] = useState(0)
  const [reference, setReference] = useState<File | null>(null)
  const [opacity, setOpacity] = useState(25)
  const [timer, setTimer] = useState(0)
  const [countdown, setCountdown] = useState(0)
  const [busy, setBusy] = useState(false)
  const [photo, setPhoto] = useState<Blob | null>(null)
  const [message, setMessage] = useState('')
  const referenceUrl = useImageUrl(reference)
  const photoUrl = useImageUrl(photo)
  const frame = useRef<HTMLDivElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const selection = useRef(0)
  const shot = useRef(0)
  const { video, status, error, mirrored } = useCamera(enabled, facing, attempt)

  useEffect(() => {
    if (status !== 'ready') setCountdown(0)
  }, [status])

  async function selectReference(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    const id = ++selection.current
    const url = URL.createObjectURL(file)
    try {
      const image = new Image()
      image.src = url
      await image.decode()
      if (id === selection.current) {
        setReference(file)
        setMessage('')
      }
    } catch {
      if (id === selection.current) setMessage('This image could not be opened. Try a JPEG, PNG, or WebP file.')
    } finally {
      URL.revokeObjectURL(url)
    }
  }

  const capture = useCallback(async () => {
    if (status !== 'ready' || !video.current || !frame.current || busy) return
    const id = ++shot.current
    setBusy(true)
    setMessage('')
    try {
      const captured = await takePhoto(video.current, frame.current, mirrored)
      if (id === shot.current) {
        setPhoto(captured)
        setMessage('Photo ready to download.')
      }
    } catch {
      if (id === shot.current) setMessage('The photo could not be captured. Try again.')
    } finally {
      if (id === shot.current) setBusy(false)
    }
  }, [busy, mirrored, status, video])

  useEffect(() => {
    if (countdown === 0 || status !== 'ready') return
    const id = window.setTimeout(() => {
      if (countdown === 1) void capture()
      setCountdown(countdown - 1)
    }, 1000)
    return () => window.clearTimeout(id)
  }, [capture, countdown, status])

  function resetShot() {
    ++shot.current
    setBusy(false)
    setCountdown(0)
    setMessage('')
  }

  return (
    <main className="shell">
      <header className="header">
        <div className="brand"><span className="brand-mark" aria-hidden="true" />PoseLens</div>
        <span className="privacy"><span aria-hidden="true" /> On-device only</span>
      </header>
      <div className="layout">
        <section className="camera-panel" aria-label="Camera">
          <div className="panel-heading">
            <h1>Viewfinder</h1>
            <span className={status === 'ready' ? 'live' : 'muted'}>
              {status === 'ready' ? '● Live' : status === 'starting' ? 'Starting…' : 'Camera off'}
            </span>
          </div>
          <div className="frame" ref={frame}>
            <video ref={video} muted playsInline aria-label="Live camera feed"
              className={`${status === 'ready' ? 'visible' : ''} ${mirrored ? 'mirrored' : ''}`} />
            {referenceUrl && <img className="reference" src={referenceUrl} alt=""
              style={{ opacity: opacity / 100 }} />}
            <div className="guides" aria-hidden="true"><i /><i /><i /><i /></div>
            {status !== 'ready' && <div className="camera-prompt">
              <div className="focus-mark" aria-hidden="true"><span /></div>
              <h2>{status === 'error' ? 'Camera unavailable' : status === 'starting' ? 'Connecting camera' : 'Start your camera'}</h2>
              <p role={error ? 'alert' : undefined}>{status === 'error' ? error
                : status === 'starting' ? 'Allow access if your browser asks.' : 'Line up your shot with a reference photo.'}</p>
              {status !== 'starting' && <button className="primary" onClick={() => {
                setEnabled(true)
                setAttempt(value => value + 1)
              }}>{status === 'error' ? 'Try again' : 'Enable camera'}</button>}
            </div>}
            {countdown > 0 && <div className="countdown" role="status" aria-label={`${countdown} seconds remaining`}>{countdown}</div>}
          </div>
          <div className="camera-controls">
            <button type="button" onClick={() => {
              resetShot()
              setFacing(facing === 'environment' ? 'user' : 'environment')
            }}>Switch camera <small>{facing === 'environment' ? 'Rear' : 'Front'}</small></button>
            <button className="shutter" type="button" aria-label={countdown ? 'Cancel timer' : 'Take photo'}
              disabled={status !== 'ready' || busy} onClick={() => {
                if (countdown) setCountdown(0)
                else if (timer) setCountdown(timer)
                else void capture()
              }}><span>{countdown > 0 ? '×' : ''}</span></button>
            <button type="button" disabled={!enabled} onClick={() => {
              resetShot()
              setEnabled(false)
            }}>Stop camera</button>
          </div>
        </section>
        <aside className="settings" aria-label="Photo settings">
          <section className="card">
            <h2>Reference</h2>
            <p>Choose a photo to guide your framing.</p>
            <div className="reference-picker">
              {referenceUrl && <img src={referenceUrl} alt="Selected reference" />}
              <button type="button" onClick={() => fileInput.current?.click()}>{reference ? 'Replace photo' : 'Choose photo'}</button>
              {reference && <button type="button" onClick={() => {
                ++selection.current
                setReference(null)
                setMessage('')
              }}>Remove</button>}
              <input ref={fileInput} type="file" accept="image/*" hidden onChange={selectReference} />
            </div>
            <label className="range-label" htmlFor="opacity">Overlay opacity <output>{opacity}%</output></label>
            <input id="opacity" type="range" min="0" max="100" value={opacity} disabled={!reference}
              onChange={event => setOpacity(Number(event.target.value))} />
          </section>
          <section className="card">
            <fieldset>
              <legend>Self-timer</legend>
              <div className="timer-options">
                {[0, 3, 5, 10].map(seconds => <label key={seconds}>
                  <input type="radio" name="timer" checked={timer === seconds} disabled={countdown > 0}
                    onChange={() => setTimer(seconds)} />
                  <span>{seconds ? `${seconds}s` : 'Off'}</span>
                </label>)}
              </div>
            </fieldset>
          </section>
          {message && <p className="message" role="status">{message}</p>}
          {photoUrl && <section className="card result">
            <h2>Your photo</h2>
            <img src={photoUrl} alt="Captured photo" />
            <a className="primary" href={photoUrl} download="poselens-photo.jpg">Download JPEG</a>
          </section>}
          <p className="privacy-note">Camera frames and photos stay in this browser. Downloads are saved to your device.</p>
        </aside>
      </div>
    </main>
  )
}

import { useEffect, useRef, useState } from 'react'

export type Facing = 'environment' | 'user'
type Status = 'off' | 'starting' | 'ready' | 'error'

function cameraError(error: unknown, facing: Facing) {
  switch (error instanceof DOMException ? error.name : '') {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Camera access was blocked. Allow camera access in your browser settings, then try again.'
    case 'NotFoundError':
    case 'OverconstrainedError':
      return `No ${facing === 'user' ? 'front' : 'rear'} camera was found. Try switching cameras.`
    case 'NotReadableError':
    case 'AbortError':
      return 'The camera is unavailable. Close other apps using it and try again.'
    default:
      return 'The camera could not start. Try again or switch cameras.'
  }
}

export function useCamera(enabled: boolean, facing: Facing, attempt: number) {
  const video = useRef<HTMLVideoElement>(null)
  const [status, setStatus] = useState<Status>('off')
  const [error, setError] = useState('')
  const [mirrored, setMirrored] = useState(false)

  useEffect(() => {
    if (!enabled || !video.current) {
      setStatus('off')
      return
    }
    const element = video.current
    let disposed = false
    let stream: MediaStream | undefined
    function release() {
      stream?.getTracks().forEach(track => track.stop())
      if (element.srcObject === stream) element.srcObject = null
    }
    async function start() {
      setStatus('starting')
      setError('')
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setError(window.isSecureContext
          ? 'This browser does not support camera access.'
          : 'Camera access requires HTTPS or localhost. Open PoseLens using a secure address.')
        setStatus('error')
        return
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { exact: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        }).catch(error => {
          // A single webcam may omit facing metadata. Keep the front option usable.
          if (facing !== 'user' || disposed || !(error instanceof DOMException)
            || !['OverconstrainedError', 'NotFoundError'].includes(error.name)) throw error
          return navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'user' } } })
        })
        if (disposed) {
          release()
          return
        }
        const track = stream.getVideoTracks()[0]
        track.addEventListener('ended', () => {
          if (disposed) return
          release()
          setError('The camera disconnected. Reconnect it and try again.')
          setStatus('error')
        }, { once: true })
        setMirrored((track.getSettings().facingMode ?? facing) === 'user')
        element.srcObject = stream
        await element.play()
        if (!disposed && track.readyState === 'live') setStatus('ready')
      } catch (cause) {
        release()
        if (!disposed) {
          setError(cameraError(cause, facing))
          setStatus('error')
        }
      }
    }
    void start()
    return () => {
      disposed = true
      release()
    }
  }, [enabled, facing, attempt])

  return { video, status, error, mirrored }
}

export function takePhoto(video: HTMLVideoElement, frame: HTMLElement, mirrored: boolean) {
  const { videoWidth, videoHeight } = video
  const { width, height } = frame.getBoundingClientRect()
  if (!videoWidth || !videoHeight || !width || !height || video.readyState < 2) {
    return Promise.reject(new Error('The camera frame is unavailable.'))
  }
  // Match the centered object-fit: cover crop used by the viewfinder.
  const ratio = width / height
  const cropWidth = Math.min(videoWidth, videoHeight * ratio)
  const cropHeight = Math.min(videoHeight, videoWidth / ratio)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(cropWidth))
  canvas.height = Math.max(1, Math.round(cropHeight))
  const context = canvas.getContext('2d')
  if (!context) return Promise.reject(new Error('Photo capture is unavailable.'))
  if (mirrored) {
    context.translate(canvas.width, 0)
    context.scale(-1, 1)
  }
  context.drawImage(video, (videoWidth - cropWidth) / 2, (videoHeight - cropHeight) / 2,
    cropWidth, cropHeight, 0, 0, canvas.width, canvas.height)
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Photo encoding failed.')), 'image/jpeg', 0.94)
  })
}

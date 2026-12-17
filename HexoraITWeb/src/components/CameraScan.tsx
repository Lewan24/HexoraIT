import { useEffect, useRef, useState } from 'react'
import { tr } from '../i18n'

export default function CameraScan({ onCode }: { onCode: (text: string) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [failed, setFailed] = useState(false)
  const handler = useRef(onCode)
  useEffect(() => { handler.current = onCode }, [onCode])
  useEffect(() => {
    let stream: MediaStream | undefined
    let timer: number | undefined
    let active = true
    function stop() {
      stream?.getTracks().forEach(track => track.stop())
      window.clearTimeout(timer)
    }
    async function start() {
      const { default: decode } = await import('jsqr')
      if (!active) return
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      const el = video.current
      if (!active || !el) return stop()
      el.srcObject = stream
      await el.play()
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!
      function read() {
        if (!active || !el) return
        if (el.videoWidth && el.videoHeight) {
          const scale = Math.min(1, 960 / Math.max(el.videoWidth, el.videoHeight))
          canvas.width = el.videoWidth * scale
          canvas.height = el.videoHeight * scale
          ctx.drawImage(el, 0, 0, canvas.width, canvas.height)
          const match = decode(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)
          if (match) { stop(); handler.current(match.data); return }
        }
        timer = window.setTimeout(read, 220)
      }
      read()
    }
    void start().catch(() => { stop(); if (active) setFailed(true) })
    return () => { active = false; stop() }
  }, [])
  return failed ? <p role="alert">{tr('Camera unavailable. Use HTTPS and allow camera access, or search manually.')}</p>
    : <video ref={video} muted playsInline className="mx-auto max-h-56 w-full rounded-lg bg-black object-contain" />
}

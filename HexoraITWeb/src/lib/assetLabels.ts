import QRCode from 'qrcode'
import { PDFDocument, rgb } from 'pdf-lib'
import { assetLink, download } from './stocktake'

export async function labels(org: string, devices: { id: string; name: string; number?: string }[]) {
  const doc = await PDFDocument.create()
  const mm = 72 / 25.4
  const w = 64 * mm, h = 32 * mm
  const single = devices.length === 1
  const canvas = document.createElement('canvas')
  canvas.width = 960
  canvas.height = 480
  const ctx = canvas.getContext('2d')!
  const code = document.createElement('canvas')
  const sheet = () => doc.addPage(single ? [w, h] : [210 * mm, 297 * mm])
  let page = sheet()
  for (const [i, device] of devices.entries()) {
    if (i && i % 24 === 0) page = sheet()
    const x = single ? 0 : (9 + i % 3 * 64) * mm
    const y = single ? 0 : (297 - 20.5 - (Math.floor(i % 24 / 3) + 1) * 32) * mm
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    await QRCode.toCanvas(code, assetLink(location.href, org, device.id), { margin: 4, width: 420, errorCorrectionLevel: 'M' })
    ctx.drawImage(code, 16, 30)
    ctx.fillStyle = '#171d28'
    ctx.font = 'bold 28px Arial'
    ctx.fillText('HexoraIT', 450, 82)
    ctx.font = 'bold 44px Arial'
    const name = Array.from(device.name)
    for (let line = 0; line < 3 && name.length; line++) {
      let n = name.length
      while (n > 1 && ctx.measureText(name.slice(0, n).join('')).width > 460) n--
      const part = name.splice(0, n).join('')
      ctx.fillText(part + (line === 2 && name.length ? '…' : ''), 450, 168 + line * 54, 478)
    }
    ctx.font = '35px monospace'
    if (device.number) ctx.fillText(device.number, 450, 354, 476)
    ctx.font = '25px monospace'
    ctx.fillText('#' + device.id.slice(0, 8), 450, 419)
    const image = await doc.embedPng(canvas.toDataURL())
    page.drawImage(image, { x, y, width: w, height: h })
    page.drawRectangle({ x, y, width: w, height: h, borderColor: rgb(.75,.75,.75), borderWidth: .25 })
  }
  download(new Blob([new Uint8Array(await doc.save())], { type: 'application/pdf' }), 'HexoraIT-QR.pdf')
}

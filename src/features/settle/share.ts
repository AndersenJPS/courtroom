/** Browser helpers for sharing. All degrade gracefully. */

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    let ok = false
    try {
      ok = document.execCommand('copy')
    } catch {
      ok = false
    }
    ta.remove()
    return ok
  }
}

export const whatsappUrl = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`

type HostDownloads = { save(r: { filename: string; data: Blob }): Promise<{ status: string }> }
let hostDl: Promise<HostDownloads | null> | null = null

/** Inside the claude.ai artifact viewer, files must go through its downloads capability. */
function hostDownloads(): Promise<HostDownloads | null> {
  const c = (window as unknown as { claude?: { use?: (n: string) => Promise<unknown> } }).claude
  if (!c?.use) return Promise.resolve(null)
  hostDl ??= c.use('downloads').then((x) => (x as HostDownloads | null) ?? null, () => null)
  return hostDl
}

export async function downloadBlob(blob: Blob, filename: string): Promise<'saved' | 'cancelled'> {
  const host = await hostDownloads()
  if (host) {
    try {
      await host.save({ filename, data: blob })
      return 'saved'
    } catch (e) {
      if ((e as { code?: string })?.code === 'declined') return 'cancelled'
      throw new Error("This view can't save files. Open CourtRoom in a browser to download.")
    }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
  return 'saved'
}

/** Share a file with the OS share sheet; falls back to download. Returns how it went. */
export async function shareFile(blob: Blob, filename: string, title: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([blob], filename, { type: blob.type })
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title })
      return 'shared'
    }
  } catch (e) {
    if ((e as DOMException)?.name === 'AbortError') return 'cancelled'
  }
  return (await downloadBlob(blob, filename)) === 'saved' ? 'downloaded' : 'cancelled'
}

export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl)
  return res.blob()
}

/** Downscale an image file to a JPEG data URL of at most ~300 KB. */
export async function compressImage(file: File, maxSide = 800): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image()
      i.onload = () => resolve(i)
      i.onerror = () => reject(new Error('That file is not an image we can read'))
      i.src = url
    })
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.width * scale)
    canvas.height = Math.round(img.height * scale)
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    let q = 0.85
    let out = canvas.toDataURL('image/jpeg', q)
    while (out.length > 400_000 && q > 0.4) {
      q -= 0.15
      out = canvas.toDataURL('image/jpeg', q)
    }
    return out
  } finally {
    URL.revokeObjectURL(url)
  }
}

export const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'session'

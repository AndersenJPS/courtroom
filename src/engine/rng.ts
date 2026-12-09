export interface Rng {
  next(): number
  int(maxExclusive: number): number
  shuffle<T>(a: readonly T[]): T[]
}

export function createRng(seed: number): Rng {
  let t = seed >>> 0
  const next = () => {
    t = (t + 0x6d2b79f5) >>> 0
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
  const int = (n: number) => Math.floor(next() * n)
  const shuffle = <T,>(a: readonly T[]): T[] => {
    const out = a.slice()
    for (let i = out.length - 1; i > 0; i--) {
      const j = int(i + 1)
      ;[out[i], out[j]] = [out[j], out[i]]
    }
    return out
  }
  return { next, int, shuffle }
}

export function subSeed(seed: number, ...parts: number[]): number {
  let h = seed >>> 0
  for (const p of parts) h = Math.imul(h ^ (p + 0x9e3779b9), 0x85ebca6b) >>> 0
  return h
}

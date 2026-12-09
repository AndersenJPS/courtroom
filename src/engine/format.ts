import type { Format } from './types'

const group = (n: number) => Math.round(Math.abs(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')

export function formatRp(n: number): string {
  return `${n < 0 ? '-' : ''}Rp${group(n)}`
}

export function parseRp(s: string): number {
  const digits = s.replace(/\D/g, '')
  return digits ? Number(digits) : 0
}

export function formatPoints(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1)
}

export function formatDiff(n: number): string {
  return n > 0 ? `+${n}` : String(n)
}

export const FORMAT_LABEL: Record<Format, string> = { AMERICANO: 'Americano', MEXICANO: 'Mexicano', CASUAL: 'Balanced' }

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function formatDate(d: Date): string {
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

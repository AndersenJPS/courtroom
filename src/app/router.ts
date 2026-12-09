import { useEffect, useState } from 'react'

export type Route =
  | { name: 'home' }
  | { name: 'new' }
  | { name: 'session'; id: string }
  | { name: 'standings'; id: string }
  | { name: 'settle'; id: string }

export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean)
  if (parts[0] === 'new') return { name: 'new' }
  if (parts[0] === 's' && parts[1]) {
    const id = decodeURIComponent(parts[1])
    if (parts[2] === 'standings') return { name: 'standings', id }
    if (parts[2] === 'settle') return { name: 'settle', id }
    return { name: 'session', id }
  }
  return { name: 'home' }
}

export function go(path: string) {
  window.location.hash = path
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(window.location.hash))
  useEffect(() => {
    const on = () => {
      setRoute(parseHash(window.location.hash))
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return route
}

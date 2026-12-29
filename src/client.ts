import type { View } from './access'
import type { Peer } from './world/engine'
import type { Command } from './model'
import { createClient } from '@supabase/supabase-js'
const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
  key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
/** Why a sign-in failed, as Supabase names it. */
export let trouble = ''
/** How this page was opened: back from a sign-in that worked, from one that didn't, or neither. */
export const arrival = arrive()
export const cloud = url && key ? createClient(url, key) : null
function arrive() {
  if (typeof window === 'undefined') return ''
  if (new URLSearchParams(location.hash.slice(1)).has('access_token')) return 'in'
  return tidyAddress() ? 'failed' : ''
}
/** Takes a sign-in error out of the address, so it isn't shown, shared or bookmarked. Says whether there was one. */
export function tidyAddress() {
  const here = new URL(location.href),
    hash = new URLSearchParams(here.hash.slice(1)),
    keys = ['error', 'error_code', 'error_description']
  if (!keys.some((k) => here.searchParams.has(k) || hash.has(k))) return false
  trouble ||= hash.get('error_code') ?? here.searchParams.get('error_code') ?? ''
  for (const k of [...keys, 'sb']) {
    here.searchParams.delete(k)
    hash.delete(k)
  }
  here.hash = hash.toString()
  history.replaceState(history.state, '', here)
  return true
}
export const local =
  (process.env.NODE_ENV === 'development' && !cloud) || process.env.NEXT_PUBLIC_OFFLINE === 'yes'
export type RequestData = { cmd?: Command; role?: string; room?: string; pos?: Peer }
export type Reply = { view?: View; peers?: Peer[]; error?: string }
declare global {
  interface Window {
    offline?: (q: RequestData) => Promise<Reply>
  }
}
export async function request(q: RequestData = {}) {
  if (local) q.role = sessionStorage.getItem('role') || 'guest'
  if (local && window.offline) return window.offline(q)
  const token = (await cloud?.auth.getSession())?.data.session?.access_token
  const res = await fetch('/api/campus', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: JSON.stringify(q),
  })
  const data: Reply = await res.json()
  if (data.error) throw Error(data.error)
  return data
}

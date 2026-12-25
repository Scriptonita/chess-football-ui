/** The longest wait between the two touches of a double tap, and how far apart they may
 *  land (the distance Android allows). */
export const DOUBLE_TAP_MS = 500
export const DOUBLE_TAP_PX = 100

export interface Press { x: number; y: number; at: number }

/** The last two presses on the page. What appears under a press is often mounted by that
 *  very press, too late to listen for it. */
let last: Press | null = null
let previous: Press | null = null
if (typeof window !== 'undefined') {
  window.addEventListener('click', e => {
    if (e.detail === 0) return
    previous = last
    last = { x: e.clientX, y: e.clientY, at: e.timeStamp }
  }, true)
}

export const lastPress = () => last

/**
 * Whether a click is the second of a double press, on whatever the first one has put
 * under it. A mouse counts its clicks; a touch is told by how soon and how near it comes.
 * One with no pointer (the keyboard, a screen reader) never is.
 */
export function isSecondPress(e: { detail: number; clientX: number; clientY: number; timeStamp: number }): boolean {
  if (e.detail !== 1) return e.detail > 1
  // The listener above has already counted this one.
  const before = last?.at === e.timeStamp ? previous : last
  return !!before && e.timeStamp - before.at < DOUBLE_TAP_MS && Math.hypot(e.clientX - before.x, e.clientY - before.y) <= DOUBLE_TAP_PX
}

import type { MoveHistoryEntry } from '@scriptonita/chess-football-engine'

const same = (a: MoveHistoryEntry, b: MoveHistoryEntry) =>
    a.at === b.at && a.type === b.type && a.turnNumber === b.turnNumber && a.pieceSide === b.pieceSide
    && a.to.x === b.to.x && a.to.y === b.to.y && a.from?.x === b.from?.x && a.from?.y === b.from?.y

/**
 * The entries `next` adds to `previous`, found by the identity of the last entry
 * already seen, not by length: the engine keeps a sliding window of the history (60
 * entries), so a full history keeps its length while it moves on (Story 8.5).
 *
 * A history that does not contain the last entry seen is a new one (a goal's
 * kickoff, another match loaded): nothing of it is news, so nothing is returned.
 */
export function newHistoryEntries(previous: readonly MoveHistoryEntry[] | undefined, next: readonly MoveHistoryEntry[] | undefined): MoveHistoryEntry[] {
    if (!previous || !next || next === previous) return []
    const last = previous.at(-1)
    if (!last) return [...next]
    for (let i = next.length - 1; i >= 0; i--) {
        if (same(next[i], last)) return next.slice(i + 1)
    }
    return []
}

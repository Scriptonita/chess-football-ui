import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import GameBoard from './game-board'
import { useGameStore, getInitialBoardState } from '../../store/use-game-store'

// Story 9.7. No framer-motion mock here (game-board.test.tsx has one): the pieces' and
// the ball's transforms are what is checked.
describe('GameBoard — pieces drawn over their squares when the board is turned', () => {
  const squareOf = (cell: Element) => cell.id.match(/-sq-(\d+)-(\d+)$/)!.slice(1).map(Number)
  /** [column, row] read off a `translateX(n%) translateY(m%)` style, in squares. */
  const at = (el: Element) => {
    const st = el.getAttribute('style') ?? ''
    const num = (axis: string) => Number(st.match(new RegExp(`translate${axis}\\((-?[\\d.]+)`))?.[1] ?? 0)
    return [num('X') / 100, num('Y') / 100]
  }
  const drawnAt = (x: number, y: number) => {
    const rows = screen.getAllByRole('row').map(r => [...r.querySelectorAll('[role="gridcell"]')].map(squareOf))
    for (let r = 0; r < rows.length; r++) for (let c = 0; c < rows[r].length; c++) if (rows[r][c][0] === x && rows[r][c][1] === y) return [c, r]
    throw new Error(`square ${x},${y} not drawn`)
  }

  it('playing black, every piece and the ball sit on their own square', () => {
    const board = getInitialBoardState('black')
    useGameStore.setState({ boardState: board })
    const { container } = render(<GameBoard userSide={null} perspective="black" />)
    for (const p of board.pieces) {
      expect([p.id, ...at(container.querySelector(`[data-piece-id="${p.id}"]`)!)]).toEqual([p.id, ...drawnAt(p.pos.x, p.pos.y)])
    }
    expect(at(container.querySelector('[style*="z-index: 50"]')!)).toEqual(drawnAt(board.ball.pos.x, board.ball.pos.y))
  })
})

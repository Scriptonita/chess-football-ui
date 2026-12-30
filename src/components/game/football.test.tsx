import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { BallOnSquare, Football } from './football'
import { REQUIRED_TOKENS } from '../../tokens'

describe('Football', () => {
  it('takes its colour from the --ball-color token, not from the pass-highlight blue', () => {
    const { container } = render(<Football />)
    const html = container.innerHTML
    expect(html).toContain('var(--ball-color')
    // The old hardcoded sky-blue ramp shared its hue with --pass-highlight.
    for (const blue of ['#38bdf8', '#bae6fd', '#f0f9ff']) expect(html).not.toContain(blue)
  })

  it('lists --ball-color in the token contract apps assert', () => {
    expect(REQUIRED_TOKENS).toContain('--ball-color')
  })
})

describe('BallOnSquare', () => {
  const place = (held: boolean) => {
    const { getByTestId } = render(<BallOnSquare held={held} />)
    const { left, top, width } = getByTestId('ball').style
    return [left, top, width].map(parseFloat)
  }

  it('is in the middle of the square while loose', () => {
    const [left, top, width] = place(false)
    expect(left! + width! / 2).toBe(50)
    expect(top! + width! / 2).toBe(50)
  })

  it('leaves the middle to the piece that carries it', () => {
    const [left, top] = place(true)
    expect(left).toBeGreaterThan(50)
    expect(top).toBeGreaterThan(50)
  })
})

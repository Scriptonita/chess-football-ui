import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ConfirmDialog } from './confirm-dialog'

const props = {
  open: true,
  title: 'End turn?',
  description: 'You still have action points left.',
  confirmLabel: 'End turn',
  cancelLabel: 'Keep playing',
}

describe('ConfirmDialog', () => {
  it('renders nothing while closed', () => {
    render(<ConfirmDialog {...props} open={false} onConfirm={vi.fn()} onCancel={vi.fn()} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('names itself from its own title and description', () => {
    render(<ConfirmDialog {...props} onConfirm={vi.fn()} onCancel={vi.fn()} />)
    const dialog = screen.getByRole('dialog', { name: 'End turn?' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog).toHaveAccessibleDescription('You still have action points left.')
  })

  it('moves focus into the dialog on open', () => {
    render(<ConfirmDialog {...props} onConfirm={vi.fn()} onCancel={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Keep playing' })).toHaveFocus()
  })

  it('traps Tab inside the dialog instead of letting it walk the page behind', () => {
    render(<ConfirmDialog {...props} onConfirm={vi.fn()} onCancel={vi.fn()} />)
    const cancel = screen.getByRole('button', { name: 'Keep playing' })
    const confirm = screen.getByRole('button', { name: 'End turn' })

    confirm.focus()
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(cancel).toHaveFocus()

    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
    expect(confirm).toHaveFocus()
  })

  it('treats Escape as cancel', () => {
    const onCancel = vi.fn()
    const onConfirm = vi.fn()
    render(<ConfirmDialog {...props} onConfirm={onConfirm} onCancel={onCancel} />)

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('returns focus to whatever opened it', () => {
    const opener = document.createElement('button')
    document.body.appendChild(opener)
    opener.focus()

    const { rerender } = render(<ConfirmDialog {...props} onConfirm={vi.fn()} onCancel={vi.fn()} />)
    expect(opener).not.toHaveFocus()

    rerender(<ConfirmDialog {...props} open={false} onConfirm={vi.fn()} onCancel={vi.fn()} />)
    expect(opener).toHaveFocus()

    opener.remove()
  })

  it('with safeDefault, cancelling is the primary answer', () => {
    render(<ConfirmDialog {...props} safeDefault onConfirm={vi.fn()} onCancel={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Keep playing' })).toHaveClass('bg-accent-green-dark')
    expect(screen.getByRole('button', { name: 'End turn' })).not.toHaveClass('bg-accent-green-dark')
  })

  it('without it, confirming is', () => {
    render(<ConfirmDialog {...props} onConfirm={vi.fn()} onCancel={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'End turn' })).toHaveClass('bg-accent-green-dark')
  })

  it('gives the focus back to returnFocus when asked, not to what had it', () => {
    const opener = document.createElement('button')
    const target = document.createElement('button')
    document.body.append(opener, target)
    opener.focus()
    const ref = { current: target }
    const { rerender } = render(<ConfirmDialog {...props} returnFocus={ref} onConfirm={vi.fn()} onCancel={vi.fn()} />)
    rerender(<ConfirmDialog {...props} open={false} returnFocus={ref} onConfirm={vi.fn()} onCancel={vi.fn()} />)
    expect(target).toHaveFocus()
    opener.remove(); target.remove()
  })

  it('shows the eyebrow above the title', () => {
    render(<ConfirmDialog {...props} eyebrow="Turn in progress" onConfirm={vi.fn()} onCancel={vi.fn()} />)
    expect(screen.getByText('Turn in progress')).toBeInTheDocument()
  })

  it('a press on the backdrop cancels, the second press of a double click does not', () => {
    const onCancel = vi.fn()
    render(<ConfirmDialog {...props} onConfirm={vi.fn()} onCancel={onCancel} />)
    const backdrop = screen.getByRole('dialog').parentElement!
    fireEvent.click(backdrop, { detail: 2 })
    expect(onCancel).not.toHaveBeenCalled()
    fireEvent.click(backdrop, { detail: 1 })
    expect(onCancel).toHaveBeenCalledOnce()
  })

  it('a held Enter does not press the focused answer again', () => {
    render(<ConfirmDialog {...props} onConfirm={vi.fn()} onCancel={vi.fn()} />)
    const keep = screen.getByRole('button', { name: 'Keep playing' })
    expect(fireEvent.keyDown(keep, { key: 'Enter', repeat: true })).toBe(false)
    expect(fireEvent.keyDown(keep, { key: ' ', repeat: true })).toBe(false)
    expect(fireEvent.keyDown(keep, { key: 'Enter' })).toBe(true)
  })

  it('the second press of a double click is no answer; the next press of its own is', () => {
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    render(<ConfirmDialog {...props} onConfirm={onConfirm} onCancel={onCancel} />)
    for (const name of ['End turn', 'Keep playing']) fireEvent.click(screen.getByRole('button', { name }), { detail: 2 })
    fireEvent.click(screen.getByRole('button', { name: 'End turn' }), { detail: 3 })
    expect(onConfirm).not.toHaveBeenCalled()
    expect(onCancel).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'End turn' }), { detail: 1 })
    expect(onConfirm).toHaveBeenCalledOnce()
    // From the keyboard, or a screen reader, a press counts no clicks.
    fireEvent.click(screen.getByRole('button', { name: 'Keep playing' }), { detail: 0 })
    expect(onCancel).toHaveBeenCalledOnce()
  })

  it('with onDismiss, Escape and the backdrop close the question without giving the cancel button\'s answer', () => {
    const onCancel = vi.fn()
    const onDismiss = vi.fn()
    render(<ConfirmDialog {...props} onConfirm={vi.fn()} onCancel={onCancel} onDismiss={onDismiss} />)
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.click(screen.getByRole('dialog').parentElement!, { detail: 1 })
    expect(onDismiss).toHaveBeenCalledTimes(2)
    expect(onCancel).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Keep playing' }))
    expect(onCancel).toHaveBeenCalledOnce()
    expect(onDismiss).toHaveBeenCalledTimes(2)
  })

  it('nor is the second touch of a double tap, which Safari counts as a click of its own', () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(1_000)
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    render(<ConfirmDialog {...props} onConfirm={onConfirm} onCancel={onCancel} />)
    const press = (target: Element, pointerType: string, at: number) => {
      fireEvent(target, Object.assign(new MouseEvent('pointerdown', { bubbles: true }), { pointerType }))
      const click = new MouseEvent('click', { bubbles: true, detail: 1 })
      Object.defineProperty(click, 'timeStamp', { value: at })
      fireEvent(target, click)
    }
    const confirm = screen.getByRole('button', { name: 'End turn' })
    press(confirm, 'touch', 1_300)
    press(screen.getByRole('dialog').parentElement!, 'touch', 1_300)
    expect(onConfirm).not.toHaveBeenCalled()
    expect(onCancel).not.toHaveBeenCalled()
    // A touch once the question has been there to read, or a mouse, which counts its clicks.
    press(confirm, 'touch', 1_600)
    press(confirm, 'mouse', 1_300)
    expect(onConfirm).toHaveBeenCalledTimes(2)
    now.mockRestore()
  })
})

/** Minimal modal dialog, replacing AlertDialog. */
import { el } from './dom'

export interface ModalButton {
  text: string
  kind?: 'positive' | 'neutral' | 'negative'
  /** Return `false` to keep the dialog open (e.g. validation failed). */
  onClick: () => void | boolean
}

export function openModal(opts: { title?: string; content: Node; buttons: ModalButton[] }): { close: () => void } {
  const close = () => overlay.remove()

  const footer = el(
    'div',
    { class: 'modal-actions' },
    ...opts.buttons.map((b) =>
      el('button', {
        class: `modal-btn ${b.kind ?? 'positive'}`,
        text: b.text,
        onclick: () => {
          if (b.onClick() !== false) close()
        },
      }),
    ),
  )

  const dialog = el(
    'div',
    { class: 'modal' },
    opts.title ? el('div', { class: 'modal-title', text: opts.title }) : null,
    el('div', { class: 'modal-body' }, opts.content),
    footer,
  )

  const overlay = el(
    'div',
    {
      class: 'modal-overlay',
      onclick: (e: Event) => {
        if (e.target === overlay) close()
      },
    },
    dialog,
  )

  document.body.append(overlay)
  return { close }
}

/** A short-lived bottom toast, replacing Toast. */
export function toast(message: string) {
  const t = el('div', { class: 'toast', text: message })
  document.body.append(t)
  requestAnimationFrame(() => t.classList.add('show'))
  setTimeout(() => {
    t.classList.remove('show')
    setTimeout(() => t.remove(), 300)
  }, 2000)
}

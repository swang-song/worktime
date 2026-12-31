/** Settings — replicates SettingsActivity (rates) plus the pay-cycle row, the edge-glow checkbox and JSON backup export/import. */
import { store } from '../core/store'
import { describeCycle } from '../core/cycle'
import { backArrow, chevronRight, el, field, go, multText } from './dom'
import { toast } from './modal'

export function renderSettings(root: HTMLElement): () => void {
  const trim = (v: number) => (Number.isInteger(v) ? String(v) : multText(v))

  const baseInput = el('input', { class: 'text-input', type: 'number', step: '0.01', min: '0', value: trim(store.baseRate()) })
  const satInput = el('input', { class: 'text-input', type: 'number', step: '0.01', min: '0', value: trim(store.satMult()) })
  const sunInput = el('input', { class: 'text-input', type: 'number', step: '0.01', min: '0', value: trim(store.sunMult()) })

  // Takes effect at once; the Save button above only belongs to the rates.
  const glowInput = el('input', { type: 'checkbox' })
  glowInput.checked = store.glowEnabled()
  glowInput.addEventListener('change', () => store.saveGlow(glowInput.checked))

  const fileInput = el('input', { type: 'file', accept: 'application/json,.json', style: 'display:none' }) as HTMLInputElement
  fileInput.addEventListener('change', onImportFile)

  root.append(
    el(
      'div',
      { class: 'screen' },
      el(
        'header',
        { class: 'app-header' },
        el('button', { class: 'icon-btn', title: 'Back', onclick: () => go('#/') }, backArrow()),
        el('div', { class: 'app-title', text: 'Settings' }),
      ),
      el(
        'section',
        { class: 'form padded' },
        field('Base hourly rate ($/h)', baseInput),
        field('Saturday multiplier', satInput),
        field('Sunday multiplier', sunInput),
        el('button', { class: 'primary-btn', text: 'Save', onclick: onSave }),
      ),
      el(
        'section',
        { class: 'form padded' },
        // One row only; the choices live on their own page to keep this screen short.
        el(
          'button',
          { class: 'nav-row', onclick: () => go('#/settings/cycle') },
          el('span', { class: 'nav-row-label', text: 'Pay cycle' }),
          el('span', { class: 'nav-row-value', text: describeCycle(store.cycleConfig()) }),
          chevronRight(),
        ),
        el('label', { class: 'nav-row' }, el('span', { class: 'nav-row-label', text: 'Glowing edge while working' }), glowInput),
      ),
      el(
        'section',
        { class: 'form padded' },
        el('div', { class: 'section-label', text: 'Backup' }),
        el('div', { class: 'hint', text: 'Data lives only on this device. Export a copy before switching phones or clearing your browser.' }),
        el('button', { class: 'secondary-btn', text: 'Export backup', onclick: onExport }),
        el('button', { class: 'secondary-btn', text: 'Import backup', onclick: () => fileInput.click() }),
        fileInput,
      ),
    ),
  )

  function onSave() {
    const base = Number(baseInput.value)
    const sat = Number(satInput.value)
    const sun = Number(sunInput.value)
    if (![base, sat, sun].every((n) => Number.isFinite(n) && n > 0)) {
      toast('Please enter valid positive numbers')
      return
    }
    store.saveSettings(base, sat, sun)
    toast('Saved')
    go('#/')
  }

  function onExport() {
    const blob = new Blob([store.exportJson()], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const stamp = new Date().toISOString().slice(0, 10)
    const a = el('a', { href: url, download: `worktime-backup-${stamp}.json` })
    a.click()
    URL.revokeObjectURL(url)
  }

  async function onImportFile() {
    const file = fileInput.files?.[0]
    if (!file) return
    try {
      store.importJson(await file.text())
      toast('Backup restored')
      go('#/')
    } catch {
      toast('Not a valid Work Time backup')
    } finally {
      fileInput.value = ''
    }
  }

  return () => {}
}

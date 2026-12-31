/** Tiny DOM helpers so view code reads declaratively (no framework needed). */

type Attrs = Record<string, string | number | boolean | ((e: Event) => void) | undefined>
type Child = Node | string | null | undefined | false

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue
    if (k === 'class') node.className = String(v)
    else if (k === 'text') node.textContent = String(v)
    else if (k.startsWith('on') && typeof v === 'function') {
      node.addEventListener(k.slice(2).toLowerCase(), v as EventListener)
    } else if (typeof v === 'boolean') {
      if (v) node.setAttribute(k, '')
    } else {
      node.setAttribute(k, String(v))
    }
  }
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue
    node.append(typeof c === 'string' ? document.createTextNode(c) : c)
  }
  return node
}

/** "$1,234.56" */
export function money(amount: number): string {
  return '$' + amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/** 1.0 -> "1", 1.25 -> "1.25" (drop trailing ".0" noise) */
export function multText(m: number): string {
  return Number.isInteger(m) ? String(m) : String(m)
}

/** Navigate via hash router. */
export function go(hash: string) {
  location.hash = hash
}

/** A form field: small caption above its input. */
export function field(label: string, input: HTMLElement): HTMLElement {
  return el('label', { class: 'field' }, el('span', { class: 'field-label', text: label }), input)
}

/** A 24px single-path icon that takes the surrounding text colour. */
function icon(pathData: string): SVGElement {
  const NS = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(NS, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('width', '24')
  svg.setAttribute('height', '24')
  const path = document.createElementNS(NS, 'path')
  path.setAttribute('fill', 'currentColor')
  path.setAttribute('d', pathData)
  svg.append(path)
  return svg
}

export function backArrow(): SVGElement {
  return icon('M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20z')
}

/** ">" at the end of a row that opens another page. */
export function chevronRight(): SVGElement {
  return icon('M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z')
}

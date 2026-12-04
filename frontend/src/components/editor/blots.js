// Custom content blocks for the manuscript editor (Quill 1.3).
//   cite          inline  [1] / (Okafor, 2024) — data-ref holds reference ids
//   mention       inline  @Nell — links to a wiki entry (Stories)
//   table-block   block   a small data table with a caption (Table n.)
//   figure-block  block   an image with a caption (Figure n.)
//   formula       inline  KaTeX, via Quill's own formula module
// Numbers for tables and figures come from CSS counters, so they never drift.
import { Quill } from 'react-quill';
import katex from 'katex';
import 'katex/dist/katex.min.css';

window.katex = katex; // Quill's formula module looks for it here.

const Embed = Quill.import('blots/embed');
const BlockEmbed = Quill.import('blots/block/embed');

const esc = (s = '') => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const readJson = (node) => {
  try {
    return JSON.parse(node.getAttribute('data-value') || '{}');
  } catch {
    return {};
  }
};

class CiteBlot extends Embed {
  static create(value) {
    const node = super.create();
    node.setAttribute('data-ref', value.refs || '');
    node.setAttribute('data-label', value.label || '[?]');
    node.textContent = value.label || '[?]';
    return node;
  }
  static value(node) {
    return { refs: node.getAttribute('data-ref') || '', label: node.getAttribute('data-label') || '[?]' };
  }
}
CiteBlot.blotName = 'cite';
CiteBlot.tagName = 'SPAN';
CiteBlot.className = 'ql-cite';

class MentionBlot extends Embed {
  static create(value) {
    const node = super.create();
    node.setAttribute('data-id', value.id || '');
    node.setAttribute('data-name', value.name || '');
    node.textContent = value.name || '';
    return node;
  }
  static value(node) {
    return { id: node.getAttribute('data-id') || '', name: node.getAttribute('data-name') || node.textContent };
  }
}
MentionBlot.blotName = 'mention';
MentionBlot.tagName = 'SPAN';
MentionBlot.className = 'ql-mention';

class TableBlock extends BlockEmbed {
  static create(value) {
    const node = super.create();
    const rows = Array.isArray(value.rows) && value.rows.length ? value.rows : [['', ''], ['', '']];
    node.setAttribute('contenteditable', 'false');
    node.setAttribute('data-value', JSON.stringify({ rows, header: value.header !== false, caption: value.caption || '' }));
    const body = rows
      .map((r, i) => `<tr>${r.map((c) => (i === 0 && value.header !== false ? `<th>${esc(c)}</th>` : `<td>${esc(c)}</td>`)).join('')}</tr>`)
      .join('');
    node.innerHTML = `<figcaption>${esc(value.caption || '')}</figcaption><table><tbody>${body}</tbody></table>`;
    return node;
  }
  static value(node) {
    return readJson(node);
  }
}
TableBlock.blotName = 'table-block';
TableBlock.tagName = 'FIGURE';
TableBlock.className = 'ql-table-block';

class FigureBlock extends BlockEmbed {
  static create(value) {
    const node = super.create();
    const src = /^(https?:|data:image\/)/.test(value.src || '') ? value.src : '';
    node.setAttribute('contenteditable', 'false');
    node.setAttribute('data-value', JSON.stringify({ src, caption: value.caption || '', alt: value.alt || '' }));
    node.innerHTML = `${src ? `<img src="${esc(src)}" alt="${esc(value.alt || value.caption || '')}">` : '<div class="ql-figure-empty">No image</div>'}<figcaption>${esc(value.caption || '')}</figcaption>`;
    return node;
  }
  static value(node) {
    return readJson(node);
  }
}
FigureBlock.blotName = 'figure-block';
FigureBlock.tagName = 'FIGURE';
FigureBlock.className = 'ql-figure-block';

Quill.register(CiteBlot, true);
Quill.register(MentionBlot, true);
Quill.register(TableBlock, true);
Quill.register(FigureBlock, true);

const icons = Quill.import('ui/icons');
icons.cite = '<svg viewBox="0 0 18 18"><path class="ql-stroke" d="M4 5h3v4H5c0 2 1 3 2 3M11 5h3v4h-2c0 2 1 3 2 3"/></svg>';
icons['table-block'] = '<svg viewBox="0 0 18 18"><rect class="ql-stroke" x="2.5" y="3.5" width="13" height="11" rx="1" fill="none"/><path class="ql-stroke" d="M2.5 7.5h13M2.5 11h13M7 7.5v7M11.5 7.5v7"/></svg>';
icons['figure-block'] = '<svg viewBox="0 0 18 18"><rect class="ql-stroke" x="2.5" y="2.5" width="13" height="10" rx="1" fill="none"/><path class="ql-stroke" d="M4.5 10.5l3-3 2 2 2-2 2.5 3M3 15.5h12"/></svg>';

export { Quill };

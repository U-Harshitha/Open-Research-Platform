import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Quill } from './blots.js';
import { bibliographyHtml, citationLabel, numberRefs } from '../../lib/citations.js';
import { FigureDialog, TableDialog } from './BlockDialogs.jsx';
import { MentionCard, MentionMenu } from './MentionMenu.jsx';

export const EDITOR_FORMATS = [
  'header', 'bold', 'italic', 'underline', 'strike', 'list', 'bullet', 'blockquote', 'code-block', 'script', 'link', 'image',
  'formula', 'cite', 'mention', 'table-block', 'figure-block',
];

const BIB_HEADING = /^(references|bibliography|works cited|reference list|literature cited)$/i;

function buildModules(mode, actions) {
  const research = mode !== 'stories';
  return {
    toolbar: {
      container: [
        [{ header: [1, 2, 3, false] }],
        ['bold', 'italic', 'underline', 'strike'],
        [{ list: 'ordered' }, { list: 'bullet' }],
        research ? ['blockquote', 'code-block'] : ['blockquote'],
        ...(research ? [[{ script: 'sub' }, { script: 'super' }], ['formula', 'cite', 'table-block', 'figure-block']] : [['figure-block']]),
        ['link'],
        ['clean'],
      ],
      handlers: {
        cite: () => actions.current.cite?.(),
        'table-block': () => actions.current.openBlock?.('table-block'),
        'figure-block': () => actions.current.openBlock?.('figure-block'),
      },
    },
    formula: research,
    history: { delay: 1000, maxStack: 200, userOnly: true },
  };
}

/**
 * Citations, bibliography, tables, figures and @mentions for the manuscript editor.
 * Returns Quill `modules`, an `api` for the workspace, and `ui` to render (dialogs, menus).
 */
export default function useEditorExtensions({ quillRef, mode, readOnly, references, citationStyle, mentionables, onCite, onCreateMention, onMentionClick }) {
  const actions = useRef({});
  const refsRef = useRef(references || []);
  const styleRef = useRef(citationStyle || 'apa');
  const mentionRef = useRef(mentionables || null);
  const [dialog, setDialog] = useState(null); // { type, value, index }
  const [menu, setMenu] = useState(null);
  const menuRef = useRef(null);
  const [card, setCard] = useState(null);
  const timer = useRef(null);

  refsRef.current = references || [];
  styleRef.current = citationStyle || 'apa';
  mentionRef.current = mentionables || null;
  menuRef.current = menu;

  const modules = useMemo(() => (readOnly ? { toolbar: false } : buildModules(mode, actions)), [mode, readOnly]);
  const getQuill = useCallback(() => quillRef.current?.getEditor?.() || null, [quillRef]);

  // ------------------------------------------------------------ citations
  const renumber = useCallback(() => {
    const quill = getQuill();
    if (!quill) return [];
    const nodes = [...quill.root.querySelectorAll('span.ql-cite')];
    const order = nodes.flatMap((n) => (n.getAttribute('data-ref') || '').split(',').filter(Boolean));
    if (!nodes.length || readOnly) return order;
    const numbers = numberRefs(order);
    const byId = Object.fromEntries(refsRef.current.map((r) => [r.id, r]));
    const sel = quill.getSelection();
    nodes.reverse().forEach((node) => {
      const blot = Quill.find(node);
      if (!blot) return;
      const ids = (node.getAttribute('data-ref') || '').split(',').filter(Boolean);
      const label = citationLabel(ids, byId, styleRef.current, numbers);
      if (label !== node.getAttribute('data-label')) {
        const idx = quill.getIndex(blot);
        quill.deleteText(idx, 1, 'user');
        quill.insertEmbed(idx, 'cite', { refs: ids.join(','), label }, 'user');
      }
    });
    if (sel) quill.setSelection(sel.index, sel.length, 'silent');
    return order;
  }, [getQuill, readOnly]);

  const insertCitation = useCallback(
    (ids) => {
      const quill = getQuill();
      if (!quill || !ids.length) return;
      const range = quill.getSelection(true);
      const index = range ? range.index + range.length : quill.getLength() - 1;
      const before = index > 0 ? quill.getText(index - 1, 1) : '\n';
      let at = index;
      if (!/[\s\n(]/.test(before)) {
        quill.insertText(at, ' ', 'user');
        at += 1;
      }
      quill.insertEmbed(at, 'cite', { refs: ids.join(','), label: '[…]' }, 'user');
      quill.setSelection(at + 1, 0, 'silent');
      renumber();
    },
    [getQuill, renumber]
  );

  const updateBibliography = useCallback(() => {
    const quill = getQuill();
    if (!quill) return false;
    const order = renumber();
    const findHeading = () =>
      quill.getLines().find((l) => l.formats?.().header && BIB_HEADING.test(l.domNode.textContent.trim()));
    let heading = findHeading();
    if (!heading) {
      quill.clipboard.dangerouslyPasteHTML(quill.getLength() - 1, '<h2>References</h2>', 'user');
      heading = findHeading();
      if (!heading) return false;
    }
    const level = heading.formats().header;
    const start = quill.getIndex(heading) + heading.length();
    const next = quill.getLines(start).find((l) => {
      const h = l.formats?.().header;
      return h && h <= level;
    });
    const end = next ? quill.getIndex(next) : quill.getLength() - 1;
    // The section is regenerated. If it holds more than a list (citations,
    // tables, figures, maths), that's someone's writing — ask first.
    const hasWriting = end > start && quill.getContents(start, end - start).ops.some((op) => typeof op.insert === 'object');
    if (hasWriting && !window.confirm('The References section contains citations, tables, figures or equations. Replace everything under that heading with the bibliography?')) return false;
    if (end > start) quill.deleteText(start, end - start, 'user');
    quill.insertText(start, '\n', 'user');
    quill.formatLine(start, 1, { header: false, list: false }, 'user');
    quill.clipboard.dangerouslyPasteHTML(start, bibliographyHtml(refsRef.current, order, styleRef.current), 'user');
    return true;
  }, [getQuill, renumber]);

  // ------------------------------------------------------ tables & figures
  const openBlock = useCallback(
    (type) => {
      const quill = getQuill();
      const range = quill?.getSelection(true);
      setDialog({ type, value: null, index: range ? range.index : quill?.getLength() - 1 || 0, isNew: true });
    },
    [getQuill]
  );

  const saveBlock = (value) => {
    const quill = getQuill();
    if (!quill || !dialog) return;
    if (!dialog.isNew) quill.deleteText(dialog.index, 1, 'user');
    quill.insertEmbed(dialog.index, dialog.type, value, 'user');
    quill.setSelection(dialog.index + 1, 0, 'silent');
    setDialog(null);
  };
  const removeBlock = () => {
    const quill = getQuill();
    if (quill && dialog && !dialog.isNew) quill.deleteText(dialog.index, 1, 'user');
    setDialog(null);
  };

  actions.current = { cite: () => onCite?.(), openBlock };

  // --------------------------------------------------------------- mentions
  const closeMenu = () => setMenu(null);
  const pick = useCallback(
    (item) => {
      const quill = getQuill();
      const m = menuRef.current;
      if (!quill || !m) return;
      quill.deleteText(m.at, m.query.length + 1, 'user');
      quill.insertEmbed(m.at, 'mention', { id: item.id, name: item.name }, 'user');
      quill.insertText(m.at + 1, ' ', 'user');
      quill.setSelection(m.at + 2, 0, 'silent');
      setMenu(null);
    },
    [getQuill]
  );
  const create = useCallback(
    async (name) => {
      const entry = await onCreateMention?.(name);
      if (entry) pick(entry);
    },
    [onCreateMention, pick]
  );

  // Wire listeners once Quill exists.
  useEffect(() => {
    let quill = null;
    let tries = 0;
    let cleanup = () => {};
    const attach = () => {
      quill = getQuill();
      if (!quill) {
        if (tries++ < 50) timer.current = setTimeout(attach, 60);
        return;
      }
      const onText = (_d, _o, source) => {
        if (source !== 'user' || readOnly) return;
        clearTimeout(timer.current);
        if (quill.root.querySelector('span.ql-cite')) timer.current = setTimeout(renumber, 500);
      };
      const checkMention = () => {
        if (!mentionRef.current || readOnly) return menuRef.current && setMenu(null);
        const sel = quill.getSelection();
        if (!sel || sel.length) return menuRef.current && setMenu(null);
        const [line, offset] = quill.getLine(sel.index);
        if (!line) return setMenu(null);
        const before = quill.getText(quill.getIndex(line), offset);
        const m = /(?:^|\s)@([\p{L}\p{N}_'’-]{0,30})$/u.exec(before);
        if (!m) return menuRef.current && setMenu(null);
        const q = m[1];
        const items = mentionRef.current.filter((e) => e.name.toLowerCase().includes(q.toLowerCase())).slice(0, 6);
        const b = quill.getBounds(sel.index);
        const r = quill.container.getBoundingClientRect();
        setMenu((prev) => ({
          at: sel.index - q.length - 1,
          query: q,
          items,
          active: prev && prev.query === q ? Math.min(prev.active, items.length) : 0,
          x: Math.max(8, Math.min(r.left + b.left, window.innerWidth - 272)),
          y: Math.min(r.top + b.bottom + 6, window.innerHeight - 240),
        }));
      };
      const onKey = (e) => {
        const m = menuRef.current;
        if (!m) return;
        const max = m.items.length + (m.query ? 1 : 0);
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          e.stopImmediatePropagation();
          setMenu({ ...m, active: (m.active + (e.key === 'ArrowDown' ? 1 : max - 1)) % Math.max(max, 1) });
        } else if (e.key === 'Enter' || e.key === 'Tab') {
          if (!max) return;
          e.preventDefault();
          e.stopImmediatePropagation();
          if (m.active < m.items.length) pick(m.items[m.active]);
          else create(m.query);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          setMenu(null);
        }
      };
      const onClick = (e) => {
        const fig = e.target.closest?.('figure.ql-table-block, figure.ql-figure-block');
        if (fig && !readOnly) {
          const blot = Quill.find(fig);
          if (!blot) return;
          setDialog({ type: blot.statics.blotName, value: blot.statics.value(fig), index: quill.getIndex(blot), isNew: false });
          return;
        }
        const men = e.target.closest?.('.ql-mention');
        if (men) onMentionClick?.(men.getAttribute('data-id'));
      };
      const onOver = (e) => {
        const men = e.target.closest?.('.ql-mention');
        if (!men || !mentionRef.current) return;
        const entry = mentionRef.current.find((x) => x.id === men.getAttribute('data-id'));
        if (!entry) return;
        const r = men.getBoundingClientRect();
        setCard({ entry, x: Math.max(8, Math.min(r.left, window.innerWidth - 272)), y: Math.min(r.bottom + 8, window.innerHeight - 160) });
      };
      const onOut = (e) => e.target.closest?.('.ql-mention') && setCard(null);

      quill.on('text-change', onText);
      quill.on('editor-change', checkMention);
      quill.root.addEventListener('keydown', onKey, true);
      quill.root.addEventListener('click', onClick);
      quill.root.addEventListener('mouseover', onOver);
      quill.root.addEventListener('mouseout', onOut);
      cleanup = () => {
        quill.off('text-change', onText);
        quill.off('editor-change', checkMention);
        quill.root.removeEventListener('keydown', onKey, true);
        quill.root.removeEventListener('click', onClick);
        quill.root.removeEventListener('mouseover', onOver);
        quill.root.removeEventListener('mouseout', onOut);
      };
    };
    attach();
    return () => {
      clearTimeout(timer.current);
      cleanup();
    };
  }, [getQuill, readOnly, renumber, pick, create, onMentionClick]);

  // Restyle citations when the style or the reference list changes.
  useEffect(() => {
    const t = setTimeout(renumber, 50);
    return () => clearTimeout(t);
  }, [citationStyle, references, renumber]);

  const api = useMemo(() => ({ insertCitation, updateBibliography, getCitedOrder: renumber }), [insertCitation, updateBibliography, renumber]);

  const ui = (
    <>
      {dialog?.type === 'table-block' && <TableDialog value={dialog.value} onSave={saveBlock} onDelete={dialog.isNew ? null : removeBlock} onClose={() => setDialog(null)} />}
      {dialog?.type === 'figure-block' && <FigureDialog value={dialog.value} onSave={saveBlock} onDelete={dialog.isNew ? null : removeBlock} onClose={() => setDialog(null)} />}
      <MentionMenu state={menu} onPick={pick} onCreate={create} />
      <MentionCard card={card} />
    </>
  );

  return { modules, formats: EDITOR_FORMATS, api, ui, closeMenu };
}

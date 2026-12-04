import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import ReactQuill from 'react-quill';
import 'react-quill/dist/quill.snow.css';
import {
  doc,
  onSnapshot,
  updateDoc,
  setDoc,
  serverTimestamp,
  collection,
  addDoc,
  query,
  where,
  orderBy,
} from 'firebase/firestore';
import { Check, Download, Loader2, MessageSquare, X } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { db } from '../services/firebase.js';
import { isLocalId, updateProject } from '../lib/projects.js';
import Avatar from './ui/Avatar.jsx';
import useEditorExtensions from './editor/useEditorExtensions.jsx';

const CollaborativeEditor = forwardRef(function CollaborativeEditor(
  {
    documentId, user, onContentChange, initialContent = '', title = 'Untitled', onTitleChange, showComments, onToggleComments,
    toolbarSlot, placeholder, readOnly = false, canCommentHere = true, headerActions, roleLabel,
    mode = 'research', references, citationStyle, mentionables, onCite, onCreateMention, onMentionClick,
  },
  ref
) {
  const local = isLocalId(documentId) || !db || user?.isDemo;
  const [content, setContent] = useState(initialContent);
  const [documentTitle, setDocumentTitle] = useState(title);
  const [isSaving, setIsSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState(null);
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [comments, setComments] = useState([]);
  const [newComment, setNewComment] = useState('');
  const [selectedText, setSelectedText] = useState(null);

  const quillRef = useRef(null);
  const saveTimeoutRef = useRef(null);
  const titleTimeoutRef = useRef(null);
  const lastLocalContent = useRef(initialContent);
  // What the server holds (or will, once our in-flight save lands). A snapshot
  // only carries a collaborator's edit when its content differs from this —
  // snapshots also fire for other fields (references, style, title) and when
  // our own save's timestamp resolves, and those must never roll back typing.
  const serverContent = useRef(initialContent);
  const pendingContent = useRef(null);
  const ext = useEditorExtensions({ quillRef, mode, readOnly, references, citationStyle, mentionables, onCite, onCreateMention, onMentionClick });

  // Let the workspace insert AI drafts at the cursor.
  useImperativeHandle(ref, () => ({
    insertHtml(html) {
      const quill = quillRef.current?.getEditor();
      if (!quill) return;
      // Insert as new paragraph(s) after the block holding the cursor, never mid-word.
      const range = quill.getSelection(true);
      let index = quill.getLength();
      if (range) {
        const [line] = quill.getLine(range.index + range.length);
        if (line) index = quill.getIndex(line) + line.length();
      }
      index = Math.min(index, quill.getLength() - 1);
      // Open an empty plain line first so the pasted blocks don't merge into the next heading.
      quill.insertText(index, '\n', 'user');
      quill.formatLine(index, 1, { header: false, list: false, blockquote: false, 'code-block': false }, 'user');
      quill.clipboard.dangerouslyPasteHTML(index, html, 'user');
      quill.setSelection(index, 0, 'silent');
    },
    // Dictation: plain text at the cursor, continuing the current sentence.
    insertText(text) {
      const quill = quillRef.current?.getEditor();
      if (!quill || !text) return;
      const range = quill.getSelection(true);
      const index = range ? range.index : quill.getLength() - 1;
      const before = index > 0 ? quill.getText(index - 1, 1) : '\n';
      const chunk = (/[\s\n]/.test(before) ? '' : ' ') + text.trim() + ' ';
      quill.insertText(index, chunk, 'user');
      quill.setSelection(index + chunk.length, 0, 'silent');
    },
    getText: () => quillRef.current?.getEditor().getText() || '',
    // Restore a version: replace everything, as a user edit (so it autosaves).
    replaceHtml(html) {
      const quill = quillRef.current?.getEditor();
      if (!quill) return;
      quill.setContents(quill.clipboard.convert(html || ''), 'user');
    },
    getQuill: () => quillRef.current?.getEditor() || null,
    insertCitation: (ids) => ext.api.insertCitation(ids),
    insertMention(entry) {
      const quill = quillRef.current?.getEditor();
      if (!quill || !entry) return;
      const range = quill.getSelection(true);
      const index = range ? range.index : quill.getLength() - 1;
      quill.insertEmbed(index, 'mention', { id: entry.id, name: entry.name }, 'user');
      quill.insertText(index + 1, ' ', 'user');
      quill.setSelection(index + 2, 0, 'silent');
    },
    // Jump to a heading by its text (scene board → draft); add it at the end if missing.
    goToHeading(text) {
      const quill = quillRef.current?.getEditor();
      if (!quill) return false;
      const want = text.trim().toLowerCase();
      const line = quill.getLines().find((l) => l.formats?.().header && l.domNode.textContent.trim().toLowerCase() === want);
      if (line) {
        quill.setSelection(quill.getIndex(line) + line.length() - 1, 0, 'user');
        line.domNode.scrollIntoView({ block: 'center', behavior: 'smooth' });
        return true;
      }
      const end = quill.getLength() - 1;
      quill.insertText(end, `\n${text.trim()}`, 'user');
      quill.formatLine(end + 1, 1, 'header', 3, 'user');
      quill.setSelection(quill.getLength() - 1, 0, 'user');
      quill.root.lastElementChild?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return false;
    },
    updateBibliography: () => ext.api.updateBibliography(),
    getCitedOrder: () => ext.api.getCitedOrder(),
  }));

  // xray:echo
  // Remote changes from collaborators. Ignore echoes of our own saves.
  useEffect(() => {
    if (local) return;
    const unsub = onSnapshot(
      doc(db, 'documents', documentId),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data();
        if (typeof data.content === 'string' && data.content !== serverContent.current && !snap.metadata.hasPendingWrites) {
          serverContent.current = data.content;
          // Someone else changed the text. Unsaved local typing wins (it is
          // saved right after, as before); otherwise take their version.
          if (pendingContent.current == null && data.content !== lastLocalContent.current) {
            lastLocalContent.current = data.content;
            setContent(data.content);
            onContentChange?.(data.content, 'remote');
          }
        }
        if (data.title && document.activeElement?.id !== 'doc-title') setDocumentTitle(data.title);
        if (data.updatedAt?.toDate) setLastSaved(data.updatedAt.toDate());
      },
      (error) => console.error('Error listening to document changes:', error)
    );
    return unsub;
  }, [documentId, local]); // eslint-disable-line react-hooks/exhaustive-deps
  // xray:end

  // Presence: heartbeat every 30s, show others active in the last 2 minutes.
  useEffect(() => {
    if (local || !user) return;
    const presenceRef = doc(db, 'presence', `${documentId}_${user.uid}`);
    const beat = () =>
      setDoc(
        presenceRef,
        {
          userId: user.uid,
          docId: documentId,
          displayName: user.displayName || 'Anonymous',
          photoURL: user.photoURL || null,
          lastSeen: serverTimestamp(),
          status: 'active',
        },
        { merge: true }
      ).catch((e) => console.warn('presence', e));
    beat();
    const interval = setInterval(beat, 30000);

    const unsub = onSnapshot(
      query(collection(db, 'presence'), where('docId', '==', documentId)),
      (snap) => {
        const now = Date.now();
        setOnlineUsers(
          snap.docs
            .map((d) => ({ id: d.id, ...d.data() }))
            .filter((p) => p.userId !== user.uid && p.status !== 'offline' && p.lastSeen?.toDate && now - p.lastSeen.toDate() < 120000)
        );
      },
      () => {}
    );

    return () => {
      clearInterval(interval);
      unsub();
      updateDoc(presenceRef, { status: 'offline', lastSeen: serverTimestamp() }).catch(() => {});
    };
  }, [documentId, user, local]);

  // Comments
  useEffect(() => {
    if (local) return;
    const q = query(
      collection(db, 'comments'),
      where('docId', '==', documentId),
      where('resolved', '==', false),
      orderBy('createdAt', 'asc')
    );
    return onSnapshot(
      q,
      (snap) => setComments(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      (e) => console.warn('comments', e)
    );
  }, [documentId, local]);

  const save = useCallback(
    async (updates) => {
      try {
        setIsSaving(true);
        if (typeof updates.content === 'string') {
          serverContent.current = updates.content;
          if (pendingContent.current === updates.content) pendingContent.current = null;
        }
        await updateProject(user, documentId, updates);
        setLastSaved(new Date());
      } catch (error) {
        console.error('Error saving document:', error);
        toast.error('Couldn’t save — your changes are still here. Retrying on next edit.');
      } finally {
        setIsSaving(false);
      }
    },
    [documentId, user]
  );

  // xray:autosave
  const handleContentChange = useCallback(
    (next, _delta, source) => {
      setContent(next);
      if (source !== 'user') return;
      lastLocalContent.current = next;
      pendingContent.current = next;
      onContentChange?.(next, 'user');
      clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = setTimeout(() => save({ content: next }), 1500);
    },
    [save, onContentChange]
  );
  // xray:end

  const handleTitleChange = (next) => {
    setDocumentTitle(next);
    onTitleChange?.(next);
    clearTimeout(titleTimeoutRef.current);
    titleTimeoutRef.current = setTimeout(() => save({ title: next || 'Untitled' }), 800);
  };

  useEffect(
    () => () => {
      clearTimeout(saveTimeoutRef.current);
      clearTimeout(titleTimeoutRef.current);
      // Leaving the draft (or switching projects) mid-debounce: save now, don't drop it.
      if (pendingContent.current != null) {
        updateProject(user, documentId, { content: pendingContent.current }).catch((e) => console.error('Final save failed', e));
        pendingContent.current = null;
      }
    },
    [] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const handleSelectionChange = useCallback((range) => {
    const quill = quillRef.current?.getEditor();
    if (quill && range && range.length > 0) {
      setSelectedText({ text: quill.getText(range.index, range.length), range });
    }
  }, []);

  const addComment = async () => {
    if (!newComment.trim() || !user) return;
    if (local) return toast('Comments need a synced (signed-in) project.');
    try {
      await addDoc(collection(db, 'comments'), {
        docId: documentId,
        userId: user.uid,
        userName: user.displayName || 'Anonymous',
        userPhoto: user.photoURL || null,
        content: newComment,
        selection: selectedText ? { text: selectedText.text, index: selectedText.range.index, length: selectedText.range.length } : null,
        createdAt: serverTimestamp(),
        resolved: false,
      });
      setNewComment('');
      setSelectedText(null);
    } catch (error) {
      console.error('Error adding comment:', error);
      toast.error('Failed to add comment');
    }
  };

  const resolveComment = async (commentId) => {
    try {
      await updateDoc(doc(db, 'comments', commentId), { resolved: true, resolvedAt: serverTimestamp(), resolvedBy: user.uid });
    } catch (error) {
      console.error('Error resolving comment:', error);
      toast.error('Failed to resolve comment');
    }
  };

  const exportDocument = () => {
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${documentTitle}</title></head><body>${content}</body></html>`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    a.download = `${(documentTitle || 'manuscript').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.html`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const status = isSaving ? (
    <><Loader2 className="h-3 w-3 animate-spin" /> Saving</>
  ) : lastSaved ? (
    <><Check className="h-3 w-3" /> Saved {lastSaved.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</>
  ) : (
    <>Draft</>
  );

  return (
    <div className="flex h-full min-h-0">
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="border-b border-rule bg-paper px-4 pb-3 pt-4 sm:px-8">
          <div className="flex flex-wrap items-center gap-3">
            <input
              id="doc-title"
              type="text"
              value={documentTitle}
              onChange={(e) => !readOnly && handleTitleChange(e.target.value)}
              readOnly={readOnly}
              className="min-w-0 flex-1 rounded bg-transparent font-serif text-2xl font-medium tracking-tight text-ink placeholder:text-ink-3 focus:outline-none sm:text-[1.7rem]"
              placeholder="Untitled"
              aria-label="Project title"
            />
            <div className="flex items-center gap-1">
              {onlineUsers.length > 0 && (
                <span className="mr-2 flex -space-x-1.5" title={`${onlineUsers.length} other(s) here now`}>
                  {onlineUsers.slice(0, 4).map((u) => (
                    <Avatar key={u.id} name={u.displayName} photo={u.photoURL} size="h-7 w-7 text-[0.6rem]" ring />
                  ))}
                </span>
              )}
              <button
                onClick={onToggleComments}
                className={`icon-btn relative ${showComments ? 'bg-sunken text-ink' : ''}`}
                title="Comments"
                aria-pressed={showComments}
              >
                <MessageSquare className="h-4 w-4" />
                {comments.length > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-signal px-1 text-[0.6rem] font-medium text-white">
                    {comments.length}
                  </span>
                )}
              </button>
              <button onClick={exportDocument} className="icon-btn" title="Export as HTML">
                <Download className="h-4 w-4" />
              </button>
              {headerActions}
            </div>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="inline-flex items-center gap-1.5 font-mono text-2xs uppercase tracking-[0.12em] text-ink-3">{readOnly ? `Read only · ${roleLabel || 'viewer'}` : status}</span>
            {toolbarSlot}
          </div>
        </div>

        <div className={`manuscript min-h-0 flex-1 overflow-y-auto ${readOnly ? 'is-readonly' : ''}`}>
          <ReactQuill
            ref={quillRef}
            theme="snow"
            value={content}
            onChange={handleContentChange}
            onChangeSelection={handleSelectionChange}
            modules={ext.modules}
            formats={ext.formats}
            readOnly={readOnly}
            placeholder={placeholder || 'Start writing…'}
          />
        </div>
      </div>

      {showComments && (
        <aside className="flex w-full max-w-[20rem] shrink-0 flex-col border-l border-rule bg-surface max-lg:fixed max-lg:inset-y-0 max-lg:right-0 max-lg:z-40 max-lg:shadow-lift">
          <div className="flex items-center justify-between border-b border-rule px-4 py-3">
            <p className="text-sm font-medium">Comments <span className="font-mono text-2xs text-ink-3">{comments.length}</span></p>
            <button onClick={onToggleComments} className="icon-btn" aria-label="Close comments"><X className="h-4 w-4" /></button>
          </div>
          {canCommentHere ? (
          <div className="border-b border-rule p-4">
            {selectedText && (
              <p className="mb-2 rounded-md bg-mark/40 px-2 py-1.5 font-serif text-sm italic text-ink-2">
                “{selectedText.text.slice(0, 80)}{selectedText.text.length > 80 ? '…' : ''}”
              </p>
            )}
            <textarea
              value={newComment}
              onChange={(e) => setNewComment(e.target.value)}
              placeholder={selectedText ? 'Comment on the selection…' : 'Select text to anchor a comment, or write a general note…'}
              className="input-field h-20 resize-none"
            />
            <button onClick={addComment} disabled={!newComment.trim()} className="btn-primary btn-sm mt-2 w-full">
              Comment
            </button>
          </div>
          ) : (
            <p className="border-b border-rule p-4 text-xs text-ink-3">You can read comments. Ask the owner for comment access to add your own.</p>
          )}
          <div className="flex-1 overflow-y-auto p-4">
            {comments.length === 0 ? (
              <p className="py-8 text-center text-sm text-ink-3">{local ? 'Comments sync once you sign in with an account.' : 'No open comments.'}</p>
            ) : (
              <ul className="space-y-3">
                {comments.map((c) => (
                  <li key={c.id} className="rounded-lg border border-rule p-3">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-2 text-xs font-medium">
                        <Avatar name={c.userName} photo={c.userPhoto} size="h-5 w-5 text-[0.55rem]" />
                        {c.userName}
                      </span>
                      <button onClick={() => resolveComment(c.id)} className="text-2xs text-ink-3 hover:text-accent" title="Resolve">
                        Resolve
                      </button>
                    </div>
                    {c.selection?.text && (
                      <p className="mt-2 border-l-2 border-mark pl-2 font-serif text-xs italic text-ink-3">{c.selection.text.slice(0, 60)}…</p>
                    )}
                    <p className="mt-2 text-sm text-ink-2">{c.content}</p>
                    <p className="mt-1.5 font-mono text-[0.6rem] text-ink-3">{c.createdAt?.toDate?.()?.toLocaleString()}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      )}
      {ext.ui}
    </div>
  );
});

export default CollaborativeEditor;

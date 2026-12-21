import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { FileUp, Globe2, Upload, X } from 'lucide-react';
import { crawlKnowledgeDocument, createKnowledgeDocument, uploadKnowledgeVersion } from '../../lib/adminApi';
import type { KnowledgeDocument, KnowledgeMutationResult } from '../../types/knowledge';

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const allowedExtensions = ['pdf', 'txt', 'md', 'markdown', 'docx'];

interface SourceFormProps {
  token: string;
  mode: 'add' | 'replace';
  documents: KnowledgeDocument[];
  initialDocumentId?: string;
  onClose: () => void;
  onComplete: (result: KnowledgeMutationResult, documentId?: string) => void;
}

export default function SourceForm({ token, mode, documents, initialDocumentId, onClose, onComplete }: SourceFormProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [sourceMode, setSourceMode] = useState<'upload' | 'url'>('upload');
  const [documentId, setDocumentId] = useState(initialDocumentId || '');
  const [title, setTitle] = useState('');
  const [canonicalKey, setCanonicalKey] = useState('');
  const [url, setUrl] = useState('');
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const selectedDocument = documents.find((document) => document.id === documentId);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);

  useEffect(() => {
    if (mode === 'replace' && selectedDocument) setSourceMode(selectedDocument.sourceType === 'website' ? 'url' : 'upload');
  }, [mode, selectedDocument]);

  const validate = () => {
    if (mode === 'add' && !title.trim()) return 'Enter a clear document title.';
    if (mode === 'add' && !/^[a-z0-9][a-z0-9._-]*$/i.test(canonicalKey.trim())) return 'Canonical key must start with a letter or number and contain only letters, numbers, dots, dashes, or underscores.';
    if (mode === 'replace' && !documentId) return 'Select the existing document this new source version replaces.';
    if (sourceMode === 'url') {
      try {
        if (new URL(url).protocol !== 'https:') return 'Use an approved HTTPS URL. HTTP and other protocols are not accepted.';
      } catch { return 'Enter a complete HTTPS URL, including https://.'; }
    } else {
      if (!file) return 'Choose a PDF, TXT, Markdown, or DOCX file.';
      const extension = file.name.split('.').pop()?.toLowerCase() || '';
      if (!allowedExtensions.includes(extension)) return 'Unsupported file type. Choose PDF, TXT, MD, or DOCX.';
      if (file.size === 0) return 'The selected file is empty. Choose a file with extractable content.';
      if (file.size > MAX_FILE_SIZE) return 'This file exceeds the 10 MB client limit. Choose a smaller file; the server will validate it again.';
    }
    return '';
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const validationError = validate();
    if (validationError) { setError(validationError); return; }
    setBusy(true); setError('');
    try {
      const result = mode === 'add'
        ? await createKnowledgeDocument(token, { title: title.trim(), canonicalKey: canonicalKey.trim(), ...(sourceMode === 'upload' ? { file } : { url: url.trim() }) })
        : sourceMode === 'upload'
          ? await uploadKnowledgeVersion(token, documentId, file!)
          : await crawlKnowledgeDocument(token, documentId, url.trim());
      onComplete(result, mode === 'replace' ? documentId : result.document?.id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The source could not be submitted.');
    } finally { setBusy(false); }
  };

  return (
    <dialog ref={dialogRef} className="admin-dialog admin-source-dialog" aria-labelledby="source-form-title" onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
      <div className="admin-dialog__header"><div><span className="admin-eyebrow">{mode === 'add' ? 'New knowledge' : 'Controlled replacement'}</span><h2 id="source-form-title">{mode === 'add' ? 'Add a document' : 'Update an existing document'}</h2></div><button className="admin-icon-button" onClick={onClose} aria-label="Close source form" disabled={busy}><X size={19} aria-hidden="true" /></button></div>
      <p className="admin-dialog__intro">{mode === 'add' ? 'Register one authoritative source. Duplicate canonical keys are flagged for your review, never resolved automatically.' : 'The selected stable document ID is preserved, even when the replacement filename changes.'}</p>
      {mode === 'replace' && <div className="admin-field"><label htmlFor="replacement-target">Existing document to replace</label><select id="replacement-target" value={documentId} onChange={(event) => { setDocumentId(event.target.value); setFile(undefined); }} required disabled={busy}><option value="">Select an existing document…</option>{documents.map((document) => <option key={document.id} value={document.id}>{document.title} · {document.canonicalKey}</option>)}</select>{selectedDocument && <small className="admin-field__hint">Stable ID: {selectedDocument.id} · Current version: {selectedDocument.versionNumber ? `v${selectedDocument.versionNumber}` : 'none active'}</small>}</div>}
      {mode === 'replace' && <div className="admin-safe-note"><strong>New version indexing — old version still active</strong><span>Retrieval changes only after the new version is verified and explicitly activated.</span></div>}
      {(mode === 'add' || selectedDocument) && <>
        {mode === 'add' && <div className="admin-source-tabs" role="group" aria-label="Source method"><button type="button" aria-pressed={sourceMode === 'upload'} onClick={() => setSourceMode('upload')}><FileUp size={17} aria-hidden="true" />Upload file</button><button type="button" aria-pressed={sourceMode === 'url'} onClick={() => setSourceMode('url')}><Globe2 size={17} aria-hidden="true" />Approved URL</button></div>}
        <form onSubmit={submit} className="admin-source-form">
          {mode === 'add' && <div className="admin-form-grid"><div className="admin-field"><label htmlFor="source-title">Document title</label><input id="source-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={160} required disabled={busy} placeholder="e.g. Player handbook" /></div><div className="admin-field"><label htmlFor="canonical-key">Canonical topic / policy key</label><input id="canonical-key" value={canonicalKey} onChange={(event) => setCanonicalKey(event.target.value)} required disabled={busy} placeholder="e.g. game.player-handbook" /><small className="admin-field__hint">Stable across future versions and filenames.</small></div></div>}
          {sourceMode === 'upload' ? <div className="admin-field"><label htmlFor="source-file">{mode === 'replace' ? 'Replacement file' : 'Source file'}</label><label className="admin-file-drop" htmlFor="source-file"><Upload size={24} aria-hidden="true" /><strong>{file ? file.name : 'Choose a source file'}</strong><span>{file ? `${(file.size / 1024).toFixed(1)} KB` : 'PDF, TXT, MD, or DOCX · up to 10 MB'}</span></label><input className="admin-sr-file" id="source-file" type="file" accept=".pdf,.txt,.md,.markdown,.docx,application/pdf,text/plain,text/markdown,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(event) => { setFile(event.target.files?.[0]); setError(''); }} disabled={busy} /><small className="admin-field__hint">Client checks provide early feedback. The server re-validates type, signature, size, and extracted text.</small></div> : <div className="admin-field"><label htmlFor="source-url">Approved HTTPS URL</label><input id="source-url" type="url" value={url} onChange={(event) => setUrl(event.target.value)} required disabled={busy} placeholder="https://example.com/approved-policy" /><small className="admin-field__hint">The crawler reads this page and up to 9 more it links to in the same folder. The site must be on the approved list.</small></div>}
          {error && <div className="admin-inline-error" role="alert">{error}</div>}
          <div className="admin-dialog__actions"><button type="button" className="admin-button admin-button--secondary" onClick={onClose} disabled={busy}>Cancel</button><button className="admin-button admin-button--primary" type="submit" disabled={busy}>{busy ? 'Submitting…' : mode === 'add' ? 'Add and index source' : 'Create replacement version'}</button></div>
        </form>
      </>}
    </dialog>
  );
}

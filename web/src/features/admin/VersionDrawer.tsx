import { useCallback, useEffect, useRef, useState } from 'react';
import { Archive, Check, ChevronDown, Clock3, FileText, History, RotateCcw, Trash2, X } from 'lucide-react';
import { activateKnowledgeVersion, archiveKnowledgeDocument, deleteKnowledgeDocument, getKnowledgeJob, listKnowledgeVersions, retryKnowledgeJob, rollbackKnowledgeVersion } from '../../lib/adminApi';
import ConfirmDialog from './ConfirmDialog';
import type { KnowledgeDocument, KnowledgeJob, KnowledgeVersion } from '../../types/knowledge';

interface VersionDrawerProps {
  token: string;
  document: KnowledgeDocument;
  initialJobId?: string;
  note?: string;
  onClose: () => void;
  onChanged: (message: string) => void;
}

type Confirmation =
  | { kind: 'archive' | 'delete'; version?: undefined }
  | { kind: 'activate' | 'rollback'; version: KnowledgeVersion };

const activeSteps = ['queued', 'pending', 'processing', 'running', 'indexing', 'extracting', 'embedding'];
const publishableStates = ['indexed', 'ready', 'verified', 'succeeded'];

function dateLabel(value?: string) {
  if (!value) return 'Not indexed';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export default function VersionDrawer({ token, document, initialJobId, note, onClose, onChanged }: VersionDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [versions, setVersions] = useState<KnowledgeVersion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState<string>();
  const [jobId, setJobId] = useState(initialJobId);
  const [job, setJob] = useState<KnowledgeJob>();
  const [jobError, setJobError] = useState('');
  const [jobCycle, setJobCycle] = useState(0);
  const [confirmation, setConfirmation] = useState<Confirmation>();
  const [actionBusy, setActionBusy] = useState(false);

  const loadVersions = useCallback(async () => {
    try {
      const result = await listKnowledgeVersions(token, document.id);
      setVersions(result.sort((a, b) => b.versionNumber - a.versionNumber));
      setError('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Version history could not be loaded.');
    } finally { setLoading(false); }
  }, [token, document.id]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    void loadVersions();
    return () => { if (dialog.open) dialog.close(); };
  }, [loadVersions]);

  useEffect(() => {
    if (!jobId) return;
    let cancelled = false;
    let timer: number | undefined;
    const poll = async () => {
      try {
        const result = await getKnowledgeJob(token, jobId);
        if (cancelled) return;
        setJob(result); setJobError('');
        if (activeSteps.includes(result.status.toLowerCase())) {
          timer = window.setTimeout(poll, 1500);
        } else {
          await loadVersions();
          if (!cancelled) onChanged(`Job ${result.id} is ${result.status}.`);
        }
      } catch (caught) {
        if (!cancelled) setJobError(caught instanceof Error ? caught.message : 'Job status could not be refreshed.');
      }
    };
    void poll();
    return () => { cancelled = true; if (timer) window.clearTimeout(timer); };
  }, [token, jobId, jobCycle, loadVersions, onChanged]);

  const runConfirmation = async () => {
    if (!confirmation) return;
    setActionBusy(true); setError('');
    try {
      if (confirmation.kind === 'delete') {
        await deleteKnowledgeDocument(token, document.id);
        setConfirmation(undefined);
        onChanged(`“${document.title}” was permanently deleted.`);
        onClose();
        return;
      }
      const result = confirmation.kind === 'archive'
        ? await archiveKnowledgeDocument(token, document.id)
        : confirmation.kind === 'activate'
          ? await activateKnowledgeVersion(token, document.id, confirmation.version!.id)
          : await rollbackKnowledgeVersion(token, document.id, confirmation.version!.id);
      const message = result.message || (confirmation.kind === 'archive' ? 'Document archived and removed from retrieval.' : confirmation.kind === 'activate' ? `Version ${confirmation.version?.versionNumber} activated.` : `Rolled back to version ${confirmation.version?.versionNumber}.`);
      setConfirmation(undefined);
      await loadVersions();
      onChanged(message);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The requested action failed.');
      setConfirmation(undefined);
    } finally { setActionBusy(false); }
  };

  const retry = async () => {
    if (!job) return;
    setJobError('');
    try {
      const result = await retryKnowledgeJob(token, job.id);
      if (result.job) setJob(result.job);
      setJobId(result.jobId || job.id);
      setJobCycle((value) => value + 1);
      onChanged(result.message || 'Retry queued. Existing active knowledge is unchanged.');
    } catch (caught) { setJobError(caught instanceof Error ? caught.message : 'The job could not be retried.'); }
  };

  const confirmationCopy = confirmation ? {
    archive: { title: 'Archive this document?', description: 'Archiving immediately removes this document from retrieval. Players will no longer receive answers from any of its versions. Version history is retained.', confirmLabel: 'Archive document', destructive: true },
    delete: { title: 'Permanently delete this document?', description: 'This permanently deletes the document and its source versions. This cannot be undone. Archive instead if you only need to remove it from retrieval.', confirmLabel: 'Delete permanently', destructive: true },
    activate: { title: `Activate version ${confirmation.version?.versionNumber}?`, description: 'Activation changes the authoritative retrieval version only after the server verifies that this version is fully indexed and belongs to this document.', confirmLabel: 'Activate version', destructive: false },
    rollback: { title: `Roll back to version ${confirmation.version?.versionNumber}?`, description: 'The server will verify the selected retained version before switching retrieval. The current version remains active if rollback verification fails.', confirmLabel: 'Confirm rollback', destructive: false },
  }[confirmation.kind] : undefined;

  return (
    <>
      <dialog ref={dialogRef} className="admin-drawer" aria-labelledby="version-drawer-title" onCancel={(event) => { event.preventDefault(); if (!actionBusy) onClose(); }}>
        <div className="admin-drawer__header"><div><span className="admin-eyebrow">Document control</span><h2 id="version-drawer-title">{document.title}</h2><code>{document.id}</code></div><button className="admin-icon-button" onClick={onClose} aria-label="Close version history"><X size={20} aria-hidden="true" /></button></div>
        <div className="admin-drawer__summary"><span className={`admin-status admin-status--${document.status}`}>{document.status}</span><span>{document.versionNumber ? `Active version v${document.versionNumber}` : 'No active version'}</span><span>{document.canonicalKey}</span></div>
        {document.conflict && <div className="admin-conflict" role="alert"><strong>Canonical-key conflict needs an admin decision</strong><p>{document.conflict}</p><span>No conflict has been resolved automatically.</span></div>}
        {jobId && <section className="admin-job" aria-labelledby="job-title">
          <div className="admin-section-heading"><div><span className="admin-eyebrow">Ingestion job</span><h3 id="job-title">{job ? `Job ${job.status}` : 'Loading job status…'}</h3></div>{job && <span className={`admin-status admin-status--${job.status}`}>{job.step || job.status}</span>}</div>
          {note && jobId === initialJobId && <p role="status">{note}</p>}
          <div className="admin-safe-note"><strong>New version indexing — old version still active</strong><span>A failed or unfinished job never replaces the currently active version.</span></div>
          {job?.vectorMode === 'demo' && <span className="admin-mode-badge">Demo vector mode · not Qdrant</span>}
          {job && <dl className="admin-job__facts"><div><dt>Job ID</dt><dd><code>{job.id}</code></dd></div><div><dt>Current step</dt><dd>{job.step || 'Not reported'}</dd></div><div><dt>Processed</dt><dd>{job.counters?.processedChunks ?? '—'} / {job.counters?.totalChunks ?? '—'}</dd></div><div><dt>Indexed chunks</dt><dd>{job.counters?.indexedChunks ?? '—'} / {job.counters?.expectedChunks ?? '—'}</dd></div></dl>}
          {(job?.error || jobError) && <div className="admin-inline-error" role="alert">{job?.error || jobError}</div>}
          {job?.status.toLowerCase() === 'failed' && <button className="admin-button admin-button--secondary" onClick={() => void retry()} disabled={job.retryable === false}><RotateCcw size={16} aria-hidden="true" />Retry failed job</button>}
        </section>}
        <section className="admin-versions" aria-labelledby="versions-title">
          <div className="admin-section-heading"><div><span className="admin-eyebrow">Immutable history</span><h3 id="versions-title">Versions</h3></div><button className="admin-icon-button" onClick={() => { setLoading(true); void loadVersions(); }} aria-label="Refresh version history"><History size={17} aria-hidden="true" /></button></div>
          {error && <div className="admin-inline-error" role="alert">{error}</div>}
          {loading ? <p className="admin-loading">Loading version history…</p> : versions.length === 0 ? <p className="admin-empty-compact">No versions have been returned for this document.</p> : <div className="admin-version-list">{versions.map((version) => {
            const isActive = document.activeVersionId === version.id;
            const publishable = publishableStates.includes(version.status.toLowerCase());
            const action = document.versionNumber !== undefined && version.versionNumber < document.versionNumber ? 'rollback' : 'activate';
            return <article className={`admin-version${isActive ? ' is-active' : ''}`} key={version.id}>
              <div className="admin-version__top"><div><strong>Version {version.versionNumber}</strong><span>{dateLabel(version.createdAt)}</span></div><span className={`admin-status admin-status--${version.status}`}>{isActive ? 'Active' : version.status}</span></div>
              <dl className="admin-version__facts"><div><dt>Version ID</dt><dd><code>{version.id}</code></dd></div><div><dt>Chunks</dt><dd>{version.chunkCount ?? '—'}{version.expectedChunkCount !== undefined ? ` / ${version.expectedChunkCount} expected` : ''}</dd></div><div><dt>Last indexed</dt><dd>{dateLabel(version.indexedAt)}</dd></div>{version.source && <div><dt>Source</dt><dd>{version.source}</dd></div>}</dl>
              {version.error && <div className="admin-version__error"><strong>Indexing failed</strong><p>{version.error}</p></div>}
              <div className="admin-version__actions">
                <button className="admin-text-action" onClick={() => setExpanded(expanded === version.id ? undefined : version.id)} aria-expanded={expanded === version.id}><FileText size={15} aria-hidden="true" />Preview extracted text<ChevronDown size={14} aria-hidden="true" /></button>
                {version.jobId && <button className="admin-text-action" onClick={() => { setJobId(version.jobId); setJobCycle((value) => value + 1); }}><Clock3 size={15} aria-hidden="true" />View job</button>}
                {!isActive && publishable && <button className="admin-button admin-button--small" onClick={() => setConfirmation({ kind: action, version })}>{action === 'rollback' ? <RotateCcw size={14} aria-hidden="true" /> : <Check size={14} aria-hidden="true" />}{action === 'rollback' ? 'Roll back' : 'Activate'}</button>}
              </div>
              {expanded === version.id && <div className="admin-extracted">{version.extractedText ? <pre>{version.extractedText}</pre> : <p>No extracted-text preview was returned by the API for this version.</p>}</div>}
            </article>;
          })}</div>}
        </section>
        <section className="admin-danger-zone"><div><strong>Retrieval and data controls</strong><p>Archive removes the source from answers immediately. Permanent deletion is separate and requires typed confirmation.</p></div><div><button className="admin-button admin-button--secondary" onClick={() => setConfirmation({ kind: 'archive' })} disabled={document.status === 'archived'}><Archive size={16} aria-hidden="true" />{document.status === 'archived' ? 'Archived' : 'Archive'}</button><button className="admin-button admin-button--danger-quiet" onClick={() => setConfirmation({ kind: 'delete' })}><Trash2 size={16} aria-hidden="true" />Delete permanently</button></div></section>
      </dialog>
      {confirmation && confirmationCopy && <ConfirmDialog title={confirmationCopy.title} description={confirmationCopy.description} confirmLabel={confirmationCopy.confirmLabel} destructive={confirmationCopy.destructive} typedConfirmation={confirmation.kind === 'delete' ? document.canonicalKey : undefined} busy={actionBusy} onCancel={() => setConfirmation(undefined)} onConfirm={() => void runConfirmation()} />}
    </>
  );
}


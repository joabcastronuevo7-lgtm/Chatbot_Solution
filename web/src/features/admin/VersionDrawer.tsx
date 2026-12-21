import { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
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

function statusLabel(status: string) {
  const value = status.toLowerCase();
  if (publishableStates.includes(value)) return 'Ready';
  if (activeSteps.includes(value)) return 'Indexing…';
  return value === 'failed' ? 'Indexing failed' : status;
}

function dateLabel(value?: string) {
  if (!value) return 'on an unknown date';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export default function VersionDrawer({ token, document, initialJobId, note, onClose, onChanged }: VersionDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [versions, setVersions] = useState<KnowledgeVersion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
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
          if (!cancelled) onChanged(`${document.title}: ${statusLabel(result.status).toLowerCase()}.`);
        }
      } catch (caught) {
        if (!cancelled) setJobError(caught instanceof Error ? caught.message : 'Job status could not be refreshed.');
      }
    };
    void poll();
    return () => { cancelled = true; if (timer) window.clearTimeout(timer); };
  }, [token, jobId, jobCycle, loadVersions, onChanged, document.title]);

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
      const message = result.message || (confirmation.kind === 'archive' ? 'Source archived. The chatbot no longer uses it.' : confirmation.kind === 'activate' ? `Version ${confirmation.version?.versionNumber} activated.` : `Rolled back to version ${confirmation.version?.versionNumber}.`);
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
      onChanged(result.message || 'Trying again.');
    } catch (caught) { setJobError(caught instanceof Error ? caught.message : 'The job could not be retried.'); }
  };

  const confirmationCopy = confirmation ? {
    archive: { title: 'Archive this source?', description: 'The chatbot stops using it right away. Its versions are kept, so you can activate one again.', confirmLabel: 'Archive', destructive: true },
    delete: { title: 'Permanently delete this source?', description: 'This deletes the source and all its versions. It cannot be undone. Archive it instead if the chatbot should only stop using it.', confirmLabel: 'Delete permanently', destructive: true },
    activate: { title: `Activate version ${confirmation.version?.versionNumber}?`, description: 'The chatbot starts answering from this version right away.', confirmLabel: 'Activate version', destructive: false },
    rollback: { title: `Roll back to version ${confirmation.version?.versionNumber}?`, description: 'The chatbot goes back to answering from this version right away.', confirmLabel: 'Confirm rollback', destructive: false },
  }[confirmation.kind] : undefined;

  return (
    <>
      <dialog ref={dialogRef} aria-labelledby="version-drawer-title" onCancel={(event) => { event.preventDefault(); if (!actionBusy) onClose(); }}>
        <div className="admin-dialog__header"><h2 id="version-drawer-title">{document.title}</h2><button className="admin-icon-button" onClick={onClose} aria-label="Close versions"><X size={19} aria-hidden="true" /></button></div>
        <p className="admin-intro">{document.versionNumber ? `Version ${document.versionNumber} is live.` : 'Not live. The chatbot does not use this source.'}</p>
        {document.conflict && <div className="admin-error" role="alert">Another source uses the same key. {document.conflict}</div>}
        {jobId && <section className="admin-job">
          <h3 role="status">{job ? statusLabel(job.status) : 'Loading…'}</h3>
          {note && jobId === initialJobId && <p>{note}</p>}
          {job?.vectorMode === 'demo' && <span className="admin-pill">Demo vector mode · not Qdrant</span>}
          {(job?.error || jobError) && <p className="admin-error" role="alert">{job?.error || jobError}</p>}
          {job?.status.toLowerCase() === 'failed' && <button onClick={() => void retry()} disabled={job.retryable === false}>Try again</button>}
          {job && <details><summary>Details</summary><p>Parts indexed: {job.counters?.processedChunks ?? '—'} of {job.counters?.totalChunks || '—'}<br />Job: <code>{job.id}</code></p></details>}
        </section>}
        <h3 id="versions-title">Versions</h3>
        {error && <p className="admin-error" role="alert">{error}</p>}
        {loading ? <p className="admin-empty">Loading…</p> : versions.length === 0 ? <p className="admin-empty">No versions yet.</p> : versions.map((version) => {
          const isActive = document.activeVersionId === version.id;
          const publishable = publishableStates.includes(version.status.toLowerCase());
          const action = document.versionNumber !== undefined && version.versionNumber < document.versionNumber ? 'rollback' : 'activate';
          return <article className="admin-item" key={version.id}>
            <h3>Version {version.versionNumber}<span className={`admin-pill${isActive ? ' is-live' : ''}`}>{isActive ? 'Live' : statusLabel(version.status)}</span></h3>
            <p>Added {dateLabel(version.createdAt)}{version.chunkCount ? ` · ${version.chunkCount} parts` : ''}</p>
            {version.error && <p className="admin-error">{version.error}</p>}
            <div className="admin-actions">
              {!isActive && publishable && <button className="admin-primary" onClick={() => setConfirmation({ kind: action, version })}>{action === 'rollback' ? 'Roll back' : 'Activate'}</button>}
              {version.jobId && version.jobId !== jobId && <button className="admin-link" onClick={() => { setJobId(version.jobId); setJobCycle((value) => value + 1); }}>Indexing details</button>}
            </div>
          </article>;
        })}
        <div className="admin-dialog__actions"><button onClick={() => setConfirmation({ kind: 'archive' })} disabled={document.status === 'archived'}>{document.status === 'archived' ? 'Archived' : 'Archive'}</button><button className="admin-danger" onClick={() => setConfirmation({ kind: 'delete' })}>Delete permanently</button></div>
      </dialog>
      {confirmation && confirmationCopy && <ConfirmDialog title={confirmationCopy.title} description={confirmationCopy.description} confirmLabel={confirmationCopy.confirmLabel} destructive={confirmationCopy.destructive} typedConfirmation={confirmation.kind === 'delete' ? document.canonicalKey : undefined} busy={actionBusy} onCancel={() => setConfirmation(undefined)} onConfirm={() => void runConfirmation()} />}
    </>
  );
}


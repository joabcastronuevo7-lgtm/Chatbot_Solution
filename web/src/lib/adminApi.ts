import type { KnowledgeDocument, KnowledgeDocumentList, KnowledgeJob, KnowledgeMutationResult, KnowledgeSourceType, KnowledgeVersion } from '../types/knowledge';

const API_ORIGIN = (import.meta.env.VITE_API_ORIGIN || 'http://localhost:8787').replace(/\/$/, '');
const KNOWLEDGE_ROOT = '/api/admin/knowledge';

type RecordValue = Record<string, unknown>;

export class AdminApiError extends Error {
  status?: number;
  code?: string;
  details?: unknown;
  offline: boolean;

  constructor(message: string, options: { status?: number; code?: string; details?: unknown; offline?: boolean } = {}) {
    super(message);
    this.name = 'AdminApiError';
    this.status = options.status;
    this.code = options.code;
    this.details = options.details;
    this.offline = options.offline ?? false;
  }
}

function asRecord(value: unknown): RecordValue {
  return value && typeof value === 'object' ? value as RecordValue : {};
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined;
}

function number(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

async function request(path: string, token: string, init: RequestInit = {}): Promise<unknown> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 20000);
  const isForm = init.body instanceof FormData;
  try {
    const response = await fetch(`${API_ORIGIN}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        ...(isForm ? {} : init.body ? { 'Content-Type': 'application/json' } : {}),
        'X-Admin-Token': token,
        ...init.headers,
      },
    });
    const data = response.status === 204 ? {} : await response.json().catch(() => ({}));
    if (!response.ok) {
      const body = asRecord(data);
      const error = asRecord(body.error);
      const detail = text(error.message) || text(body.error) || text(body.message) || `Admin request failed (${response.status}).`;
      throw new AdminApiError(detail, {
        status: response.status,
        code: text(error.code) || text(body.code),
        details: error.details ?? body.details,
      });
    }
    return data;
  } catch (error) {
    if (error instanceof AdminApiError) throw error;
    throw new AdminApiError('Admin service unreachable. No changes were confirmed.', { offline: true });
  } finally {
    window.clearTimeout(timeout);
  }
}

function normalizeDocument(value: unknown): KnowledgeDocument {
  const item = asRecord(value);
  const activeVersion = asRecord(item.activeVersion || item.active_version);
  return {
    id: text(item.id) || text(item.documentId) || text(item.document_id) || text(item.documentUuid) || '',
    title: text(item.title) || 'Untitled document',
    canonicalKey: text(item.canonicalKey) || text(item.canonical_key) || '',
    sourceType: (text(item.sourceType) || text(item.source_type) || 'text') as KnowledgeSourceType,
    source: text(item.source) || text(item.url) || text(item.fileName) || text(item.file_name) || 'Source not returned',
    activeVersionId: text(item.activeVersionId) || text(item.active_version_id) || text(activeVersion.id),
    versionNumber: number(item.versionNumber) ?? number(item.version_number) ?? number(activeVersion.versionNumber) ?? number(activeVersion.version_number),
    status: text(item.status) || text(activeVersion.status) || (item.archivedAt || item.archived_at ? 'archived' : 'draft'),
    lastIndexedAt: text(item.lastIndexedAt) || text(item.last_indexed_at) || text(activeVersion.indexedAt) || text(activeVersion.indexed_at),
    chunkCount: number(item.chunkCount) ?? number(item.chunk_count) ?? number(activeVersion.chunkCount) ?? number(activeVersion.chunk_count),
    failureMessage: text(item.failureMessage) || text(item.failure_message) || text(item.error),
    visibility: text(item.visibility) === 'private' ? 'private' : 'public',
    conflict: text(item.conflict) || text(item.conflictMessage) || text(item.conflict_message),
  };
}

function normalizeVersion(value: unknown): KnowledgeVersion {
  const item = asRecord(value);
  return {
    id: text(item.id) || text(item.versionId) || text(item.version_id) || '',
    documentId: text(item.documentId) || text(item.document_id) || '',
    versionNumber: number(item.versionNumber) ?? number(item.version_number) ?? 0,
    status: text(item.status) || text(item.embeddingStatus) || text(item.embedding_status) || 'draft',
    createdAt: text(item.createdAt) || text(item.created_at),
    indexedAt: text(item.indexedAt) || text(item.indexed_at),
    chunkCount: number(item.chunkCount) ?? number(item.chunk_count) ?? number(item.indexedChunkCount) ?? number(item.indexed_chunk_count),
    expectedChunkCount: number(item.expectedChunkCount) ?? number(item.expected_chunk_count),
    error: text(item.error) || text(item.failureMessage) || text(item.failure_message),
    jobId: text(item.jobId) || text(item.job_id) || text(asRecord(item.job).id),
    extractedText: text(item.extractedText) || text(item.extracted_text) || text(item.previewText) || text(item.preview_text),
    contentHash: text(item.contentHash) || text(item.content_hash),
    source: text(item.source) || text(item.url) || text(item.fileName) || text(item.file_name),
  };
}

function normalizeJob(value: unknown): KnowledgeJob {
  const item = asRecord(value);
  const counters = asRecord(item.counters);
  return {
    id: text(item.id) || text(item.jobId) || text(item.job_id) || '',
    documentId: text(item.documentId) || text(item.document_id),
    versionId: text(item.versionId) || text(item.version_id),
    status: text(item.status) || 'queued',
    step: text(item.step) || text(item.currentStep) || text(item.current_step),
    counters: {
      expectedChunks: number(counters.expectedChunks) ?? number(counters.expected_chunks) ?? number(item.expectedChunkCount) ?? number(item.expected_chunk_count),
      indexedChunks: number(counters.indexedChunks) ?? number(counters.indexed_chunks) ?? number(item.indexedChunkCount) ?? number(item.indexed_chunk_count),
      processedChunks: number(counters.processedChunks) ?? number(counters.processed_chunks) ?? number(item.processed_chunks),
      totalChunks: number(counters.totalChunks) ?? number(counters.total_chunks) ?? number(item.total_chunks),
    },
    error: text(item.error) || text(item.failureMessage) || text(item.failure_message),
    retryable: typeof item.retryable === 'boolean' ? item.retryable : undefined,
    vectorMode: text(item.vectorMode) || text(item.vector_mode),
    updatedAt: text(item.updatedAt) || text(item.updated_at),
  };
}

function normalizeMutation(data: unknown): KnowledgeMutationResult {
  const item = asRecord(data);
  const document = item.document ? normalizeDocument(item.document) : undefined;
  const version = item.version ? normalizeVersion(item.version) : undefined;
  const job = item.job ? normalizeJob(item.job) : undefined;
  return {
    document,
    version,
    job,
    jobId: text(item.jobId) || text(item.job_id) || job?.id,
    message: text(item.message) || text(item.notice),
    conflict: text(item.conflict) || text(item.conflictMessage) || text(item.conflict_message),
    vectorMode: text(item.vectorMode) || text(item.vector_mode) || job?.vectorMode,
  };
}

export async function listKnowledgeDocuments(token: string): Promise<KnowledgeDocumentList> {
  const data = await request(`${KNOWLEDGE_ROOT}/documents`, token);
  const item = asRecord(data);
  const documents = Array.isArray(data) ? data : Array.isArray(item.documents) ? item.documents : [];
  return {
    documents: documents.map(normalizeDocument).filter((document) => document.id),
    vectorMode: text(item.vectorMode) || text(item.vector_mode),
    providerNotice: text(item.providerNotice) || text(item.provider_notice) || text(item.notice),
  };
}

export async function createKnowledgeDocument(token: string, input: { title: string; canonicalKey: string; file?: File; url?: string }): Promise<KnowledgeMutationResult> {
  let body: BodyInit;
  if (input.file) {
    const form = new FormData();
    form.append('title', input.title);
    form.append('canonicalKey', input.canonicalKey);
    form.append('visibility', 'public');
    form.append('file', input.file);
    body = form;
  } else {
    body = JSON.stringify({ title: input.title, canonicalKey: input.canonicalKey, sourceType: 'website', visibility: 'public', url: input.url });
  }
  return normalizeMutation(await request(`${KNOWLEDGE_ROOT}/documents`, token, { method: 'POST', body }));
}

export async function uploadKnowledgeVersion(token: string, documentId: string, file: File): Promise<KnowledgeMutationResult> {
  const form = new FormData();
  form.append('file', file);
  return normalizeMutation(await request(`${KNOWLEDGE_ROOT}/documents/${encodeURIComponent(documentId)}/versions`, token, { method: 'POST', body: form }));
}

export async function crawlKnowledgeDocument(token: string, documentId: string, url: string): Promise<KnowledgeMutationResult> {
  return normalizeMutation(await request(`${KNOWLEDGE_ROOT}/documents/${encodeURIComponent(documentId)}/crawl`, token, { method: 'POST', body: JSON.stringify({ url }) }));
}

export async function listKnowledgeVersions(token: string, documentId: string): Promise<KnowledgeVersion[]> {
  const data = await request(`${KNOWLEDGE_ROOT}/documents/${encodeURIComponent(documentId)}/versions`, token);
  const item = asRecord(data);
  const versions = Array.isArray(data) ? data : Array.isArray(item.versions) ? item.versions : [];
  return versions.map(normalizeVersion).filter((version) => version.id);
}

export async function activateKnowledgeVersion(token: string, documentId: string, versionId: string): Promise<KnowledgeMutationResult> {
  return normalizeMutation(await request(`${KNOWLEDGE_ROOT}/documents/${encodeURIComponent(documentId)}/activate`, token, { method: 'POST', body: JSON.stringify({ versionId }) }));
}

export async function archiveKnowledgeDocument(token: string, documentId: string): Promise<KnowledgeMutationResult> {
  return normalizeMutation(await request(`${KNOWLEDGE_ROOT}/documents/${encodeURIComponent(documentId)}/archive`, token, { method: 'POST', body: JSON.stringify({}) }));
}

export async function rollbackKnowledgeVersion(token: string, documentId: string, versionId: string): Promise<KnowledgeMutationResult> {
  return normalizeMutation(await request(`${KNOWLEDGE_ROOT}/documents/${encodeURIComponent(documentId)}/rollback`, token, { method: 'POST', body: JSON.stringify({ versionId }) }));
}

export async function deleteKnowledgeDocument(token: string, documentId: string): Promise<void> {
  await request(`${KNOWLEDGE_ROOT}/documents/${encodeURIComponent(documentId)}`, token, { method: 'DELETE' });
}

export async function getKnowledgeJob(token: string, jobId: string): Promise<KnowledgeJob> {
  const data = await request(`${KNOWLEDGE_ROOT}/jobs/${encodeURIComponent(jobId)}`, token);
  return normalizeJob(asRecord(data).job || data);
}

export async function retryKnowledgeJob(token: string, jobId: string): Promise<KnowledgeMutationResult> {
  return normalizeMutation(await request(`${KNOWLEDGE_ROOT}/jobs/${encodeURIComponent(jobId)}/retry`, token, { method: 'POST', body: JSON.stringify({}) }));
}
export {request as adminRequest}

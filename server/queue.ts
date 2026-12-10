import crypto from 'node:crypto';
import { addProcessingHistory, listIncompleteDocumentIds, updateDocumentState } from './db.ts';
import { processDocumentById } from './pipeline.ts';

class BackgroundDocumentQueue {
  private pending: string[] = [];
  private active = new Set<string>();
  private concurrency = 3;

  enqueue(documentId: string): void {
    if (this.active.has(documentId) || this.pending.includes(documentId)) {
      return;
    }
    this.pending.push(documentId);
    updateDocumentState(documentId, { status: 'queued', error_message: null });
    addProcessingHistory({
      id: crypto.randomUUID(),
      document_id: documentId,
      stage: 'queued',
      status: 'queued',
      message: 'Enqueued in background processing worker pool',
    });
    this.pump();
  }

  recoverPendingFromDb(): number {
    const ids = listIncompleteDocumentIds();
    for (const id of ids) {
      if (!this.active.has(id) && !this.pending.includes(id)) {
        this.enqueue(id);
      }
    }
    return ids.length;
  }

  getStats(): { pending: number; active: number; concurrency: number } {
    return {
      pending: this.pending.length,
      active: this.active.size,
      concurrency: this.concurrency,
    };
  }

  private pump(): void {
    while (this.active.size < this.concurrency && this.pending.length > 0) {
      const nextId = this.pending.shift();
      if (!nextId) break;
      this.active.add(nextId);

      void processDocumentById(nextId).finally(() => {
        this.active.delete(nextId);
        this.pump();
      });
    }
  }
}

export const documentQueue = new BackgroundDocumentQueue();


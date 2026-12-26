import { detectPageLines } from '../../layout/index.ts';
import type { PageGeometryInput, PageLayout } from '../../types/layout.ts';

export type JobPriority = 'high' | 'low';

interface QueuedJob {
  id: number;
  generation: number;
  priority: JobPriority;
  input: PageGeometryInput;
  resolve: (layout: PageLayout) => void;
  reject: (err: Error) => void;
}

/**
 * Priority-queued, cancellable Web Worker client for PDF line detection.
 * High-priority jobs (active page) jump ahead of low-priority background
 * page-warming jobs; calling cancelPending() drops stale jobs immediately
 * when the user switches documents or jumps rapidly to a distant page.
 */
class LayoutWorkerClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private generation = 1;
  private readonly queue: QueuedJob[] = [];
  private activeJob: QueuedJob | null = null;

  private getWorker(): Worker | null {
    if (typeof Worker === 'undefined') return null;
    if (this.worker) return this.worker;

    try {
      const worker = new Worker(
        new URL('./layout.worker.ts', import.meta.url),
        { type: 'module' },
      );
      worker.addEventListener(
        'message',
        (
          event: MessageEvent<{
            id: number;
            layout?: PageLayout;
            error?: string;
          }>,
        ) => {
          const { id, layout, error } = event.data;
          const job = this.activeJob;
          if (!job || job.id !== id) return;
          this.activeJob = null;

          if (job.generation === this.generation) {
            if (error || !layout) {
              job.reject(new Error(error ?? 'Worker returned empty layout'));
            } else {
              job.resolve(layout);
            }
          }
          this.pump();
        },
      );
      worker.addEventListener('error', () => {
        this.worker = null;
        this.activeJob = null;
      });
      this.worker = worker;
      return worker;
    } catch {
      return null;
    }
  }

  private pump(): void {
    if (this.activeJob || this.queue.length === 0) return;
    const worker = this.getWorker();
    const next = this.queue.shift()!;
    if (next.generation !== this.generation) {
      this.pump();
      return;
    }

    if (!worker) {
      try {
        next.resolve(detectPageLines(next.input));
      } catch (err) {
        next.reject(err instanceof Error ? err : new Error(String(err)));
      }
      this.pump();
      return;
    }

    this.activeJob = next;
    worker.postMessage({ id: next.id, input: next.input });
  }

  async detect(
    input: PageGeometryInput,
    priority: JobPriority = 'high',
  ): Promise<PageLayout> {
    const worker = this.getWorker();
    if (!worker) {
      return detectPageLines(input);
    }

    const id = this.nextId++;
    const gen = this.generation;
    return new Promise<PageLayout>((resolve, reject) => {
      const job: QueuedJob = {
        id,
        generation: gen,
        priority,
        input,
        resolve,
        reject,
      };
      if (priority === 'high') {
        const firstLow = this.queue.findIndex((j) => j.priority === 'low');
        if (firstLow === -1) this.queue.push(job);
        else this.queue.splice(firstLow, 0, job);
      } else {
        this.queue.push(job);
      }
      this.pump();
    });
  }

  /**
   * Cancels all queued low-priority background jobs (e.g. on rapid page jump)
   * or all jobs (e.g. when closing/switching documents).
   */
  cancelPending(onlyLowPriority = false): void {
    if (onlyLowPriority) {
      for (let i = this.queue.length - 1; i >= 0; i--) {
        if (this.queue[i]?.priority === 'low') {
          this.queue.splice(i, 1);
        }
      }
      return;
    }
    this.generation += 1;
    this.queue.length = 0;
  }

  terminate(): void {
    this.cancelPending(false);
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.activeJob = null;
  }
}

export const layoutWorkerClient = new LayoutWorkerClient();

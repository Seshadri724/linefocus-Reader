import { detectPageLines } from '../../layout/index.ts';
import type { PageGeometryInput, PageLayout } from '../../types/layout.ts';

interface WorkerRequest {
  id: number;
  input: PageGeometryInput;
}

interface WorkerResponse {
  id: number;
  layout?: PageLayout;
  error?: string;
}

self.addEventListener('message', (event: MessageEvent<WorkerRequest>) => {
  const { id, input } = event.data;
  try {
    const layout = detectPageLines(input);
    const response: WorkerResponse = { id, layout };
    self.postMessage(response);
  } catch (err) {
    const response: WorkerResponse = {
      id,
      error: err instanceof Error ? err.message : String(err),
    };
    self.postMessage(response);
  }
});

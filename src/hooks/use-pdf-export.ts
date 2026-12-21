import {useFocusEffect} from 'expo-router';
import {useCallback, useState} from 'react';
import {AppState} from 'react-native';

import type {Schemas} from '@/api/client';
import {errorMessage} from '@/api/errors';
import {requestPdfExport} from '@/data/scores';
import {getProcessingJob} from '@/data/upload';

const POLL_MS = 2000;

export type PdfExportState =
  | {phase: 'idle'}
  | {phase: 'requesting'}
  | {phase: 'making'; job: Schemas['ProcessingJob']}
  | {phase: 'ready'; url: string}
  | {phase: 'failed'; message: string};

/**
 * PDF export of one score version (SHARE-003): asks the server for the job, then polls
 * GET /processing-jobs/{jobId} until the file is ready. Polling stops when the screen loses
 * focus or the app goes to the background, and resumes when it comes back.
 */
export function usePdfExport(versionId: string) {
  const [state, setState] = useState<PdfExportState>({phase: 'idle'});

  const settle = useCallback((job: Schemas['ProcessingJob']) => {
    if (job.status === 'SUCCEEDED' && job.downloadUrl) {
      setState({phase: 'ready', url: job.downloadUrl});
    } else if (job.status === 'SUCCEEDED') {
      // Finished without a file address: polling has nothing more to wait for.
      setState({
        phase: 'failed',
        message:
          'PDF는 만들었지만 받을 주소를 받지 못했어요. 다시 시도해 주세요.',
      });
    } else if (job.status === 'FAILED') {
      setState({
        phase: 'failed',
        message: `PDF를 만들지 못했어요${job.errorCode ? ` (${job.errorCode})` : ''}. 다시 시도해 주세요.`,
      });
    } else {
      setState({phase: 'making', job});
    }
  }, []);

  const start = useCallback(async () => {
    setState({phase: 'requesting'});
    try {
      settle(await requestPdfExport(versionId));
    } catch (e) {
      setState({phase: 'failed', message: errorMessage(e)});
    }
  }, [versionId, settle]);

  const reset = useCallback(() => setState({phase: 'idle'}), []);

  const jobId = state.phase === 'making' ? state.job.jobId : null;
  useFocusEffect(
    useCallback(() => {
      if (!jobId) return;
      let timer: ReturnType<typeof setTimeout> | null = null;
      let stopped = false;
      const poll = async () => {
        timer = null;
        try {
          const job = await getProcessingJob(jobId);
          if (stopped) return;
          settle(job);
          if (job.status === 'SUCCEEDED' || job.status === 'FAILED') return;
        } catch {
          // A network blip: the job keeps running on the server; try again.
        }
        if (!stopped && AppState.currentState === 'active') {
          timer = setTimeout(() => void poll(), POLL_MS);
        }
      };
      timer = setTimeout(() => void poll(), POLL_MS);
      const subscription = AppState.addEventListener('change', next => {
        if (next === 'active' && timer === null && !stopped) void poll();
        if (next !== 'active' && timer !== null) {
          clearTimeout(timer);
          timer = null;
        }
      });
      return () => {
        stopped = true;
        if (timer !== null) clearTimeout(timer);
        subscription.remove();
      };
    }, [jobId, settle]),
  );

  return {state, start, reset};
}

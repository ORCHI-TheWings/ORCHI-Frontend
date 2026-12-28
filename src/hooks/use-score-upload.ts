import {useFocusEffect} from 'expo-router';
import {useCallback, useRef, useState} from 'react';
import {AppState} from 'react-native';

import type {Schemas} from '@/api/client';
import {ApiError} from '@/api/errors';
import {listVersions} from '@/data/scores';
import {
  createFirstVersion,
  createScore,
  createScorePart,
  findRecognitionJob,
  getProcessingJob,
  type PickedFile,
  putToStorage,
  registerFiles,
  requestUploadUrls,
} from '@/data/upload';

const POLL_MS = 3000;

export type UploadInput = {
  groupId: string;
  title: string;
  fileType: Schemas['FileType'];
  files: PickedFile[];
  parts: Schemas['ScorePartCreateRequest'][];
};

export type UploadStep = 'score' | 'parts' | 'files' | 'recognize';

export type UploadState = {
  /**
   * idle: the form is shown. running: steps 'score' to 'files'. failed: a step failed after the
   * score was created (retry resumes there). recognizing: files registered, job polled.
   * done / recognitionFailed: the recognition job finished.
   */
  phase:
    | 'idle'
    | 'running'
    | 'failed'
    | 'recognizing'
    | 'done'
    | 'recognitionFailed';
  step: UploadStep;
  partsDone: number;
  filesDone: number;
  error: unknown;
  /** A failure before anything was created: shown on the form, which stays editable. */
  formError: unknown;
  scoreId: string | null;
};

const INITIAL: UploadState = {
  phase: 'idle',
  step: 'score',
  partsDone: 0,
  filesDone: 0,
  error: null,
  formError: null,
  scoreId: null,
};

/** What already exists on the server, so a retry never creates anything twice. */
type Progress = {
  scoreId: string | null;
  partsCreated: number;
  versionId: string | null;
  registered: boolean;
  jobId: string | null;
};

const EMPTY_PROGRESS: Progress = {
  scoreId: null,
  partsCreated: 0,
  versionId: null,
  registered: false,
  jobId: null,
};

/**
 * Runs the upload sequence (api-spec §5.7–§5.10) and then polls the recognition job while the
 * screen is focused and the app is in the foreground.
 */
export function useScoreUpload() {
  const [state, setState] = useState<UploadState>(INITIAL);
  const progress = useRef<Progress>({...EMPTY_PROGRESS});
  const input = useRef<UploadInput | null>(null);

  const run = useCallback(async () => {
    const data = input.current;
    if (!data) return;
    const p = progress.current;
    const update = (patch: Partial<UploadState>) =>
      setState(s => ({...s, ...patch}));
    update({
      phase: 'running',
      error: null,
      formError: null,
      partsDone: p.partsCreated,
    });
    try {
      update({step: 'score'});
      if (!p.scoreId) {
        const score = await createScore(data.groupId, {
          title: data.title,
        });
        p.scoreId = score.scoreId;
        update({scoreId: score.scoreId});
      }
      const scoreId = p.scoreId;

      update({step: 'parts'});
      while (p.partsCreated < data.parts.length) {
        try {
          await createScorePart(scoreId, data.parts[p.partsCreated]);
        } catch (error) {
          // A retry after a lost response: the first request made the part. The form already
          // rules out two rows with the same name, so a duplicate can only be our own part.
          if (
            !(error instanceof ApiError) ||
            error.code !== 'PART_NAME_DUPLICATED'
          ) {
            throw error;
          }
        }
        p.partsCreated += 1;
        update({partsDone: p.partsCreated});
      }

      update({step: 'files', filesDone: 0});
      if (!p.versionId) {
        try {
          p.versionId = (await createFirstVersion(scoreId)).versionId;
        } catch (error) {
          // A retry after a lost response: the first request opened the draft. The score was
          // made just now, so that draft is the only one open.
          if (
            !(error instanceof ApiError) ||
            error.code !== 'DRAFT_ALREADY_OPEN'
          ) {
            throw error;
          }
          const draft = (await listVersions(scoreId)).find(
            v => v.versionStatus === 'DRAFT',
          );
          if (!draft) throw error;
          p.versionId = draft.versionId;
        }
      }
      const versionId = p.versionId;
      if (!p.registered) {
        // Upload URLs expire, so a retry asks for a fresh set and puts every file again.
        const urls = await requestUploadUrls(
          versionId,
          data.files.map((file, index) => ({
            fileType: data.fileType,
            contentType: file.contentType,
            byteSize: file.byteSize,
            // The server accepts pages numbered 0..n-1 (the spec does not say where they start).
            fileOrder: index,
          })),
        );
        for (const [index, file] of data.files.entries()) {
          await putToStorage(urls[index].uploadUrl, file);
          update({filesDone: index + 1});
        }
        try {
          await registerFiles(
            versionId,
            urls.map((url, index) => ({
              objectKey: url.objectKey,
              fileType: data.fileType,
              fileOrder: index,
            })),
          );
        } catch (error) {
          // A retry after a lost response: the first request went through.
          if (
            !(error instanceof ApiError) ||
            error.code !== 'FILES_ALREADY_REGISTERED'
          ) {
            throw error;
          }
        }
        p.registered = true;
      }
      update({step: 'recognize', phase: 'recognizing'});
    } catch (error) {
      if (p.scoreId) {
        update({phase: 'failed', error});
      } else {
        update({phase: 'idle', formError: error});
      }
    }
  }, []);

  const start = useCallback(
    (data: UploadInput) => {
      input.current = data;
      progress.current = {...EMPTY_PROGRESS};
      void run();
    },
    [run],
  );

  const retry = useCallback(() => void run(), [run]);

  const phase = state.phase;
  useFocusEffect(
    useCallback(() => {
      if (phase !== 'recognizing') return;
      let timer: ReturnType<typeof setTimeout> | null = null;
      let stopped = false;
      const p = progress.current;

      const poll = async () => {
        timer = null;
        try {
          let job: Schemas['ProcessingJob'] | null = null;
          if (p.jobId) {
            job = await getProcessingJob(p.jobId);
          } else if (p.versionId) {
            job = await findRecognitionJob(p.versionId);
            if (job) p.jobId = job.jobId;
          }
          if (stopped) return;
          if (job?.status === 'SUCCEEDED') {
            setState(s => ({...s, phase: 'done'}));
            return;
          }
          if (job?.status === 'FAILED') {
            setState(s => ({...s, phase: 'recognitionFailed'}));
            return;
          }
        } catch {
          // Network blips: keep polling; the job runs on the server regardless.
        }
        if (!stopped && AppState.currentState === 'active') {
          timer = setTimeout(() => void poll(), POLL_MS);
        }
      };

      void poll();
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
    }, [phase]),
  );

  return {state, start, retry};
}

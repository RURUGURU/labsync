import {updateState} from "./storage.js";
import type {StateJob} from "./schemas.js";

export type JobHandle = {
  key: string;
  lockPath: string;
  record: StateJob;
};

export const HISTORY_LIMIT = 100;

export function prependHistory(history: StateJob[], job: StateJob): StateJob[] {
  return [job, ...history.filter((item) => item.id !== job.id)].slice(0, HISTORY_LIMIT);
}

export async function appendStateJob(job: StateJob): Promise<void> {
  await updateState((state) => {
    state.active[job.key] = job;
    state.history = prependHistory(state.history, job);
    return state;
  });
}

export async function finishStateJob(key: string, status: StateJob["status"], detail: string, patch: Partial<StateJob> = {}): Promise<void> {
  await updateState((state) => {
    const current = state.active[key];
    if (!current) {
      return state;
    }
    const finished: StateJob = {
      ...current,
      status,
      endedAt: new Date().toISOString(),
      detail,
      ...patch
    };
    delete state.active[key];
    state.history = prependHistory(state.history, finished);
    return state;
  });
}

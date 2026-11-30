// 自動作成を画面と別のスレッドで動かし、作成中も画面が固まらないようにする。
import type { SchoolData } from '../model/types';
import { solve } from './solver';

export type WorkerRequest = { type: 'solve'; data: SchoolData; timeLimitMs: number; seed: number };

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const msg = e.data;
  if (msg.type !== 'solve') return;
  const result = solve(msg.data, {
    timeLimitMs: msg.timeLimitMs,
    seed: msg.seed,
    onProgress: (p) => self.postMessage({ type: 'progress', progress: p }),
  });
  self.postMessage({ type: 'done', result });
};

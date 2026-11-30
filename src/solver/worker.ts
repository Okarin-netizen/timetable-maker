// 自動作成を画面と別のスレッドで動かし、作成中も画面が固まらないようにする。
import type { SchoolData } from '../model/types';
import type { SolveProgress, SolveResult } from './solver';
import { solve } from './solver';

/** 画面から送る依頼。 */
export type WorkerRequest = { type: 'solve'; data: SchoolData; timeLimitMs: number; seed: number };
/** 画面へ返す知らせ（途中経過と、できあがり）。 */
export type WorkerReply = { type: 'progress'; progress: SolveProgress } | { type: 'done'; result: SolveResult };

const reply = (msg: WorkerReply) => self.postMessage(msg);

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const msg = e.data;
  if (msg.type !== 'solve') return;
  const result = solve(msg.data, {
    timeLimitMs: msg.timeLimitMs,
    seed: msg.seed,
    onProgress: (progress) => reply({ type: 'progress', progress }),
  });
  reply({ type: 'done', result });
};

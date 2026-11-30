// 日時を画面やファイル名に出す形にする。

const pad2 = (n: number) => String(n).padStart(2, '0');

/** ファイル名に付ける日付（例: 20261130）。 */
export const dateStamp = (d = new Date()) => `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;

/** 短い日時（例: 11/30 9:05）。 */
export const shortDateTime = (d = new Date()) => `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${pad2(d.getMinutes())}`;

/** 時刻（例: 9:05）。 */
export const clockTime = (d: Date) => `${d.getHours()}:${pad2(d.getMinutes())}`;

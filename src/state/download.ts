// 作ったファイルを、ブラウザのダウンロードとして保存させる。

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // クリック直後に消すとダウンロードが始まらないブラウザがあるので、少し待ってから片付ける
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

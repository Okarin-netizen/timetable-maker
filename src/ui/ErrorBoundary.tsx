// 画面の途中で思わぬ誤りが起きたときに、真っ白にせず、データを退避して立て直す手段を出す。
import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { clearLocal, downloadRawLocal } from '../state/storage';

interface State {
  error?: Error;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = {};

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }

  private startOver = () => {
    if (!confirm('ブラウザ内に保存してあるデータを消して、空の状態から始めます。先に「データをファイルに退避する」で保存しておくことをすすめます。続けますか。')) return;
    clearLocal();
    location.reload();
  };

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <main className="crash card">
        <h1>画面を表示できませんでした</h1>
        <p>思わぬ誤りが起きました。もう一度開き直すと直ることがあります。直らないときは、データをファイルに退避してから、空の状態で始め、退避したファイル（または前に保存したファイル）を開き直してください。</p>
        <p className="hint">誤りの内容：{error.message}</p>
        <div className="btn-row">
          <button type="button" className="primary" onClick={() => location.reload()}>
            開き直す
          </button>
          <button type="button" onClick={() => downloadRawLocal() || alert('ブラウザ内に保存してあるデータはありません。')}>
            データをファイルに退避する
          </button>
          <button type="button" onClick={this.startOver}>
            空の状態で始める
          </button>
        </div>
      </main>
    );
  }
}

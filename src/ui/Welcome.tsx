/** データが空のときに最初に出す案内。どこから始めるかを3つだけ選んでもらう。 */
export function Welcome({ onSample, onNew, onOpen }: { onSample: () => void; onNew: () => void; onOpen: () => void }) {
  return (
    <section className="welcome" aria-label="はじめに">
      <h2>はじめに、どれから始めますか</h2>
      <div className="welcome-choices">
        <button type="button" className="welcome-choice" onClick={onSample}>
          <strong>サンプルで試す</strong>
          <span>14クラス・教員30名の例を読み込みます。入力済みなので、「七 自動作成」ですぐに時間割を作ってみられます。</span>
        </button>
        <button type="button" className="welcome-choice" onClick={onNew}>
          <strong>新しく作る</strong>
          <span>この画面（基本設定）から、左の目次の番号（一、二、三…）の順に入力していきます。</span>
        </button>
        <button type="button" className="welcome-choice" onClick={onOpen}>
          <strong>保存したファイルを開く</strong>
          <span>前に「ファイルに保存」したファイル（.json）を開いて続きから作ります。</span>
        </button>
      </div>
    </section>
  );
}

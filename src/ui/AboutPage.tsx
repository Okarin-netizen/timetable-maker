import { APP_NAME, CHANGELOG, COPYRIGHT, LICENSE_NAME, LICENSE_TEXT, THIRD_PARTY, VERSION } from '../about';

/** バージョン、更新履歴、ライセンス。 */
export function AboutPage() {
  return (
    <div className="tab-body narrow about">
      <section className="card">
        <h2>
          {APP_NAME}
          {'\u3000'}ver {VERSION}
        </h2>
        <p>学校の時間割を、ブラウザだけで作るアプリです。入力したデータはこのパソコンのブラウザの中だけに保存され、外部には送られません。</p>
        <p className="hint">
          {LICENSE_NAME} で公開しています。{COPYRIGHT}
        </p>
      </section>

      <section className="card">
        <h2>データの置き場所と扱い</h2>
        <dl className="about-dl">
          <dt>データの置き場所</dt>
          <dd>
            入力したデータは、このパソコンの、このブラウザ（Edge や Chrome）の中に自動で保存されます。別のパソコンや別のブラウザでは見えません。ブラウザの「閲覧データの削除」をしたり、InPrivate・シークレットの窓で使ったりすると消えることがあります。
          </dd>
          <dt>バックアップ</dt>
          <dd>
            左下の「ファイルに保存」で、データを1つのファイル（.json）にできます。校務用のフォルダなど決まった場所に置いてください。左下に、最後にファイルへ保存した日時が出ます。作った時間割の案も、このファイルに一緒に入ります。
          </dd>
          <dt>保存ファイルの扱い</dt>
          <dd>
            保存ファイルと書き出した Excel には、教員の氏名・担当・勤務時間が入ります。学校の個人情報の決まりに従い、私物の USB メモリやメールなどで外へ持ち出さないでください。
          </dd>
          <dt>新しい版への差し替え</dt>
          <dd>
            <ol>
              <li>今の版で「ファイルに保存」します。</li>
              <li>新しい版の HTML ファイルを開きます（インストールは要りません）。同じパソコンの同じブラウザなら、たいていはそのまま続きが出ます。</li>
              <li>続きが出ないときは、「ファイルを開く」で 1. のファイルを開きます。</li>
            </ol>
            古い版で保存したファイルは、新しい版で開けます。新しい版で保存したファイルを古い版で開くと、あとから増えた設定（できれば空けたいコマなど）は使われません。
          </dd>
        </dl>
      </section>

      <section className="card">
        <h2>更新履歴</h2>
        <ol className="changelog">
          {CHANGELOG.map((r) => (
            <li key={r.version}>
              <h3>
                <span className="cl-ver">ver {r.version}</span>
                <span className="cl-title">{r.title}</span>
                <time className="cl-date" dateTime={r.date}>
                  {r.date.replace(/-/g, '/')}
                </time>
              </h3>
              <ul>
                {r.items.map((it) => (
                  <li key={it}>{it}</li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </section>

      <section className="card">
        <h2>ライセンス</h2>
        <pre className="license-text">{LICENSE_TEXT}</pre>
        <h3 className="about-sub">使っている部品</h3>
        <p className="hint">このアプリには、次の部品が組み込まれています。どれも {LICENSE_NAME} で、許諾の文面は上と同じです（著作権の表示だけが異なります）。</p>
        <table className="grid-table compact">
          <thead>
            <tr>
              <th>名前</th>
              <th>バージョン</th>
              <th>ライセンス</th>
              <th>著作権</th>
            </tr>
          </thead>
          <tbody>
            {THIRD_PARTY.map((p) => (
              <tr key={p.name}>
                <td>{p.name}</td>
                <td>{p.version}</td>
                <td>{p.license}</td>
                <td>{p.copyright}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="hint">表示に使う BIZ UDPゴシックは、パソコンに入っているものを使い、アプリには含めていません。</p>
      </section>
    </div>
  );
}

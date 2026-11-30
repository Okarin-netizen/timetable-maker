import { APP_NAME, CHANGELOG, COPYRIGHT, LICENSE_NAME, LICENSE_TEXT, THIRD_PARTY, VERSION } from '../about';

/** バージョン、更新履歴、ライセンス。 */
export function AboutPage() {
  return (
    <div className="tab-body narrow about">
      <section className="card">
        <h2>
          {APP_NAME}　ver {VERSION}
        </h2>
        <p>学校の時間割を、ブラウザだけで作るアプリです。入力したデータはこのパソコンのブラウザの中だけに保存され、外部には送られません。</p>
        <p className="hint">
          {LICENSE_NAME} で公開しています。{COPYRIGHT}
        </p>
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

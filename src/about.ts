// バージョン、更新履歴、ライセンスの情報。「このアプリについて」の画面と CHANGELOG.md に同じ内容を載せる。
// 更新するときは、ここと CHANGELOG.md と package.json の version をそろえる。

export const APP_NAME = '時間割づくり';
export const VERSION = __APP_VERSION__;

export interface Release {
  version: string;
  date: string;
  title: string;
  items: string[];
}

export const CHANGELOG: Release[] = [
  {
    version: '0.8.1',
    date: '2026-12-03',
    title: 'チェックボックスの一覧などのはみ出しを直す',
    items: [
      '教員・授業・会議の画面で、教科・クラス・教員を選ぶ一覧（チェックボックスの一覧）が、表の枠に切られたり画面の外にはみ出したりしていたのを直した。一覧は画面の中に収まる大きさで開き、下に場所がないときは上に開く。Esc で閉じる',
      '見出しの「？」の説明も、画面の端で切れずに開くようにした',
      '教員・クラス・授業・会議・基本設定の表が画面の幅に入りきらないとき、表の右側が切れて見えなかったのを直した。入りきらないときだけ、表を横に送って見られる',
      '教員の「勤務」を開いたときのコマの表とボタンが、表の幅に引っぱられて画面の外に出ていたのを直した。見えている幅の中で折り返す',
      '狭い画面（タブレットの縦向きやスマートフォン）で、授業の画面がクラス一覧と表の2列のまま押しつぶされていたのを1列にした。条件の「教科を入れない時限」のボタン、基本設定の枠、上の目次の件数も画面に収めた',
    ],
  },
  {
    version: '0.8.0',
    date: '2026-11-30',
    title: '見た目を校内文書の形に作り直し',
    items: [
      '画面の見た目を、校内の文書（起案文書や学校だより）にそろえて作り直した。見出しは BIZ UDP明朝、本文は BIZ UDPゴシック、色は紺と朱が中心。灰色の地に白い角丸の枠を並べる作りや、黄色い立体ボタンをやめた',
      '左の手順の欄を「目次」にし、番号を漢数字にした。時間割ができているときは「済」、重なりがあるときは「要確認」と出す',
      '時間割の表で、教科の略称を小さな札（枠つき）にした。色がなくても教科と分かる。固定したコマは札を塗りつぶして示す（会議は右上の朱の三角）',
      '時間割の画面の右上に、決裁欄にならった欄を付けた。作成日、点検（重なりの数）、固定したコマの数を判子で示す',
      '全体表とクラス一覧で、どのコマも同じ大きさにそろえた。入りきらない名前は「…」で切り、コマに重ねると全文が出る',
      '印刷（A3横1枚の全体表）の中身と大きさはこれまでと同じ',
    ],
  },
  {
    version: '0.7.1',
    date: '2026-11-30',
    title: '不具合の修正とプログラムの整理',
    items: [
      '勤務する曜日が少ない教員の授業などで、自動作成では「できました」と出るのに、時間割の画面では「同じ教科が2回」の赤枠が出ることがあったのを直した。「同じ日に2回」の判断を、自動作成・点検・手直しでそろえた',
      '会議が同じ日に2回入ったときや、勤務時間外にしか置けない授業が残ったときに、「重なりが0か所残りました」や「できました」と出ていたのを直した',
      '基本設定で曜日を消すと、勤務時間外・できれば空けたいコマ・固定したコマ・時間割が1日ずつずれていたのを直した',
      '自動作成が途中で止まったとき、「作成中」のまま動かなくならず、止まったことを知らせるようにした',
      '週の回数などの数の欄に小数を入れられたのを、整数にそろえるようにした。Excel からの貼り付けで週の回数が小数の行は取り込まず、理由を出す',
      '作成前の点検で、同じ名前の教員やクラスがいると、別の人の固定コマを重なりとして出していたのを直した',
      'プログラムを読みやすく整理した（同じ処理を1か所にまとめ、説明を足した）。画面の見た目と使い方は変わらない',
    ],
  },
  {
    version: '0.7.0',
    date: '2026-11-30',
    title: '使いやすさの改善（優先度：低）',
    items: [
      '全体表・クラス一覧に曜日のボタンを付け、押すとその曜日の列へ移る。教員の画面に、氏名・教科・学年団で探す欄を付けた',
      '基本設定の画面に「ほかのデータを取り込む」を追加。分担して入力して保存したファイルを、今のデータに合わせられる（同じ教員・クラス・授業は二重にしない）',
      '前年度などに保存したファイルの時間割を、同じ教科・クラスの授業に当てはめて下敷きにできる。ほかのソフトや Excel の時間割（クラスを行に、教科を曜日・時限の順に並べた表）も貼り付けて取り込める。取り込んだコマは固定され、残りは「残りだけを作り直す」で入る',
    ],
  },
  {
    version: '0.6.0',
    date: '2026-11-30',
    title: '使いやすさの改善（優先度：中）',
    items: [
      '時間割の案：作った時間割を「案」として残し、重なりと守れなかった条件の数を並べて比べ、切り替えられる。作り直す前の時間割は自動で案として残るので、作り直しも元に戻せる',
      '表の見出しに「？」を付け、押すと言葉の説明が出る。授業がまだないときは、自動作成の画面に次にすること（教員→クラス→授業）を出す',
      '「使い方（操作の手引き）」の画面を追加（印刷できる）。「このアプリについて」に、データの置き場所、バックアップ、保存ファイルの扱い、新しい版への差し替え手順を書いた',
      'Excelから貼り付け：「保体」「技家」などの略し方を今ある教科に結び付け、学年団の「3年」「第３学年」を今ある「3学年」にそろえる。教員の「勤務する曜日」（月〜木など）の列を読む',
      'できれば守る条件に「教員のできれば空けたいコマ」（教員の勤務の表で△を付ける）と「教科を入れない時限」（例：6時限目に保健体育を入れない）を追加',
    ],
  },
  {
    version: '0.5.0',
    date: '2026-11-30',
    title: '使いやすさの改善（優先度：高）',
    items: [
      'はじめて開いたときに「サンプルで試す／新しく作る／保存したファイルを開く」を選べる案内を出す。サンプルを開く欄と「新しく作る（データを空にする）」を分けた',
      '最後にファイルへ保存した日時と、その後の変更の有無を左下に出す。保存していない・3日以上たったときは保存をすすめる。ファイルを開くとき、学校名・教員数などを確かめてから置き換える',
      '守れなかった条件の一覧で、行を押すと時間割のそのコマを枠で示す。重要度の高い条件から並べ、件数の多い条件は畳んでおく',
      'コマを選んで「玉突きの候補を探す」を押すと、そのままでは重なりができる先へ、ほかのコマを順に動かして置く手順を示し、押すだけで動かせる',
      '授業の画面で、授業が少ないクラスのとき週の内訳の枠がはみ出してボタンに重なっていたのを直した',
    ],
  },
  {
    version: '0.4.1',
    date: '2026-11-30',
    title: 'バージョン・更新履歴・ライセンスの表示',
    items: ['「このアプリについて」の画面を追加。バージョン、更新履歴、ライセンス、使っている部品のライセンスを表示'],
  },
  {
    version: '0.4.0',
    date: '2026-11-30',
    title: '出力（第4段階）',
    items: [
      'Excel に書き出す（全体表・クラス一覧・教員別・クラス別の4シート。学年団と曜日の太線、A3横1枚の印刷設定）',
      'Excel から貼り付け（教員・クラス・授業の一覧を、コピーした表から取り込む）',
      '全体表とクラス一覧を A3横1枚に収めて印刷する（切り替え可）',
    ],
  },
  {
    version: '0.3.0',
    date: '2026-11-30',
    title: '手直し（第3段階）',
    items: [
      'コマをクリックまたはドラッグして動かす・入れ替える。動かせる先を色で表示',
      '手で動かしたコマを固定し、固定したコマを残して残りだけを作り直す',
      '元に戻す・やり直す（Ctrl+Z／Ctrl+Y）',
    ],
  },
  {
    version: '0.2.0',
    date: '2026-11-30',
    title: '条件の拡充（第2段階）',
    items: [
      '特別教室（同じ時限に使える数）と、2時間続きの授業',
      'できれば守る条件（教員の1日の授業数、連続授業、週の中で散らす、教科の午前・午後）と重要度',
      '守れなかった条件の一覧。交流授業の例をサンプルに追加',
    ],
  },
  {
    version: '0.1.0',
    date: '2026-11-30',
    title: '最小版（第1段階）',
    items: [
      '基本設定・教員・クラス・授業・会議の入力と、作成前の点検',
      '必ず守る条件を満たす時間割の自動作成（40クラス・教員80名）',
      '全体表・クラス一覧・教員別・クラス別の表示と印刷。ブラウザ内への自動保存とファイルへの保存',
    ],
  },
];

export const LICENSE_NAME = 'MIT License';
export const COPYRIGHT = 'Copyright (c) 2026 技術科　岡田';
export const LICENSE_TEXT = `${LICENSE_NAME}

${COPYRIGHT}

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;

/** アプリの中に組み込んでいる部品。 */
export const THIRD_PARTY = [
  { name: 'React', version: '18.3.1', license: 'MIT License', copyright: 'Copyright (c) Facebook, Inc. and its affiliates.' },
  { name: 'React DOM', version: '18.3.1', license: 'MIT License', copyright: 'Copyright (c) Facebook, Inc. and its affiliates.' },
  { name: 'scheduler', version: '0.23.2', license: 'MIT License', copyright: 'Copyright (c) Facebook, Inc. and its affiliates.' },
];

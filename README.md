# AsciiDoc Preview Light 2026 Style

VS Code の AsciiDoc Preview（[Asciidoctor VS Code](https://marketplace.visualstudio.com/items?itemName=asciidoctor.asciidoctor-vscode)）に、VS Code 組み込みテーマ「2026 Light」の配色を適用する CSS 中心の拡張です。VS Code のテーマが Dark でも、AsciiDoc Preview だけをライト配色に固定します。

[vscode-markdown-preview-style](https://github.com/hironei/vscode-markdown-preview-style) と同じ配色を使います。

- レンダリングは Asciidoctor VS Code に任せます。独自のレンダラや常駐プロセスは持ちません。起動時に軽量な互換処理（`extension.js`）が動き、コマンドを 2 つ提供します（後述）。
- `contributes["asciidoc.previewStyles"]` で `style.css` を登録します。Asciidoctor VS Code 4.3.0 ではこの登録だけでは反映されないため、既定（`workaround` モード）では、ユーザー設定の `asciidoc.preview.style` に生成した CSS を指定します（「仕組み」を参照）。ワークスペース設定と `asciidoc.preview.additionalStyles` は書き換えません。
- Markdown プレビュー、エディタ、他の Webview には影響しません。

## 前提

| 項目 | 内容 |
| --- | --- |
| VS Code | 1.97 以降（Asciidoctor VS Code 4.2 以降の要求に合わせています） |
| Asciidoctor VS Code | `asciidoctor.asciidoctor-vscode`（拡張の依存関係に指定済み） |

`extensionDependencies` に Asciidoctor VS Code を指定しているため、Marketplace に接続できる環境では、この拡張の導入時に Asciidoctor VS Code も自動で導入されます。自動導入されない場合（オフラインなど）は、先に手動で導入してください。

```text
code --install-extension asciidoctor.asciidoctor-vscode
```

`style.css` は CSS ネスティング（`& ...`）を使います。VS Code 1.97 以降に含まれる Chromium で利用できます。

## ビルドとインストール

Node.js（`npx` を含む）と、PATH 上の `code` コマンドが必要です。

```text
publish.bat
```

`artifact/` に次を生成します。`publish.bat` は `artifact/.staging/` で生成・検証してから `artifact/` の成果物を差し替えます。Git 操作や GitHub への公開は行いません。`publish.bat clean` は `artifact/.staging/` だけを削除し、最新の VSIX と `install.cmd` は保持します。

```text
artifact/
├── vscode-asciidoc-preview-style-vX.Y.Z.vsix
└── install.cmd
```

`artifact/install.cmd` を実行すると、同じフォルダの VSIX を `code --install-extension <file> --force` で導入・更新します。完了後、VS Code のウィンドウを再読み込みしてください。

`install.cmd` は次の場合にエラーメッセージを表示し、終了コード 1 で終了します。

- 同じフォルダに VSIX が 0 件、または 2 件以上ある
- `code` コマンドが PATH にない
- VSIX のインストールに失敗した

`publish.bat` は、`node` / `npx` が見つからない場合、`package.json` を読めない場合、VSIX の生成に失敗した場合に、エラーメッセージを表示して非 0 で終了します。

## 仕組み

Asciidoctor VS Code 4.3.0 では、拡張が `asciidoc.previewStyles` で提供する CSS の置き場所（拡張のディレクトリ）が Webview の読み取り許可ルートに含まれず、CSS が読み込まれません。`asciidoc.preview.additionalStyles` に `C:/...` 形式の絶対パスを書いても絶対パスと判定されません。一方、`asciidoc.preview.style` にバックスラッシュ区切りの絶対パスを指定すると、そのフォルダが許可ルートに加わり反映されます。ただし `asciidoc.preview.style` は標準 CSS を**置き換える**ため、単に指定すると標準スタイルが失われます。

そのため `workaround` モードでは、起動時（および設定や拡張の変更時）に次を行います。

1. Asciidoctor VS Code の標準 CSS を、有効な `asciidoc.preview.defaultStyle` に対応する順で連結し、続けてこの拡張の `style.css` を連結して、拡張のグローバル保存領域に `asciidoc-preview-light-2026.css` として書き出します（内容が同じなら書き直しません）。`defaultStyle` が空の場合は `asciidoc.preview.useEditorStyle`（true または未設定は `vscode`、false は `asciidoctor`）で決めます。`vscode` 以外で CSS がフォント（`./fonts/...`）を参照する場合は、フォントも同じ場所にコピーします。
2. ユーザー（Global）設定の `asciidoc.preview.style` に、その CSS の絶対パスを設定します。パスは VS Code が与える保存先から動的に決めます。

標準 CSS を読み込めない場合は、設定を変更せずエラーを通知し、出力チャンネル「AsciiDoc Preview Light 2026」に記録します。

生成 CSS には `style.css` が含まれますが、`contributes["asciidoc.previewStyles"]` の登録も残しています。上流の修正後に `native` モードへ戻したときの登録を保つためです。両方が読み込まれても同じルールが重複するだけで、見た目に影響しません。

## 設定と所有権のポリシー

所有の判定に永続的な記録は使いません。ユーザー設定 `asciidoc.preview.style` の**現在の値が、生成 CSS の絶対パスと一致しているときだけ**、この拡張が設定した値として扱います。それ以外の値（空文字 `""` を含む）は利用者の値であり、競合時は常に利用者の設定を優先します。拡張が保存する状態は、「自動適用の判定を済ませた」ことを示す 1 つのフラグと、通知済みの印だけです。

| 状況 | 動作 |
| --- | --- |
| ユーザー設定が未設定（`undefined`）で、フラグがなく、`workaround` モード、ワークスペース値なし | 先にフラグを保存してから、生成 CSS のパスを設定する（自動で設定するのはこのときだけ） |
| ユーザー設定が生成 CSS のパスと一致 | 生成 CSS を再生成する（拡張・Asciidoctor VS Code の更新、`defaultStyle` の変更に追随） |
| ユーザー設定が別の値（空文字 `""` を含む） | 一切変更しない。フラグを保存し、1 回だけ通知する（利用者の値が優先され、Light 2026 は適用されない） |
| ワークスペースまたはワークスペースフォルダに空でない `asciidoc.preview.style` がある | 自動では設定しない（フラグも保存しない）。その階層の値が優先される旨を出力チャンネルに記録し、通知は 1 回だけ行う |
| 判定後に、利用者が値を削除した（未設定に戻した）、または別の値に変更した | 書き戻さない。再適用は `Apply` コマンドの明示操作だけ |

設定の書込みに失敗した場合も、先にフラグを保存しているため、利用者の値は壊れません。エラーを通知するので、`Apply` で再試行してください（自動では再試行しません）。

生成 CSS は、ユーザー（Global）設定の `asciidoc.preview.defaultStyle` / `asciidoc.preview.useEditorStyle` に基づく単一のファイルです。ワークスペースやフォルダ単位でこれらを変えても、生成 CSS には反映されません（ウィンドウごとに内容が変わって、同じファイルを上書きし合うことを避けるためです）。

| 設定 | 内容 |
| --- | --- |
| `asciidocPreviewLight2026.mode` | `workaround`（既定）または `native`（Global 設定） |

`native` にすると互換処理を解除し、この拡張の `asciidoc.previewStyles` の提供だけに任せます。`asciidoc.preview.style` の現在の値が生成 CSS のパスと一致している場合だけ、設定を解除して生成 CSS を削除します（一致しなければ何もしません）。上流が修正された Asciidoctor VS Code では `native` に切り替えてください。`native` への切り替えや `Restore` は、判定済みを示すフラグを消しません。そのため、すでにフラグが保存されている環境（一度でも自動適用の判定を済ませた環境）で `workaround` に戻しても、自動では設定されず、`Apply` の実行が必要です。フラグが未設定の環境（たとえば、判定時にすでにワークスペースの値があって判定を保留していた場合、または `native` のまま一度も `workaround` で判定されていない場合）で `workaround` に戻すと、Global 値が未設定であれば、次の起動や設定変更時に自動で設定されることがあります。

なお、初回の判定でフラグを保存している間にワークスペースの値（または利用者の値）が現れた場合は、設定を書き込む直前の再判定で書込みを取りやめますが、フラグは保存されたまま残ります。この場合、その値がなくなって Global 値が未設定になっても自動では設定されず、`Apply` の実行が必要です（ワークスペースの値は通知を 1 回だけ行います）。

## コマンド

| コマンド | 内容 |
| --- | --- |
| `AsciiDoc Preview Light 2026: Apply`（`asciidocPreviewLight2026.apply`） | `asciidoc.preview.style` が未設定、または生成 CSS のパスのときに、生成 CSS を作り直して設定する。空文字 `""` を含む利用者の値は変更せず、「手動で値を削除してから `Apply` を実行する」ことを案内する（`native` モードでは何もせず通知する） |
| `AsciiDoc Preview Light 2026: Restore`（`asciidocPreviewLight2026.restore`） | 現在の値が生成 CSS のパスのとき、先に `mode` を `native` にし（失敗したら中断して状態を保持する）、値を読み直して、まだ一致していれば設定を解除し、生成 CSS を削除する。解除前に値が変わっていれば何もしない。生成 CSS の削除に失敗しても、設定は解除済みなので影響はない。現在の値が生成 CSS のパスでなければ何もせず、状況を通知する。`Restore` は途中で失敗しても再実行できる |

## 無効化・アンインストール時の注意

拡張を**無効化**した場合も、ユーザー設定の `asciidoc.preview.style` は残ります。残っているかどうかは、設定 UI または `settings.json` で `asciidoc.preview.style` が生成 CSS（`asciidoc-preview-light-2026.css`）を指しているかで確認できます。復元するには、無効化・アンインストールの前に `Restore` コマンドを実行するか、設定から**値が生成 CSS の絶対パス全体と一致する場合に限って**削除してください。ファイル名（`asciidoc-preview-light-2026.css`）が同じだけでは判断しないでください（利用者が別の場所に置いた同名のファイルを指す値は、利用者自身の値です）。

拡張を**アンインストール**した場合も、ユーザー設定の `asciidoc.preview.style` は生成 CSS を指したまま残ります。グローバル保存領域の生成 CSS は通常残るため表示は続きますが、この拡張の更新（`style.css` や標準 CSS の変更への追随）は止まります。アンインストール前に `Restore` コマンドを実行するか、設定 `asciidoc.preview.style` を手動で削除してください。手動で削除するのは、値が**生成 CSS の絶対パス全体と一致する場合に限ります**（ファイル名が同じだけでは判断せず、一致しない値は利用者自身の値なので削除しないでください）。どちらでも元の状態に戻せます。

## 配色

| 要素 | 色 |
| --- | --- |
| 背景 | `#ffffff` |
| 本文 | `#202020` |
| リンク | `#0069cc` |
| コード / 引用の背景 | `#eaeaea` |
| 引用の枠 | `#c8c8cc` |
| 一般の境界線 | `#e2e2e5` |
| 区切り線 | `#eeeeee` |
| 表ヘッダ背景 | `#fafafd` |
| 選択色 | `#0069cc40` |

色は固定値で定義しています。`--vscode-*` テーマ変数には依存しないため、テーマを切り替えても変わりません。

## 標準スタイルとの優先順位

Asciidoctor VS Code は、拡張が提供するスタイルを標準スタイル（`asciidoctor-editor.css` など）より**先に**読み込みます。同じ詳細度では標準スタイルが勝つため、`style.css` の各ルールは `:not(#l26)` を付けて、基底のスコープとして ID 1 つ分の詳細度を加えています（セレクタによっては、`#toc` のように ID を含むため、最終的な詳細度は ID 2 つ分になります）。`!important` は、標準スタイルが `!important` で色を指定しているコールアウト番号の文字色（`.conum`）にだけ使っています。

- 文書の `stylesheet` / `stylesdir` 属性が使われるのは、有効な `asciidoc.preview.style`（ユーザー・ワークスペース・フォルダの各設定を解決した値）が**空のとき**だけです。`native` モードでも、利用者またはワークスペースの `asciidoc.preview.style` が残っていれば、文書属性は読み込まれません。`native` モード（`asciidoc.previewStyles` 経由で `style.css` を提供する場合）で `asciidoc.preview.style` が空なら、`asciidoc.preview.additionalStyles` と文書の `stylesheet` 属性で指定したスタイルは `style.css` の**後**に読み込まれます。ただし `style.css` は ID 1 つ分の詳細度を持つため、通常のクラスセレクタで指定した色は `style.css` が優先されます。これらで色を変えたい場合は、対象の ID を含むセレクタ（ID 2 つ分以上）にして詳細度を上げるか、`!important` を使ってください（仕様上の限界です）。この拡張は、指定されたスタイルの読み込み自体を無効化・変更しません。
- `workaround` モードで互換パスが有効なとき（互換処理が `asciidoc.preview.style` を設定しているとき）は、上流が文書の `stylesheet` / `stylesdir` 属性を無視します（文書固有の CSS は読み込まれません）。`asciidoc.preview.additionalStyles` は従来どおり追加で読み込まれ、生成 CSS の後に並びます。文書固有の CSS を優先したい場合は、上流が修正された Asciidoctor VS Code で `asciidocPreviewLight2026.mode` を `native` にする（`asciidoc.preview.style` が空であることが前提です）か、その CSS を `asciidoc.preview.additionalStyles` に設定してください（4.3.0 では、絶対パスの形式によっては読み込まれない場合があります。未確認です）。
- `asciidoc.preview.defaultStyle` が `vscode`（既定）以外（`asciidoctor`、`antora`、`github`）の場合も、背景・本文・リンク・コード・表・引用・注記などの主な色は `style.css` で固定します。ただし、標準スタイルの見た目を前提にした細部の調整は、`vscode`（既定）で確認しています。

## 確認手順

任意の `.adoc` ファイルを開き、プレビュー（`Ctrl+K V` または `AsciiDoc: Open Preview to the Side`）を開きます。

1. VS Code の配色テーマを Light と Dark に切り替えても、背景が白、本文が `#202020` のままであることを確認します。
2. フォルダを開かずに `.adoc` ファイルを開いた場合と、複数のワークスペースで、同じ配色であることを確認します。
3. 見出し、リンク、インラインコード、ソース / リテラルブロック、リスト、表（見出し・罫線・縞表示）、引用、サイドバー、Example ブロック、NOTE / TIP / IMPORTANT / WARNING / CAUTION、画像、目次（`:toc:`）が崩れずに表示されることを確認します。
4. 文書を編集してプレビューが自動更新されること、エディタとプレビューのスクロールが同期すること、目次リンクの見出しジャンプ、`include::` が動作することを確認します。
5. Markdown のプレビューやエディタの表示色が変わらないことを確認します。
6. ユーザー設定の `asciidoc.preview.style` が生成 CSS（グローバル保存領域内の `asciidoc-preview-light-2026.css`）を指していること、`asciidoc.preview.additionalStyles` とワークスペース設定が変わっていないことを確認します。
7. 利用者が `asciidoc.preview.style` に別の値を設定した場合は、再起動しても戻されないことを確認します。
8. `Restore` コマンドで設定が解除され、生成 CSS が削除されることを確認します。

実機（VS Code と Asciidoctor VS Code 4.3.0）での上記の確認は、まだ実施していません（未確認）。

## Mermaid / SVG と図の可読性

- この拡張が固定するのは、図の**外側**（`.mermaid`、`.imageblock` 内の SVG など）の背景色だけです。図の内部（ノード、線、矢印、文字）の配色は書き換えません。
- Asciidoctor VS Code は、`vscode`（既定）または `github` の標準プレビュースタイルを使っていて、VS Code が Dark テーマ（または高コントラスト）のとき、Mermaid を **dark テーマ**で描画します。この拡張はライト背景を固定するため、この組み合わせでは、線・矢印・ノード外の文字が明るい色になり、白背景で読みにくくなる場合があります。CSS だけでは Mermaid の内部配色を変えられないため、この拡張では解決できません。
- 回避策として、Dark テーマで Mermaid を使う場合は、`asciidoc.preview.defaultStyle` を `asciidoctor` または `antora` に設定してください。これらは VS Code のテーマに追従せず、Mermaid を default（ライト）テーマで描画します。この `defaultStyle` はユーザーが手動で設定するもので、この拡張は変更しません（変更すると、生成 CSS は新しい `defaultStyle` に追随します）。
- Light テーマでは、Mermaid は default テーマで描画されるため、追加の対応は不要です。
- 画像として埋め込む SVG に透明背景のものがある場合も、外側の背景は白に固定されます。

## 既知の制限

- 配色の対象は AsciiDoc Preview のみです。HTML / PDF エクスポートには適用されません。
- 高コントラストテーマでも配色はライトに固定されます。文字のコントラストは確認しますが、高コントラスト向けのアクセシビリティ対応は含みません。
- 色と読みやすさの調整のみを行います。レイアウト、印刷、スクロール同期、目次リンクなどの振る舞いは変更しません。
- Antora ドキュメントの自動判別によるスタイルの切り替えには、生成 CSS が追随しません。生成 CSS は、設定上の `defaultStyle` に対応する 1 つの組み合わせだけを含みます。
- リモート環境（SSH、WSL、Dev Containers など）での動作は未確認です。
- `asciidoc.preview.style` は resource スコープの設定です。ワークスペースまたはワークスペースフォルダの値があると、そちらが優先されます。
- VS Code の設定 API は条件付きの書込みができません。解除（`Restore`、`native` への切り替え）は、直前に `asciidoc.preview.style` を読み直して生成 CSS のパスと一致する場合だけ行い、自動設定と `Apply` の書込みは、直前に値とモードを読み直して未設定かつ `workaround` の場合だけ行います。しかし、いずれも読み直しから書込みまでのごく短い間に利用者や別のウィンドウが値を書くと、解除では利用者の値を解除してしまい、自動設定・`Apply` では利用者の値を上書きしてしまう可能性が残ります。
- `asciidoc.preview.style` を利用者が削除（未設定に戻す）した後は、自動では設定しません。再適用するには `Apply` を実行してください。空文字 `""` と `null` は利用者の値として扱い（未設定として扱うのは `undefined` だけです）、`Apply` でも変更しません。設定の書込み直前には、`asciidoc.preview.style` とモードを読み直して、未設定かつ `workaround` のときだけ書き込みます。手動で削除してから `Apply` を実行してください。
- Asciidoctor VS Code の将来のバージョンで DOM やスタイルが変わった場合、見た目が崩れる可能性があります。

## 開発メモ

互換処理は Asciidoctor VS Code 4.3.0 の挙動に基づきます。CSS の優先順位などの動作の基準は Asciidoctor VS Code 4.2.2（`getStyles()` は拡張が提供するスタイルを標準スタイルより先に挿入）と VS Code 1.97 です。実機の最小対応バージョンは、依存 API の実機検証に基づいて確定します。

## ライセンス

[Apache License 2.0](LICENSE)

配色の値は、VS Code 組み込みの「2026 Light」テーマ（`extensions/theme-defaults/themes/2026-light.json`）と、[vscode-markdown-preview-style](https://github.com/hironei/vscode-markdown-preview-style) の `style.css` の値を基準にしています。

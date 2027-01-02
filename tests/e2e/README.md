# e2e 検査(Playwright)

ブラウザ(chromium)でアプリを動かして確かめる検査です。お試しモード(`js/config.js` の Firebase を空にした作業コピー)で動かし、外部サービス(楽天・Open Food Facts など)には通信しません。

| ファイル | 内容 |
|---|---|
| `smoke.e2e.js` | 主要な流れの煙テスト(名前で追加・使った/なくなったと元に戻す・品のシート・検索・場所の絞り込み・間取り・バーコード番号入力・貼り付けの取り込み・買い物・最近消した品・設定・ページエラー0/404なし) |
| `dup-scan.e2e.js` | 二重に入れたときの注意(`lastAdd`。家族2人の想定・期間・設定・古い品・取り込み確認)と、読んだらすぐ追加(偽カメラ+ZXing。二重読み防止・重複の疑いだけフォーム・名前なしはフォーム・元に戻す・もう1つ・記憶・場所の指定・カメラを閉じない) |
| `family.e2e.js` | 家族共有(誘いのリンク・参加・家の切り替えで前の家の品が混ざらない・家族の変更で入力中の文字が消えない・元に戻すが家族の変更を消さない)。本物の Firebase には繋がず、ページ内の偽物に差し替える |
| `regress.e2e.js` | 直した不具合が戻っていないか(続けて操作しても変更が消えない・取り消しで数が増えない・家族の変更を消さない・調べている途中で閉じても入る・表記違いの二重登録 など)。`node tests/e2e/regress.e2e.js '8 '` のように名前の一部を渡すと、それだけ動く |
| `lib.js` | 共通部品(作業コピーの作成と配信・偽カメラの動画・外部通信の差し替え・数え上げ) |
| `mkbarcode.py` | EAN-13 のバーコード画像/動画(y4m)を作る(PIL と ffmpeg を使う) |

## 実行

Playwright は `require('playwright')` で使います(インストール済みの前提)。

```sh
node tests/e2e/smoke.e2e.js
node tests/e2e/dup-scan.e2e.js
node tests/e2e/family.e2e.js
node tests/e2e/regress.e2e.js
```

何も指定しなければ、`lib.js` が作業コピーを作って配信し、終わると止めます(下の手順と同じ)。全件パスなら終了コード0です。

### 作業コピーを自分で用意する場合

```sh
W=$(mktemp -d)
git ls-files -co --exclude-standard | while read f; do [ -f "$f" ] && mkdir -p "$W/$(dirname "$f")" && cp "$f" "$W/$f"; done
cat > "$W/js/config.js" <<'EOT'
export const firebaseConfig = { apiKey: "", authDomain: "", projectId: "", appId: "" }; export const googleClientId = ""; export const rakutenApi = { applicationId: "", accessKey: "" };
EOT
(cd "$W" && python3 -m http.server 8801 --bind 127.0.0.1 & echo $! > "$W/pid"; wait) &   # PID を記録
BASE=http://localhost:8801/index.html node tests/e2e/smoke.e2e.js
BASE=http://localhost:8801/index.html node tests/e2e/dup-scan.e2e.js
kill "$(cat "$W/pid")"    # pkill -f は自分のシェルを巻き込むので使わない
```

## しくみ(メモ)

- **家族2人の想定**: クラウドには繋がず、お試しモードのまま `window.__hsAsUser({uid, name})` で別の人になります(`localStorage['hs-test']==='1'` のときだけ定義される検査用の入口。ふだんは何も起きません)。
- **偽カメラ**: `--use-fake-device-for-media-stream --use-fake-ui-for-media-stream --use-file-for-fake-video-capture=動画.y4m`。動画は `mkbarcode.py video 出力.y4m "blank:1,4901234567894:5,blank:2"`(番号:秒 の並び。`blank` は何も映らない)。`BarcodeDetector` は消して ZXing の経路で読みます(ZXing は CDN から一度だけ取得して使い回します。`curl` が必要)。
- **undefined の見張り**: `JSON.stringify` に渡る品目に undefined の値が混ざっていないかを、ページ内で記録して確かめます。
- 日付は「いまから何日前」で作ります(固定の日付は使いません)。

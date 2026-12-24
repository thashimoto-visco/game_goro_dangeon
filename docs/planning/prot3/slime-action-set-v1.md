# ぬるりスライム アクションセット v1

作成日: 2026-08-25  
基準デザイン: Round 1 B案  
生成方式: 組み込み画像生成によるidentity-preserve編集 + 純緑背景 + Pythonクロマキー処理  
状態: 7コマ制作・ゲーム統合・ローカルブラウザーQA済み

## 1. 固定した同一性

- 横へ這う青緑の液体シルエット。
- 画面下へ正対する黒い楕円目と淡い瞳。
- 波打つ一本線の口。
- 濃い外輪郭と、大きな面で分けたセル影。
- 画面左の暖色ハイライトと画面右の青紫リムライト。
- 見下ろし3/4視点、床と接地影を含まない単独キャラクター。

ポーズ変更時も顔、色、視点、光源を反転させない。

## 2. フレーム構成

| Action | Frame | duration | 役割 |
|---|---|---:|---|
| `idle` | `idle` | 1 | 採用済みB案。手続き的な微小伸縮を重ねる |
| `move` | `moveSquash` | 90ms | 低く縮み、液体を集める |
| `move` | `moveStretch` | 90ms | 前へ伸びて滑る |
| `attack` | `attackWindup` | 50ms | 後方へ質量を溜め、目を細める |
| `attack` | `attackStrike` | 90ms | 前方へ体当たりを解放する |
| `hit` | `hit` | 1 | 輪郭を歪め、目を閉じる |
| `defeat` | `defeat` | 1 | 上方向の張力を失い、一枚の水たまりへ潰れる |

状態の優先順位は `hit > attack > move > idle` とする。`defeat` はHPが0になった直後、300msの撃破effectとして描画する。

## 3. 実装上の動き

- 敵移動は従来の瞬間座標更新を維持しつつ、描画座標だけを180msで補間する。
- `moveSquash` と `moveStretch` を補間時間へ同期し、移動終了後は即座に `idle` へ戻す。
- 攻撃2コマは既存の140msランジと同期し、攻撃方向はCanvas側の位置移動で表す。
- 被弾画像には既存のノックバックと点滅を重ねる。
- 撃破画像は専用effectへ保持し、既存の撃破粒子と同時にフェードアウトする。
- スライム以外の既存敵は単一画像を `idle` clipとして扱い、挙動を変えない。

## 4. 保存先

### グリーンバック原画

`assets/actors/monsters/slime/source/chroma/slime-<action>-green-v1.png`

### 透明PNGマスター

`assets/actors/monsters/slime/source/slime-<action>-canonical-v1.png`

### ゲーム用WebP

`assets/actors/monsters/slime/runtime/slime-<action>-v1.webp`

全runtimeは512 × 384の透明キャンバスへ正規化し、足元を下端基準に揃える。ゲーム内描画はカタログの46 × 40pxを維持する。

## 5. クロマキー設定

本体の青緑を保持するため、完全不透明画素はdespillしない。

```powershell
& $python tools/remove_chroma_key.py $input $output `
  --opaque-excess 80 --transparent-excess 200 `
  --despill 1 --despill-alpha-max 254 `
  --keep-largest-alpha-component --trim --padding 32 `
  --max-width 480 --max-height 340 `
  --canvas-width 512 --canvas-height 384
```

## 6. 生成プロンプトの差分

全生成でB案グリーンバック原画を「正確な同一性・描画基準」として指定し、次の差分だけを許可した。

- Move squash: 本体を低く横へ圧縮し、裾を内側へ集める。
- Move stretch: 本体を前方へ穏やかに伸ばし、後方を軽く引く。
- Attack wind-up: 質量を後方へ溜め、目を敵対的に細める。
- Attack strike: 広い先端で前方へ体当たりし、強い表情にする。
- Hit: 画面左を凹ませて右へ歪み、目を閉じる。
- Defeat: 一つながりの低い水たまりへ崩れ、閉じた目を沈める。

共通制約は、純緑 `#00FF00`、固定光源、完全な単体シルエット、床影なし、分離飛沫なし、文字・ロゴ・透かしなし。

## 7. QA

- フレーム一覧: `slime-action-set-v1-qa.html`
- `monster-system-tests.js` で全パス、clip順、duration参照を確認する。
- 実ゲームでは1Fスライムの待機、1マス移動、近接攻撃、被弾、撃破を確認する。

2026-08-25確認結果:

- 46 × 40px表示で待機時の目と口を識別できた。
- 移動前半のsquash、後半のstretch、180msの座標補間が連続して見えた。
- 140msの攻撃でwind-upとstrikeの両方を確認した。
- 被弾時の閉眼と輪郭変形、撃破時の低い水たまりを確認した。
- 吾郎、接地影、HPバー、撃破テキストとの重なりに致命的な破綻はなかった。
- ゲーム画面とQA一覧のコンソールerrorは0件だった。

再現用ローカルURL例:

`?debug=1&floor=1&monster=slime&side=right&adjacent=1`

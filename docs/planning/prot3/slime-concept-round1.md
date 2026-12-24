# ぬるりスライム コンセプト Round 1

作成日: 2026-08-25  
生成方式: 組み込み画像生成 + 純緑背景 + Pythonクロマキー処理  
状態: B案を正式採用し、アクションセットv1へ展開済み

## 共通要件

- 見下ろし3/4視点で画面下へ正対する。
- 小型でも消えない濃い輪郭を持つ。
- 横長で、既存Canvasのsquash-and-stretchが似合う。
- 半透明感は写実的透過ではなく、セル影と面ハイライトで表す。
- かわいさを残しつつ、目または口にわずかな不気味さを入れる。
- 画面左を暖色、画面右を青紫とする固定光源を吾郎と共有する。
- 純緑 `#00FF00` 背景とし、床、接地影、文字、分離した飛沫を描かない。

## 3案

### A — 親しみ重視

丸いドーム、大きな目、わずかに不自然な笑顔を持つ。現行SVGからの連続性が最も高く、46 × 40pxでも顔を読みやすい。一方で、液体モンスターとしての不定形さと不気味さは弱い。

### B — 液体感と不気味さの中間（採用）

横へ広がる非対称の裾、傾いた液滴状の頂点、凝視する小さな瞳、波打つ口を持つ。伸縮モーションへ自然に接続でき、序盤敵としての親しみやすさも残る。Round 1の正式採用案。

### C — 不気味さ重視

低く這う輪郭、左右非対称の目、無表情に近い口、暗い内部核を持つ。ダンジョン生物として強いが、46 × 40pxでは顔が暗部へ埋もれやすく、1Fの最弱敵としては重い。

## クロマキー設定

通常の吾郎用設定では青緑の本体までdespillされ、原画より青く変色した。緑系モンスターでは純緑に近い背景だけを抜き、不透明な本体色をdespill対象から外す。

```powershell
& $python tools/remove_chroma_key.py $input $output `
  --opaque-excess 80 --transparent-excess 200 `
  --despill 1 --despill-alpha-max 254 `
  --keep-largest-alpha-component
```

`--despill-alpha-max 254` により、完全不透明な青緑の本体色を保持し、半透明の輪郭だけ緑かぶりを抑える。

通常設定で青く変色した初期透過版は、誤採用を防ぐため `assets/actors/monsters/slime/concepts/round1/rejected/chroma-settings/` へ退避した。

## 比較素材

- QA: `slime-concept-round1-qa.html`
- A: `assets/actors/monsters/slime/concepts/round1/runtime/slime-concept-a-mascot-color-safe-v2.webp`
- B: `assets/actors/monsters/slime/concepts/round1/runtime/slime-concept-b-creeping-color-safe-v3.webp`
- C: `assets/actors/monsters/slime/concepts/round1/runtime/slime-concept-c-uncanny-color-safe-v2.webp`

グリーンバック原画とcanonical PNGも同じRound 1フォルダーに保存する。

## 採用後の展開

B案のシルエット、顔、画面固定光源をcanonicalとして固定し、待機・移動・攻撃・被弾・撃破の7コマへ展開した。詳細は `slime-action-set-v1.md` と `slime-action-set-v1-qa.html` を参照する。

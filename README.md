# Spiral Vinyl

**English** | **[日本語](#日本語)**

A minimalist, self-hosted vinyl music player built as a **mathematical UI experiment** — pairing a single-string Archimedes spiral disc, a Law-of-Cosines tonearm, and a Gaussian-curve album selector into a lightweight iOS Safari PWA served over Tailscale.

数理曲線（アルキメデス螺旋・ガウス分布・余弦定理）だけで構成した、ミニマルな自家用レコードプレイヤー（Tailscale 配信 × iOS Safari PWA 対応の実験プロジェクト）です。

<p align="center">
  <img src="docs/screenshots/spiral-deck.png" alt="Spiral Typo Turntable" width="280" />
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="docs/screenshots/gaussian-crate.png" alt="Gaussian Curve Album Selector" width="280" />
</p>

*(Screenshots rendered with synthetic sample tracks. / スクリーンショットは著作権フリーの合成サンプル音源で描画しています。)*

---

## English

No framework, no build step, no `pip` dependencies, no external runtime CDNs, and no separate transport button bar.

### Design Philosophy

- **Subtraction over chrome**: All traditional transport buttons (`Stop`, `Prev`, `Play/Pause`, `Next`, `Repeat`) are removed. Every action maps directly to the physical geometry of the turntable; only the current track title and in-track progress remain below.
- **Patent-free, purely mathematical form**: Instead of imitating commercial hardware or logos, both the disc and the album drawer are generated procedurally from elementary analytical curves (Archimedes spiral, Gaussian bell curve, Law of Cosines).
- **Tailscale-first & lightweight**: Single Python 3 standard-library server (`app.py`), local vendored Three.js (`r170`), HTTP `206 Partial Content` streaming, and per-album offline pinning via a Range-aware Service Worker for iOS Safari "Add to Home Screen".

### Direct Physical Manipulation

| Surface | Gesture | Action |
|---|---|---|
| **Center label** | Tap | Play / Pause |
| **Tonearm pivot** | Tap | Stop & park tonearm |
| **Spiral grooves** | Tap or drag radially | Drop stylus onto the track at that radius |
| **Right screen edge** | Touch & slide vertically | Open Gaussian Crate; release to switch LP (slide left to cancel) |
| **Track title** | Tap | Open full tracklist sheet |

### Mathematical Foundations

#### 1. Album Selector — Synchronized Gaussian Hill (`static/app.js`)

Rather than paginating albums or displaying thumbnail grids, all albums sit on a single vertical span $t \in [0, 1]$ along the right screen edge. As the thumb moves to normalized position $t_0$, a Gaussian bell curve with width $\sigma = 0.15$ drives the curve geometry, text offset, font size, and opacity simultaneously from one equation (with zero CSS transition lag):

$$g(t) = \exp\!\left(-\left(\frac{t - t_0}{\sigma}\right)^2\right)$$

$$d(t) = 14 + 30\,g(t)\;\text{px}, \qquad \text{fontSize}(t) = 9.5 + 11.5\,g(t)\;\text{px}, \qquad \alpha(t) = 0.38 + 0.55\,g(t)$$

#### 2. Spiral Typography & Secondary Spiral (`static/deck.js`)

Each album is drawn as **one continuous Archimedes spiral** from outer radius $R_{\text{out}}$ to inner radius $R_{\text{in}}$ ($u \in [0, 1]$), with total turns $T$ chosen for an $N$-track album as:

$$T = \max(2, N - 1) + \tau_{\text{sec}} + \tau_{\text{tail}} \qquad (\tau_{\text{sec}} = 0.72,\;\; \tau_{\text{tail}} = 0.55)$$

$$\Theta_{\max} = 2\pi T, \qquad \theta(u) = \theta_0 + u\,\Theta_{\max}, \qquad r(u) = R_{\text{out}} - (R_{\text{out}} - R_{\text{in}})\,u$$

Each track $i \in \{0, \dots, N-1\}$ is plotted **once** (no repetitive text fill) at parameter:

$$u_i = \frac{i}{N - 1} \cdot \frac{T - \tau_{\text{tail}}}{T}$$

Substituting $u_i$ into $\theta(u)$ reveals why the start dots align visually into a second, steeper spiral:

$$\theta(u_i) = \theta_0 + \underbrace{2\pi i}_{\text{full groove turn}} + \underbrace{2\pi\,\tau_{\text{sec}}\,\frac{i}{N - 1}}_{\text{0.72-turn secondary spiral}}$$

Each character of width $w$ advances along the spiral via first-order arc-length stepping:

$$\Delta\theta = \frac{w}{r}, \qquad \Delta r = -\,\Delta\theta \cdot \frac{R_{\text{out}} - R_{\text{in}}}{\Theta_{\max}}$$

Pitch-bounded clamping guarantees single-track releases ($N = 1, 2$) never clip outside the circular rim.

#### 3. Tonearm Stylus Alignment — Law of Cosines (`static/deck.js`)

Given disc center $(c_x, 0)$, tonearm pivot $(p_x, p_y)$, pivot-to-center distance $D = \sqrt{(p_x - c_x)^2 + p_y^2}$, and effective arm length $L$, the exact arm rotation angle $\phi(r)$ that lands the stylus on target groove radius $r$ is solved directly by the Law of Cosines:

$$\phi(r) = \arccos\!\left(\operatorname{clamp}\!\left(\frac{D^2 + L^2 - r^2}{2 D L},\,-1,\,1\right)\right) - \operatorname{atan2}(p_x - c_x,\; p_y)$$

### Quick Start

```bash
# Run locally (Python 3.9+ stdlib only)
python3 app.py --host 127.0.0.1 --port 8765 --music ~/Music

# Optional: expose privately over HTTPS via Tailscale Serve for iOS Safari PWA + offline pinning
tailscale serve --bg --https=8443 http://127.0.0.1:8765
```

1. Open `https://<your-host>.ts.net:8443/` in iOS Safari.
2. Tap **Share → Add to Home Screen**.
3. Open **Settings** (top-right) and tap **Pin LP Offline** to cache an album for offline playback (`206 Partial Content` range slicing in `static/sw.js`).

---

## 日本語

フレームワークなし・ビルド不要・`pip` 依存ゼロ・外部 CDN ゼロ。独立した停止／曲送り／再生ボタンをすべて削ぎ落とし、**プレイヤーの物理操作と数理曲線だけ**で音楽を聴く実験的 Web アプリです。

### コンセプトと設計思想

- **引き算の美学と直接操作**：画面下部の独立したトランスポートボタン列（停止・曲送り・再生・リピート）を廃止。再生・停止・選曲はすべてターンテーブル上の物理的な操作に対応させ、表示は「曲名」と「曲内進捗」だけに絞っています。
- **権利クリーンな数理造形**：特定の既存機器やロゴを模倣せず、盤面の螺旋・アルバム選択の曲線・トーンアームの角度制御まで、すべて初等的な解析曲線（アルキメデス螺旋・ガウス分布・余弦定理）から手続き的に生成しています。
- **Tailscale 前提の軽量構成**：サーバーは Python 3 標準ライブラリのみ（`app.py`）。Three.js（`r170`）をローカル同梱し、HTTP Range (`206 Partial Content`) 配信と、iOS Safari「ホーム画面に追加」（PWA）でのアルバム単位オフライン保存に対応しています。

### 操作方法

| 操作箇所 | ジェスチャー | 動作 |
|---|---|---|
| **中央ラベル（テラコッタ円）** | タップ | 再生 / 一時停止 |
| **トーンアームの回転軸（ピボット）** | タップ | 完全停止（針を収納） |
| **盤面の螺旋（溝）** | タップ / 半径方向にドラッグ | 針先をその半径の曲へ落として選曲・再生 |
| **画面右端** | 触れて上下にスライド | ガウス曲線 Crate を展開（離して LP 切替、左へ逃がしてキャンセル） |
| **曲名** | タップ | アルバム内トラック一覧シートを開く |

### UI の背後にある数式

#### 1. アルバム選択 — ガウス分布の丘（`static/app.js`）

ページ送りやジャケットサムネイル一覧を使わず、全アルバムを画面右端の縦帯 $t \in [0, 1]$ に 1 画面で一覧配置しています。指の現在位置 $t_0$ を頂点とする緩やかなガウス分布（幅 $\sigma = 0.15$）を 1 本計算し、**曲線の横位置・アルバム名の配置・フォントサイズ・不透明度**を毎フレーム同時同期させています（CSS トランジション遅延によるズレを排除）：

$$g(t) = \exp\!\left(-\left(\frac{t - t_0}{\sigma}\right)^2\right)$$

$$d(t) = 14 + 30\,g(t)\;\text{px}, \qquad \text{fontSize}(t) = 9.5 + 11.5\,g(t)\;\text{px}, \qquad \alpha(t) = 0.38 + 0.55\,g(t)$$

#### 2. 螺旋タイポグラフィと 2 つ目の急峻な螺旋（`static/deck.js`）

アルバム全 $N$ 曲に対し、総巻き数 $T$ の **1 本の連続したアルキメデス螺旋**（外周 $R_{\text{out}}$ → 内周 $R_{\text{in}}$）を引きます：

$$T = \max(2, N - 1) + \tau_{\text{sec}} + \tau_{\text{tail}} \qquad (\tau_{\text{sec}} = 0.72,\;\; \tau_{\text{tail}} = 0.55)$$

$$\Theta_{\max} = 2\pi T, \qquad \theta(u) = \theta_0 + u\,\Theta_{\max}, \qquad r(u) = R_{\text{out}} - (R_{\text{out}} - R_{\text{in}})\,u$$

各曲 $i \in \{0, \dots, N-1\}$ の曲名は繰り返さず **1 回だけ**、起点パラメータ $u_i = \dfrac{i}{N-1}\cdot\dfrac{T - \tau_{\text{tail}}}{T}$ に配置します。角度 $\theta(u_i)$ を展開すると：

$$\theta(u_i) = \theta_0 + \underbrace{2\pi i}_{\text{ちょうど1周ぶん}} + \underbrace{2\pi\,\tau_{\text{sec}}\,\frac{i}{N - 1}}_{\text{0.72周の2つ目の螺旋}}$$

整数周 $2\pi i$ が円上で同位相に戻るため、曲の起点ドットを目で追うと **外周から内周へちょうど 0.72 周で吸い込まれる急峻な 2 つ目の螺旋** が浮かび上がり、同時に半径の縮小に伴って曲間隔も自然に短くなります。

文字送りは 1 文字の幅 $w$ ごとに螺旋の弧長に沿って微小区間を進めます：

$$\Delta\theta = \frac{w}{r}, \qquad \Delta r = -\,\Delta\theta \cdot \frac{R_{\text{out}} - R_{\text{in}}}{\Theta_{\max}}$$

1〜2 曲のシングルでも外周円からはみ出さないよう、ピッチに応じた半径クランプを入れています。

#### 3. トーンアームの針先アラインメント — 余弦定理（`static/deck.js`）

盤中心 $(c_x, 0)$ とピボット $(p_x, p_y)$ の距離 $D = \sqrt{(p_x - c_x)^2 + p_y^2}$、アーム長 $L$、選んだ曲の溝半径 $r$ の三角形に余弦定理をそのまま適用し、針先が目的の溝の真上に降りる回転角 $\phi(r)$ を 1 発で求めています：

$$\phi(r) = \arccos\!\left(\operatorname{clamp}\!\left(\frac{D^2 + L^2 - r^2}{2 D L},\,-1,\,1\right)\right) - \operatorname{atan2}(p_x - c_x,\; p_y)$$

### 起動手順

```bash
# ローカル起動（Python 3.9+ 標準ライブラリのみ）
python3 app.py --host 127.0.0.1 --port 8765 --music ~/Music

# iPhone Safari（PWA＋オフライン保存）で使う場合は Tailscale Serve で tailnet 内限定 HTTPS 化
tailscale serve --bg --https=8443 http://127.0.0.1:8765
```

1. iPhone（Tailscale ON）の Safari で `https://<your-host>.ts.net:8443/` を開きます。
2. 共有メニューから **「ホーム画面に追加」** を選び、ホーム画面から起動します。
3. 右上の設定アイコンから **Pin LP Offline** を押すと、そのアルバムをオフライン再生用に保存できます（`static/sw.js` 内で `206 Partial Content` の Range 切り出しに対応）。

---

## License

MIT License — see [LICENSE](LICENSE).
Vendored Three.js (`static/vendor/three.module.min.js`, r170) is licensed under the MIT License — see [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).

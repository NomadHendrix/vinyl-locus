# Vinyl Locus

English | [日本語](#日本語)

A minimalist, self-hosted vinyl music player built as a mathematical UI experiment, pairing a single-string Archimedes spiral disc, a Law-of-Cosines tonearm, and a Gaussian-curve album selector into a lightweight iOS Safari PWA served over Tailscale.

アルキメデス螺旋、ガウス分布、余弦定理の3つの数式で構成した自家用レコードプレイヤーです。Tailscale 経由の配信と iOS Safari のホーム画面追加（PWA）に対応しています。

<p align="center">
  <img src="docs/screenshots/spiral-deck.png" alt="Spiral Typo Turntable" width="280" />
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="docs/screenshots/gaussian-crate.png" alt="Gaussian Curve Album Selector" width="280" />
</p>

*(Screenshots rendered with synthetic sample tracks. / スクリーンショットは著作権フリーの合成サンプル音源で描画しています。)*

---

## Setup with an AI Agent / AI にセットアップを任せる

Copy and paste the prompt below into Claude Code, Codex, Antigravity, or Cursor (or point the agent directly at this README). No `pip install`, Node build step, or external CDN is required.

以下のプロンプトを Claude Code / Codex / Antigravity / Cursor などの AI エージェントに貼り付けるだけで導入が完了します。`pip install` やビルド工程は不要です。

```text
Set up Vinyl Locus (https://github.com/NomadHendrix/vinyl-locus) on this machine:
1. Check `python3 --version` (Python 3.9+ stdlib only; do NOT install pip packages or npm dependencies).
2. Clone the repository into a clean folder (e.g. `~/Apps/vinyl-locus` or `./vinyl-locus`).
3. Locate the user's music folder (default `~/Music`). If it is empty or elsewhere, ask the user for the path.
4. Start the server bound to localhost:
   `python3 app.py --host 127.0.0.1 --port 8765 --music <MUSIC_DIR>`
5. Verify with HTTP requests that:
   - `GET http://127.0.0.1:8765/` returns `200`
   - `GET http://127.0.0.1:8765/api/albums` returns valid JSON
   - `GET http://127.0.0.1:8765/manifest.webmanifest` and `/sw.js` return `200`
   - `GET http://127.0.0.1:8765/audio/<first_track_id>` with `Range: bytes=0-1023` returns `206` (if tracks exist)
6. If `tailscale` is installed and the user wants iPhone Safari PWA access with offline pinning:
   - Check `tailscale serve status` so you do not overwrite existing ports.
   - Pick a free HTTPS port (e.g. `8443`) and run:
     `tailscale serve --bg --https=<PORT> http://127.0.0.1:8765`
   - Report the resulting `https://<host>.ts.net:<PORT>/` URL and remind the user to use Safari -> Share -> Add to Home Screen.
7. Optionally ask whether the user wants a background service (macOS `launchd` LaunchAgent or Linux `systemd --user`) so the server persists across reboots.
```

---

## English

No framework, no build step, no `pip` dependencies, no external runtime CDNs, and no separate transport button bar.

### Design Notes

- This project is also an experiment in whether someone without specialized UI or graphic design domain knowledge can take an interface all the way to working implementation by describing it to an LLM using elementary mathematics (spiral curves, Gaussian distributions, and trigonometry).
- Traditional transport buttons (`Stop`, `Prev`, `Play/Pause`, `Next`, `Repeat`) are removed. Every action maps directly to the turntable geometry, leaving only the current track title and in-track progress below.
- Both the spiral disc and the album drawer are generated procedurally from analytical curves (Archimedes spiral, Gaussian bell curve, Law of Cosines) without copying commercial hardware layouts or logos.
- The backend is a single Python 3 standard-library file (`app.py`) serving a vendored copy of Three.js (`r170`), HTTP `206 Partial Content` audio streams, and a Range-aware Service Worker for per-album offline pinning in iOS Safari.

### Direct Manipulation

| Surface | Gesture | Action |
|---|---|---|
| Center label | Tap | Play / Pause |
| Tonearm pivot | Tap | Stop and park tonearm |
| Spiral grooves | Tap or drag radially | Drop stylus onto the track at that radius |
| Right screen edge | Touch and slide vertically | Open Gaussian Crate; release to switch LP (slide left to cancel) |
| Track title | Tap | Open full tracklist sheet |

### Mathematical Foundations

#### 1. Album Selector (Synchronized Gaussian Hill, `static/app.js`)

All albums sit along a single vertical span $t \in [0, 1]$ on the right screen edge with no pagination or cover-art grid. As the thumb moves to normalized position $t_0$, a Gaussian curve with width $\sigma = 0.15$ drives the curve geometry, text horizontal offset, font size, and opacity together on every frame with zero CSS transition lag.

$$g(t) = \exp\!\left(-\left(\frac{t - t_0}{\sigma}\right)^2\right)$$

$$d(t) = 14 + 30\,g(t)\;\text{px}, \qquad \text{fontSize}(t) = 9.5 + 11.5\,g(t)\;\text{px}, \qquad \alpha(t) = 0.38 + 0.55\,g(t)$$

#### 2. Spiral Typography and Secondary Spiral (`static/deck.js`)

Each album is drawn as one continuous **counter-clockwise inward** Archimedes spiral from outer radius $R_{\text{start}}$ to inner radius $R_{\text{end}}$ ($u \in [0, 1]$), matching the real physics of a clockwise-spinning vinyl record so the stylus naturally tracks inward as the platter turns. For an $N$-track album, the total turns $T$ and polar coordinates are defined as follows.

$$T = \max(2, N - 1) + \tau_{\text{sec}} + \tau_{\text{head}} + \tau_{\text{tail}} \qquad (\tau_{\text{sec}} = 0.72,\;\; \tau_{\text{head}} = 0.45,\;\; \tau_{\text{tail}} = 0.35)$$

$$\Theta_{\max} = 2\pi T, \qquad \theta(u) = \theta_0 - u\,\Theta_{\max}, \qquad r(u) = R_{\text{start}} - (R_{\text{start}} - R_{\text{end}})\,u$$

Each track $i \in \{0, \dots, N-1\}$ is plotted once without repetition at parameter $u_i \in [u_0, u_1]$ ($u_0 = \tau_{\text{head}}/T,\; u_1 = (T - \tau_{\text{tail}})/T$).

$$u_i = u_0 + \frac{i}{N - 1}(u_1 - u_0)$$

Substituting $u_i$ into $\theta(u)$ collapses each integer revolution $-2\pi i$ into the same angular phase, leaving a smooth $0.72$-turn counter-clockwise secondary spiral traced by the track start dots. While playing, the stylus tracks continuously across the track's own radial band $u(i, f) = u_i + (u_{i+1} - u_i)\,f$ where $f = t_{\text{cur}} / t_{\text{dur}} \in [0, 1]$.

$$\theta(u_i) = \theta_0 - 2\pi\tau_{\text{head}} - \underbrace{2\pi i}_{\text{full groove turn}} - \underbrace{2\pi\,\tau_{\text{sec}}\,\frac{i}{N - 1}}_{\text{0.72-turn secondary spiral}}$$

Each character of width $w$ steps clockwise along the groove so labels read naturally left-to-right while hugging the counter-clockwise spiral, with pitch-bounded clamping so single-track releases ($N = 1, 2$) never clip outside the circular rim.

$$\Delta\theta = +\frac{w}{r}, \qquad \Delta r = +\,\Delta\theta \cdot \frac{R_{\text{start}} - R_{\text{end}}}{\Theta_{\max}}$$

#### 3. Tonearm Stylus Alignment (Law of Cosines, `static/deck.js`)

Given disc center $(c_x, 0)$, tonearm pivot $(p_x, p_y)$, pivot-to-center distance $D = \sqrt{(p_x - c_x)^2 + p_y^2}$, and effective arm length $L$, the arm rotation angle $\phi(r)$ that places the stylus on groove radius $r$ is computed directly by the Law of Cosines.

$$\phi(r) = \arccos\!\left(\operatorname{clamp}\!\left(\frac{D^2 + L^2 - r^2}{2 D L},\,-1,\,1\right)\right) - \operatorname{atan2}(p_x - c_x,\; p_y)$$

### Manual Quick Start

```bash
python3 app.py --host 127.0.0.1 --port 8765 --music ~/Music
tailscale serve --bg --https=8443 http://127.0.0.1:8765
```

1. Open `https://<your-host>.ts.net:8443/` in iOS Safari.
2. Tap Share -> Add to Home Screen.
3. Open Settings (top-right) and tap Pin LP Offline to cache an album for offline playback (`206 Partial Content` range slicing in `static/sw.js`).

---

## 日本語

フレームワーク、ビルド手順、`pip` の追加パッケージ、外部 CDN をいずれも使わない自家用音楽プレイヤーです。独立した停止、曲送り、再生ボタンを省き、ターンテーブルの物理操作と数理曲線だけで操作します。

### 設計の方針

- UI やデザインの専門的な知識がなくても、初歩的な数学の知識を使ったプロンプトだけで UI の実装まで持っていけるかを試す実験として作っています。
- 画面下部の独立した操作ボタン（停止、曲送り、再生、リピート）を省き、再生、停止、選曲をターンテーブル上の操作に対応させています。画面に残る情報は曲名と曲内の再生位置だけです。
- 既存の製品やロゴを模倣せず、盤面の螺旋、アルバム選択の曲線、トーンアームの角度を、アルキメデス螺旋、ガウス分布、余弦定理から手続き的に描画しています。
- サーバーは Python 3 の標準ライブラリだけで動く単一ファイル（`app.py`）です。ローカルに同梱した Three.js（`r170`）、HTTP Range（`206 Partial Content`）配信、Range 切り出し対応の Service Worker を組み合わせ、iOS Safari のホーム画面追加（PWA）でアルバム単位のオフライン保存ができます。

### 操作方法

| 操作箇所 | ジェスチャー | 動作 |
|---|---|---|
| 中央ラベル（テラコッタ円） | タップ | 再生 / 一時停止 |
| トーンアームの回転軸（ピボット） | タップ | 停止（針を収納） |
| 盤面の螺旋（溝） | タップ / 半径方向にドラッグ | 針先をその半径の曲へ落として選曲・再生 |
| 画面右端 | 触れて上下にスライド | ガウス曲線 Crate を開く（離して LP 切替、左へ逃がしてキャンセル） |
| 曲名 | タップ | アルバム内のトラック一覧を開く |

### UI の背後にある数式

#### 1. アルバム選択（ガウス分布の丘、`static/app.js`）

ページ送りやジャケット一覧を使わず、全アルバムを画面右端の縦帯 $t \in [0, 1]$ に 1 画面で並べます。指の位置 $t_0$ を頂点とするガウス分布（幅 $\sigma = 0.15$）から、曲線の横位置、アルバム名の配置、フォントサイズ、不透明度を毎フレーム同時に更新し、CSS トランジション遅延によるズレをなくしています。

$$g(t) = \exp\!\left(-\left(\frac{t - t_0}{\sigma}\right)^2\right)$$

$$d(t) = 14 + 30\,g(t)\;\text{px}, \qquad \text{fontSize}(t) = 9.5 + 11.5\,g(t)\;\text{px}, \qquad \alpha(t) = 0.38 + 0.55\,g(t)$$

#### 2. 螺旋タイポグラフィと 2 つ目の螺旋（`static/deck.js`）

実際のレコード盤は時計回りに回転するため、針先が外周から内周へ自然に進むには溝が反時計回りに内側へ巻かれている必要があります。この物理条件に合わせ、全 $N$ 曲のアルバムに対して反時計回り内向きの 1 本のアルキメデス螺旋を外周 $R_{\text{start}}$ から内周 $R_{\text{end}}$ へ引きます。

$$T = \max(2, N - 1) + \tau_{\text{sec}} + \tau_{\text{head}} + \tau_{\text{tail}} \qquad (\tau_{\text{sec}} = 0.72,\;\; \tau_{\text{head}} = 0.45,\;\; \tau_{\text{tail}} = 0.35)$$

$$\Theta_{\max} = 2\pi T, \qquad \theta(u) = \theta_0 - u\,\Theta_{\max}, \qquad r(u) = R_{\text{start}} - (R_{\text{start}} - R_{\text{end}})\,u$$

各曲 $i \in \{0, \dots, N-1\}$ の曲名は繰り返さず 1 回だけ、起点パラメータ $u_i = u_0 + \dfrac{i}{N-1}(u_1 - u_0)$（$u_0 = \tau_{\text{head}}/T,\; u_1 = (T - \tau_{\text{tail}})/T$）に配置します。角度 $\theta(u_i)$ を展開すると次の形になります。

$$\theta(u_i) = \theta_0 - 2\pi\tau_{\text{head}} - \underbrace{2\pi i}_{\text{ちょうど1周ぶん}} - \underbrace{2\pi\,\tau_{\text{sec}}\,\frac{i}{N - 1}}_{\text{0.72周の2つ目の螺旋}}$$

整数周 $-2\pi i$ が円上で同じ角度に戻るため、曲の起点ドットをたどると外周から内周へ 0.72 周で進む急峻な 2 つ目の螺旋が現れます。再生中は曲内進捗 $f = t_{\text{cur}} / t_{\text{dur}}$ に応じて $u(i, f) = u_i + (u_{i+1} - u_i)\,f$ へ針先が連続移動し、次の曲へ途切れず繋がります。

曲名の文字送りは左から右へ読みやすい時計回り方向へ溝に沿って進めます。1〜2 曲のシングルでも外周円からはみ出さないよう、ピッチに応じた半径クランプを入れています。

$$\Delta\theta = +\frac{w}{r}, \qquad \Delta r = +\,\Delta\theta \cdot \frac{R_{\text{start}} - R_{\text{end}}}{\Theta_{\max}}$$

#### 3. トーンアームの針先位置（余弦定理、`static/deck.js`）

盤中心 $(c_x, 0)$ とピボット $(p_x, p_y)$ の距離 $D = \sqrt{(p_x - c_x)^2 + p_y^2}$、アーム長 $L$、選んだ曲の溝半径 $r$ の三角形に余弦定理を適用し、針先が目的の溝に降りる回転角 $\phi(r)$ を求めます。

$$\phi(r) = \arccos\!\left(\operatorname{clamp}\!\left(\frac{D^2 + L^2 - r^2}{2 D L},\,-1,\,1\right)\right) - \operatorname{atan2}(p_x - c_x,\; p_y)$$

### 手動での起動手順

```bash
# ローカル起動（Python 3.9+ 標準ライブラリのみ）
python3 app.py --host 127.0.0.1 --port 8765 --music ~/Music

# iPhone Safari（PWA＋オフライン保存）で使う場合は Tailscale Serve で tailnet 内限定 HTTPS 化
tailscale serve --bg --https=8443 http://127.0.0.1:8765
```

1. iPhone（Tailscale ON）の Safari で `https://<your-host>.ts.net:8443/` を開きます。
2. 共有メニューから「ホーム画面に追加」を選び、ホーム画面から起動します。
3. 右上の設定アイコンから Pin LP Offline を押すと、そのアルバムをオフライン再生用に保存できます（`static/sw.js` 内で `206 Partial Content` の Range 切り出しに対応）。

---

## License

MIT License. See [LICENSE](LICENSE).
Vendored Three.js (`static/vendor/three.module.min.js`, r170) is licensed under the MIT License. See [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).

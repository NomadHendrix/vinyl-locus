# Spiral Vinyl

A minimalist, self-hosted vinyl music player built as a **mathematical UI experiment** — pairing a single-string Archimedes spiral disc, a Law-of-Cosines tonearm, and a Gaussian-curve album selector into a lightweight iOS Safari PWA served over Tailscale.

No framework, no build step, no `pip` dependencies, no external runtime CDNs, and no separate transport button bar.

<p align="center">
  <img src="docs/screenshots/spiral-deck.png" alt="Spiral Typo Turntable" width="280" />
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="docs/screenshots/gaussian-crate.png" alt="Gaussian Curve Album Selector" width="280" />
</p>

*(Screenshots rendered with synthetic sample tracks.)*

---

## Design Philosophy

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

---

## Mathematical Foundations

### 1. Album Selector — Synchronized Gaussian Hill (`static/app.js`)

Rather than paginating albums or displaying thumbnail grids, all albums sit on a single vertical span $t \in [0, 1]$ along the right screen edge. As the thumb moves to normalized position $t_0$, a Gaussian bell curve with width $\sigma = 0.15$ drives the curve geometry, text offset, font size, and opacity simultaneously from one equation (with zero CSS transition lag):

$$g(t) = \exp\!\left(-\left(\frac{t - t_0}{\sigma}\right)^2\right)$$

$$d(t) = 14 + 30\,g(t)\;\text{px}, \qquad \text{fontSize}(t) = 9.5 + 11.5\,g(t)\;\text{px}, \qquad \alpha(t) = 0.38 + 0.55\,g(t)$$

Because the SVG curve path $x(t) = W - d(t)$ and each album label's right offset share the exact same $d(t)$ every frame, the entire library remains visible on one screen while the focused title rises cleanly at the peak of the hill.

---

### 2. Spiral Typography & Secondary Spiral (`static/deck.js`)

Each album is drawn as **one continuous Archimedes spiral** from outer radius $R_{\text{out}}$ to inner radius $R_{\text{in}}$ ($u \in [0, 1]$), with total turns $T$ chosen for an $N$-track album as:

$$T = \max(2, N - 1) + \tau_{\text{sec}} + \tau_{\text{tail}} \qquad (\tau_{\text{sec}} = 0.72,\;\; \tau_{\text{tail}} = 0.55)$$

$$\Theta_{\max} = 2\pi T, \qquad \theta(u) = \theta_0 + u\,\Theta_{\max}, \qquad r(u) = R_{\text{out}} - (R_{\text{out}} - R_{\text{in}})\,u$$

Each track $i \in \{0, \dots, N-1\}$ is plotted **once** (no repetitive text fill) at parameter:

$$u_i = \frac{i}{N - 1} \cdot \frac{T - \tau_{\text{tail}}}{T}$$

Substituting $u_i$ into $\theta(u)$ reveals why the start dots align visually into a second, steeper spiral:

$$\theta(u_i) = \theta_0 + \underbrace{2\pi i}_{\text{full groove turn}} + \underbrace{2\pi\,\tau_{\text{sec}}\,\frac{i}{N - 1}}_{\text{0.72-turn secondary spiral}}$$

The $2\pi i$ term wraps cleanly around each full revolution, leaving a smooth $0.72$-turn phase progression from the outer rim to the inner label while the arc length per track shrinks naturally with $r(u_i)$.

Each character of width $w$ advances along the spiral via first-order arc-length stepping:

$$\Delta\theta = \frac{w}{r}, \qquad \Delta r = -\,\Delta\theta \cdot \frac{R_{\text{out}} - R_{\text{in}}}{\Theta_{\max}}$$

Pitch-bounded clamping guarantees single-track releases ($N = 1, 2$) never clip outside the circular rim.

---

### 3. Tonearm Stylus Alignment — Law of Cosines (`static/deck.js`)

Given disc center $(c_x, 0)$, tonearm pivot $(p_x, p_y)$, pivot-to-center distance $D = \sqrt{(p_x - c_x)^2 + p_y^2}$, and effective arm length $L$, the exact arm rotation angle $\phi(r)$ that lands the stylus on target groove radius $r$ is solved directly by the Law of Cosines:

$$\phi(r) = \arccos\!\left(\operatorname{clamp}\!\left(\frac{D^2 + L^2 - r^2}{2 D L},\,-1,\,1\right)\right) - \operatorname{atan2}(p_x - c_x,\; p_y)$$

---

## Quick Start

### Requirements
- Python 3.9+ (standard library only)
- Optional: [Tailscale](https://tailscale.com/) for private tailnet HTTPS access

### Run Locally

```bash
python3 app.py --host 127.0.0.1 --port 8765 --music ~/Music
```

Open `http://127.0.0.1:8765/` in your browser.

### Host on a Mac / Linux Server for iOS Safari (PWA + Offline Pinning)

iOS Safari requires HTTPS for Service Worker caching (offline LP pinning). Expose the local port privately inside your tailnet using `tailscale serve`:

```bash
tailscale serve --bg --https=8443 http://127.0.0.1:8765
```

1. Open the generated `https://<your-host>.ts.net:8443/` URL in iOS Safari.
2. Tap **Share → Add to Home Screen**.
3. Open **Settings** (top-right) and tap **Pin LP Offline** on any album to cache its audio tracks for offline playback (with `206 Partial Content` range slicing in `static/sw.js`).

---

## License

MIT License — see [LICENSE](LICENSE).
Vendored Three.js (`static/vendor/three.module.min.js`, r170) is licensed under the MIT License — see [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).

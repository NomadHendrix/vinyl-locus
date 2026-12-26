#!/usr/bin/env python3
"""Tailscale-only music playback app. Python 3 stdlib only.

Binds to the Tailscale IPv4 (+127.0.0.1) only. If Tailscale is
unavailable, falls back to 127.0.0.1 with a UI notice; never exposes
other interfaces, never crashes on peer discovery failure.

Sync: every 30s push own {library_index, playback_state} to online
Tailscale peers and pull theirs. Last-write-wins by updated_at.
"""
import argparse, hashlib, math, struct, zlib, json, mimetypes, os, re, subprocess, sys, threading, time, unicodedata
import urllib.parse, urllib.request, urllib.error
from pathlib import Path
from functools import lru_cache
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MIME = {'.mp3':'audio/mpeg','.m4a':'audio/mp4','.flac':'audio/flac','.wav':'audio/wav'}
AUDIO_EXTS = set(MIME)

def ts_ip():
    try:
        out = subprocess.check_output(['/usr/local/bin/tailscale','ip','-4'],
                                      timeout=5, stderr=subprocess.DEVNULL).decode().strip()
        if re.fullmatch(r'100\.\d+\.\d+\.\d+', out): return out
    except Exception: pass
    return None

def peers():
    """Online peer IPv4s from `tailscale status --json` (peers only, no self)."""
    try:
        d = json.loads(subprocess.check_output(['/usr/local/bin/tailscale','status','--json'],
                                               timeout=8, stderr=subprocess.DEVNULL))
    except Exception: return []
    out = []
    for v in (d.get('Peers') or {}).values():
        if not v.get('Online'): continue
        for ip in (v.get('TailscaleIPs') or []):
            if re.fullmatch(r'100\.\d+\.\d+\.\d+', ip): out.append(ip)
    return out

# ---------- tag readers (stdlib only, best-effort) ----------
def uint(b):
    return int.from_bytes(b, 'big')

def syncsafe(b):
    return sum((v & 127) << (7*i) for i,v in enumerate(reversed(b)))

def atoms(f, start, end):
    while start+8 <= end:
        f.seek(start)
        h = f.read(8)
        n = uint(h[:4]) or end-start
        if n == 1:
            n = uint(f.read(8))
        if not f.tell() <= start+n <= end:
            break
        yield h[4:], f.tell(), start+n
        start += n

def mp4_fields(f, start, end, depth=0):
    for key, a, b in atoms(f,start,end):
        if key in (b'moov', b'udta', b'meta', b'ilst') and depth < 8:
            yield from mp4_fields(f,a+4*(key==b'meta'),b,depth+1)
        elif key in (b'\xa9nam',b'\xa9ART',b'aART',b'\xa9alb',b'trkn',b'covr'):
            for typ,p,q in atoms(f,a,b):
                if typ == b'data' and 8 <= q-p <= 32*1024**2:
                    f.seek(p)
                    yield key, uint(f.read(4)), f.read(q-p-4)[4:]

def metadata(path, ext, want_art):
    tags = {}
    def picture(data, kind=0):
        if data.startswith(b'\xff\xd8\xff'): return 'image/jpeg', data
        if data.startswith(b'\x89PNG'): return 'image/png', data
        if data and kind in (13,14): return ('image/jpeg' if kind==13 else 'image/png'), data

    with open(path,'rb') as f:
        if ext == '.m4a':
            keys = {b'\xa9nam':'title',b'\xa9ART':'artist',b'aART':'album_artist',b'\xa9alb':'album'}
            for key,kind,data in mp4_fields(f,0,os.fstat(f.fileno()).st_size):
                if key in keys: tags[keys[key]] = data.decode('utf8','replace')
                elif key == b'trkn': tags['track'] = str(uint(data[2:4]))
                elif key == b'covr' and want_art:
                    tags['_art'] = picture(data,kind)
                    want_art = not tags['_art']
        elif ext == '.mp3':
            h = f.read(10)
            if len(h)!=10 or h[:3]!=b'ID3' or h[3] not in (3,4): return tags
            length = syncsafe if h[3]==4 else uint
            end = 10+syncsafe(h[6:])
            if h[5]&64: f.seek(10+length(f.read(4))+(4 if h[3]==3 else 0))
            keys = {b'TIT2':'title',b'TPE1':'artist',b'TALB':'album',b'TRCK':'track'}
            while f.tell()+10 <= end:
                frame = f.read(10)
                key,n = frame[:4],length(frame[4:8])
                if not n or f.tell()+n>end: break
                if n>32*1024**2 or not (key in keys or key==b'APIC' and want_art):
                    f.seek(n,1)
                    continue
                data = f.read(n)
                if not data: break
                if key in keys:
                    enc = ('latin1','utf-16','utf-16-be','utf8')[data[0]%4]
                    tags[keys[key]] = data[1:].decode(enc,'replace').strip('\0 ')
                else:
                    width = 2 if data[0] in (1,2) else 1
                    i = data.index(0,1)+2
                    while i+width<=len(data) and any(data[i:i+width]): i+=width
                    tags['_art'] = picture(data[i+width:])
                    want_art = not tags['_art']
        elif ext == '.flac' and f.read(4)==b'fLaC':
            while True:
                h = f.read(4)
                if len(h)!=4: break
                typ,n = h[0]&127,uint(h[1:])
                if typ==4:
                    b = f.read(n)
                    i = 4+int.from_bytes(b[:4],'little')
                    count = int.from_bytes(b[i:i+4],'little')
                    i+=4
                    for _ in range(count):
                        if i+4>len(b): break
                        size = int.from_bytes(b[i:i+4],'little')
                        k,_,v = b[i+4:i+4+size].decode('utf8','replace').partition('=')
                        tags[k.lower()] = v
                        i+=4+size
                elif typ==6 and want_art:
                    b = f.read(n)
                    i = 8+uint(b[4:8])
                    i += 20+uint(b[i:i+4])
                    tags['_art'] = picture(b[i+4:i+4+uint(b[i:i+4])])
                    want_art = not tags['_art']
                else: f.seek(n,1)
                if h[0]&128: break
    return tags

def scan_library(root):
    root = os.path.expanduser(root)
    tracks = []
    for dirpath, dirs, files in os.walk(root):
        dirs.sort()
        for fn in sorted(files):
            ext = os.path.splitext(fn)[1].lower()
            if ext not in AUDIO_EXTS: continue
            path = os.path.join(dirpath, fn)
            rel = os.path.relpath(path, root)
            if ext == '.wav' and (re.match(r'^(?:af|am|bf|bm|jf|jm|ef|em|ff|hf|hm|if|im|pf|pm)_', fn, re.I) or 'unknown album' in rel.lower() or 'tts' in rel.lower()): continue
            parts = rel.split(os.sep)
            dir_artist = parts[0] if len(parts) > 1 else ''
            dir_album = parts[-2] if len(parts) > 1 else ''
            if os.path.islink(path): continue
            try:
                size = os.path.getsize(path)
                t = metadata(path,ext,False)
            except OSError: continue
            except ValueError: t = {}
            stem = os.path.splitext(fn)[0]
            clean = re.sub(r'_\d{5,}$','',stem); clean = re.sub(r'^\d{1,3}[-_. ]+','',clean)
            tracks.append({
                'id': hashlib.sha1(rel.encode()).hexdigest()[:12],
                'rel': rel, 'path': path,
                'title': (t.get('title') or clean).strip(),
                'artist': (t.get('artist') or t.get('album_artist') or dir_artist or 'Unknown').strip(),
                'album': (t.get('album') or dir_album or 'Unknown').strip(),
                'track': t.get('track',t.get('tracknumber','')),
                'size': size,
                'ext': ext,
            })
    tracks.sort(key=lambda x: (x['artist'].lower(), x['album'].lower(), x['title'].lower()))
    return tracks

INDEX = []          # list of track dicts
BY_ID = {}
STATE = {'track_id': None, 'pos': 0, 'playlist': None, 'updated_at': 0}
STATE_LOCK = threading.Lock()
NOTICE = ''
PEER_URLS = []      # e.g. http://100.x:PORT  (filled by sync loop / --peer)
PORT = 8765

def state_snapshot():
    with STATE_LOCK: return dict(STATE)

def apply_state(s):
    if not isinstance(s, dict): return False
    try: ua = float(s.get('updated_at') or 0)
    except Exception: return False
    with STATE_LOCK:
        if ua > STATE['updated_at']:
            STATE.update({'track_id': s.get('track_id'), 'pos': float(s.get('pos') or 0),
                          'playlist': s.get('playlist'), 'updated_at': ua})
            return True
    return False

def library_index():
    return [{'id':t['id'],'title':t['title'],'artist':t['artist'],'album':t['album'],
             'rel':t['rel'],'size':t['size'],'ext':t['ext']} for t in INDEX]

def sync_payload():
    return {'library_index': library_index(), 'playback_state': state_snapshot(),
            'updated_at': time.time()}

def http_json(method, url, body=None, timeout=4):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method,
                                 headers={'Content-Type':'application/json'} if data else {})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode())

def sync_loop(peers_extra):
    while True:
        targets = []
        for ip in peers():
            targets.append(f'http://{ip}:{PORT}')
        for u in peers_extra:
            if u not in targets: targets.append(u.rstrip('/'))
        for base in targets:
            if not base: continue
            try:
                resp = http_json('POST', base+'/sync/push', sync_payload())
                if isinstance(resp, dict) and 'playback_state' in resp:
                    apply_state(resp['playback_state'])
            except Exception: pass
            try:
                resp = http_json('GET', base+'/sync/pull')
                if isinstance(resp, dict) and 'playback_state' in resp:
                    apply_state(resp['playback_state'])
            except Exception: pass
        time.sleep(30)

STATIC = Path(__file__).resolve().parent/'static'
MUSIC = '~/Music'
ALBUMS, ART = [], {}
SCAN_LOCK = threading.Lock()
LOCK = threading.Lock()

def track_key(t):
    name = os.path.basename(t['rel']).casefold()
    number = re.match(r'\d+',t['track']) or re.match(r'\d+',name)
    return (int(number[0]) if number else float('inf'),
            [int(s) if s.isdigit() else s for s in re.split(r'(\d+)',name)])

def norm_text(s):
    return unicodedata.normalize('NFC', s or '').strip().casefold()

def kana_sort_key(s):
    t = unicodedata.normalize('NFKC', s or '').strip()
    out = []
    for ch in t:
        o = ord(ch)
        if 0x30A1 <= o <= 0x30F6:
            ch = chr(o - 0x60)
        out.append(ch.casefold())
    joined = ''.join(out)
    is_ascii = bool(joined and joined[0].isascii() and joined[0].isalnum())
    return (0 if is_ascii else 1, joined)

def rescan():
    global INDEX, BY_ID, ALBUMS, ART
    with SCAN_LOCK:
        raw_tracks = scan_library(MUSIC)
        buckets = {}
        for t in raw_tracks:
            na = norm_text(t['album'])
            key = (na, norm_text(t['artist'])) if na in ('', 'unknown', 'unknown album') else (na,)
            buckets.setdefault(key, []).append(t)

        groups, art, dedup_tracks = [], {}, []
        for _, items in buckets.items():
            by_title = {}
            for t in items:
                tk = norm_text(t['title'])
                prio = (0 if t['rel'].startswith('Music/Media.localized/') else 1,
                        0 if t['ext'] == '.m4a' else 1, t['rel'])
                prev = by_title.get(tk)
                if prev is None or prio < prev[0]:
                    by_title[tk] = (prio, t)
            unique = [pair[1] for pair in by_title.values()]
            counts = {}
            for t in unique:
                counts[t['artist']] = counts.get(t['artist'], 0) + (2 if t['rel'].startswith('Music/Media.localized/') else 1)
            artist = max(counts, key=lambda k: (counts[k], -kana_sort_key(k)[0]))
            album = unique[0]['album']
            aid = hashlib.sha1((artist + '\0' + album).encode()).hexdigest()[:12]
            unique.sort(key=track_key)
            for t in unique:
                if aid not in art and t['ext'] != '.wav':
                    try:
                        img = metadata(t['path'], t['ext'], True).get('_art')
                        if img: art[aid] = img
                    except (OSError, ValueError): pass
            dedup_tracks.extend(unique)
            groups.append(dict(
                id=aid, artist=artist, album=album,
                tracks=[{k: v for k, v in t.items() if k != 'path'} for t in unique],
                track_count=len(unique), has_art=aid in art,
                art_url='/art/' + aid if aid in art else None,
            ))

        groups.sort(key=lambda g: (kana_sort_key(g['artist']), kana_sort_key(g['album'])))
        lookup = {t['id']: t for t in dedup_tracks}
        with LOCK:
            INDEX, BY_ID, ALBUMS, ART = dedup_tracks, lookup, groups, art
        return dict(ok=True, tracks=len(dedup_tracks), albums=len(groups))

@lru_cache(2)
def icon(n):
    def chunk(k,b):
        return struct.pack('>I',len(b))+k+b+struct.pack('>I',zlib.crc32(k+b))
    pixels = bytearray()
    for y in range(n):
        pixels.append(0)
        for x in range(n):
            r = math.hypot(x+.5-n/2,y+.5-n/2)/n
            shade = 28+int(r*98)%5*3
            pixels.extend((244,242,236) if r>.42 else (184,58,45) if .024<r<.145 else (shade,shade-1,shade-3))
    return (b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',n,n,8,2,0,0,0))
            +chunk(b'IDAT',zlib.compress(pixels))+chunk(b'IEND',b''))

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def _json(self, obj, code=200):
        b = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code); self.send_header('Content-Type','application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(b))); self.end_headers()
        if not getattr(self, '_head', False): self.wfile.write(b)
    def _body(self):
        n = int(self.headers.get('Content-Length') or 0)
        if n <= 0: return {}
        try: return json.loads(self.rfile.read(n).decode())
        except Exception: return {}
    def do_HEAD(self):
        self._head = True
        self.do_GET()
    def do_GET(self):
        self._head = getattr(self, '_head', False)
        path = urllib.parse.urlparse(self.path).path
        if path in ('/','/manifest.webmanifest','/sw.js') or path.startswith('/static/'):
            self._file(path)
        elif path in ('/icon-192.png','/icon-512.png'):
            self._send('image/png',icon(int(path[6:9])))
        elif path == '/api/albums':
            with LOCK: result = dict(albums=ALBUMS,notice=NOTICE,total_tracks=len(INDEX))
            self._json(result)
        elif path.startswith('/art/'):
            img = ART.get(path[5:])
            if img: self._send(*img,**{'Cache-Control':'public, max-age=86400'})
            else: self._json({'error':'no artwork'},404)
        elif path.startswith('/audio/'): self._audio(path[len('/audio/'):])
        elif path == '/sync/pull': self._json(sync_payload())
        elif path == '/api/tracks': self._json({'tracks':library_index(),'notice':NOTICE})
        else: self._json({'error':'not found'},404)
    def do_POST(self):
        path = urllib.parse.urlparse(self.path).path
        if path == '/api/rescan': self._json(rescan())
        elif path == '/sync/push':
            peer = self._body()
            if isinstance(peer, dict): apply_state(peer.get('playback_state'))
            self._json(sync_payload())
        elif path == '/state':
            apply_state(self._body()); self._json(state_snapshot())
        else: self._json({'error':'not found'},404)
    def _send(self, mime, data, **headers):
        self.send_response(200)
        self.send_header('Content-Type',mime)
        self.send_header('Content-Length',str(len(data)))
        for k,v in headers.items(): self.send_header(k,v)
        self.end_headers()
        if not getattr(self, '_head', False): self.wfile.write(data)

    def _file(self,path):
        rel = 'index.html' if path=='/' else path[8:] if path.startswith('/static/') else path[1:]
        try:
            p = (STATIC/urllib.parse.unquote(rel)).resolve()
            p.relative_to(STATIC)
            data = p.read_bytes()
        except (ValueError,OSError,RuntimeError):
            return self._json({'error':'not found'},404)
        mime = {'.js':'application/javascript','.webmanifest':'application/manifest+json',
                '.svg':'image/svg+xml'}.get(p.suffix) or mimetypes.guess_type(str(p))[0]
        self._send(mime or 'application/octet-stream',data,
                   **({'Service-Worker-Allowed':'/'} if path=='/sw.js' else {}))

    def _audio(self, tid):
        t = BY_ID.get(urllib.parse.unquote(tid))
        if not t: self._json({'error':'not found'},404); return
        path, size = t['path'], t['size']
        rng = self.headers.get('Range','').strip()
        start, end, code = 0, size-1, 200
        if rng.startswith('bytes='):
            try:
                spec = rng[6:].strip()
                if ',' in spec: spec = spec.split(',',1)[0].strip()
                a,_,b = spec.partition('-')
                a, b = a.strip(), b.strip()
                if a: start = int(a)
                elif b: start = max(0, size-int(b))
                else: raise ValueError
                end = int(b) if (a and b) else size-1
                if not (a or b): raise ValueError
                end = min(end, size-1); code = 206
                if start > end: raise ValueError
            except Exception:
                self.send_response(416); self.send_header('Content-Range', f'bytes */{size}')
                self.end_headers(); return
        length = end-start+1
        self.send_response(code)
        self.send_header('Content-Type', MIME.get(t['ext'],'application/octet-stream'))
        self.send_header('Content-Length', str(length))
        self.send_header('Accept-Ranges','bytes')
        if code == 206: self.send_header('Content-Range', f'bytes {start}-{end}/{size}')
        self.end_headers()
        if getattr(self, '_head', False): return
        with open(path,'rb') as f:
            f.seek(start); remaining = length
            while remaining > 0:
                chunk = f.read(min(65536, remaining))
                if not chunk: break
                try: self.wfile.write(chunk)
                except (BrokenPipeError, ConnectionResetError): return
                remaining -= len(chunk)

def main():
    global MUSIC, NOTICE, PORT
    ap = argparse.ArgumentParser()
    ap.add_argument('--host', default=None, help='bind host (default: Tailscale IP)')
    ap.add_argument('--port', type=int, default=8765)
    ap.add_argument('--music', default=os.path.expanduser('~/Music'))
    ap.add_argument('--peer', action='append', default=[], help='extra peer base URL, repeatable')
    args = ap.parse_args()
    PORT = args.port
    MUSIC = args.music
    rescan()
    tip = ts_ip()
    if args.host: host = args.host; NOTICE = '' if tip else 'Tailscale unavailable: bound to given host only.'
    elif tip: host = tip; NOTICE = ''
    else:
        host = '127.0.0.1'
        NOTICE = 'Tailscale unavailable: listening on 127.0.0.1 only.'
    print(f'library={args.music} tracks={len(INDEX)} host={host} port={PORT} tailscale_ip={tip} notice={NOTICE!r}', flush=True)
    extra = [p.rstrip('/') for p in args.peer]
    threading.Thread(target=sync_loop, args=(extra,), daemon=True).start()
    srv = ThreadingHTTPServer((host, PORT), Handler)
    print(f'serving http://{host}:{PORT}/', flush=True)
    try: srv.serve_forever()
    except KeyboardInterrupt: pass

if __name__ == '__main__':
    main()

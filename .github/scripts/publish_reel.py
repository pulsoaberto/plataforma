#!/usr/bin/env python3
"""Publica um Reel no Instagram a partir de assets/reels/<pacote>/ (reel.mp4 + legenda.txt).
Só aparece no separador Reels (share_to_feed=false, decisão do responsável 2026-12-11). Idempotente: não publica se já existir uma publicação com a mesma legenda. Token via env IG_TOKEN. Nunca imprime o token.
Uso: publish_reel.py <pacote> [--validar]   (--validar só confere o pacote, sem chamar a API)"""
import json, os, sys, time, urllib.parse, urllib.request, urllib.error

B = "https://graph.facebook.com/v21.0"
PKG = sys.argv[1]
VALIDAR = "--validar" in sys.argv[2:]
VIDEO = os.path.join(PKG, "reel.mp4")
LEGENDA = os.path.join(PKG, "legenda.txt")

assert os.path.isfile(VIDEO), f"falta {VIDEO}"
assert os.path.isfile(LEGENDA), f"falta {LEGENDA}"
assert os.path.getsize(VIDEO) <= 100 * 1024 * 1024, "vídeo acima de 100 MB"
caption = open(LEGENDA, encoding="utf-8").read().strip()
assert caption, "legenda vazia"
assert len(caption) <= 2200, "legenda acima de 2200 caracteres"
if VALIDAR:
    print("pacote válido:", PKG); sys.exit(0)

TOKEN = os.environ["IG_TOKEN"]
USER = os.environ["IG_USER"]
RAW = f"https://raw.githubusercontent.com/{os.environ['GITHUB_REPOSITORY']}/{os.environ.get('IMAGE_SHA') or os.environ.get('GITHUB_SHA', 'main')}/{PKG}/reel.mp4"

def call(method, path, params=None):
    p = dict(params or {}); p["access_token"] = TOKEN
    data = urllib.parse.urlencode(p).encode()
    url = f"{B}/{path}"
    req = urllib.request.Request(url if method == "POST" else url + "?" + data.decode(), data=data if method == "POST" else None, method=method)
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        print(f"ERRO {e.code} em {method} {path}: {e.read().decode().replace(TOKEN, '***')}", file=sys.stderr)
        sys.exit(1)


def call_soft(method, path, params=None):
    p = dict(params or {}); p["access_token"] = TOKEN
    data = urllib.parse.urlencode(p).encode()
    url = f"{B}/{path}"
    req = urllib.request.Request(url if method == "POST" else url + "?" + data.decode(), data=data if method == "POST" else None, method=method)
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        print(f"ERRO {e.code} em {method} {path}: {e.read().decode().replace(TOKEN, '***')}", file=sys.stderr)
        return None

def ja_publicado():
    for _ in range(6):
        for m in call("GET", f"{USER}/media", {"fields": "id,caption,permalink", "limit": "25"}).get("data", []):
            if (m.get("caption") or "").strip() == caption:
                return m
        time.sleep(5)
    return None

for m in call("GET", f"{USER}/media", {"fields": "id,caption,permalink", "limit": "25"}).get("data", []):
    if (m.get("caption") or "").strip() == caption:
        print("JÁ PUBLICADO:", m["permalink"]); sys.exit(0)

c = call("POST", f"{USER}/media", {"media_type": "REELS", "video_url": RAW, "caption": caption, "share_to_feed": "false"})
cid = c["id"]; print("contentor:", cid)
for _ in range(60):
    s = call("GET", cid, {"fields": "status_code,status"})
    print("estado", s.get("status_code"))
    if s.get("status_code") == "FINISHED": break
    if s.get("status_code") in ("ERROR", "EXPIRED"): print("falha:", s); sys.exit(1)
    time.sleep(5)
else:
    print("timeout à espera do vídeo"); sys.exit(1)
pub = call_soft("POST", f"{USER}/media_publish", {"creation_id": cid})
if pub is None:
    m = ja_publicado()
    if m:
        print("JÁ PUBLICADO (confirmado após erro no media_publish):", m["permalink"]); sys.exit(0)
    sys.exit(1)
info = call("GET", pub["id"], {"fields": "permalink,media_type,caption"})
print(json.dumps({"permalink": info["permalink"], "media_type": info["media_type"], "caption_igual": info.get("caption", "").strip() == caption}, ensure_ascii=False))
assert info.get("caption", "").strip() == caption, "publicação diferente do pacote"

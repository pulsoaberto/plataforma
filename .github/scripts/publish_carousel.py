#!/usr/bin/env python3
"""Publica um carrossel no Instagram a partir de assets/posts/<pacote>/ (JPEG numerados, legenda.txt, alt.json).
Idempotente: não publica se já existir uma publicação com a mesma legenda. Token via env IG_TOKEN. Nunca imprime o token."""
import json, os, sys, time, urllib.parse, urllib.request, urllib.error, glob

B = "https://graph.facebook.com/v21.0"
TOKEN = os.environ["IG_TOKEN"]
USER = os.environ["IG_USER"]
PKG = sys.argv[1]
RAW = f"https://raw.githubusercontent.com/{os.environ['GITHUB_REPOSITORY']}/{os.environ.get('IMAGE_SHA') or os.environ.get('GITHUB_SHA', 'main')}/{PKG}"

def call(method, path, params=None):
    p = dict(params or {}); p["access_token"] = TOKEN
    data = urllib.parse.urlencode(p).encode()
    url = f"{B}/{path}"
    req = urllib.request.Request(url if method == "POST" else url + "?" + data.decode(), data=data if method == "POST" else None, method=method)
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        body = e.read().decode()
        print(f"ERRO {e.code} em {method} {path}: {body.replace(TOKEN, '***')}", file=sys.stderr)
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

imgs = sorted(glob.glob(os.path.join(PKG, "*.jpg")))
caption = open(os.path.join(PKG, "legenda.txt"), encoding="utf-8").read().strip()
alts = json.load(open(os.path.join(PKG, "alt.json"), encoding="utf-8"))
assert 2 <= len(imgs) <= 10, f"nº de imagens inválido: {len(imgs)}"
assert len(alts) == len(imgs), "alt.json tem de ter um texto por imagem"
assert all(a.strip() for a in alts), "alt text vazio"

# idempotência
existing = call("GET", f"{USER}/media", {"fields": "id,caption,permalink", "limit": "25"}).get("data", [])
for m in existing:
    if (m.get("caption") or "").strip() == caption:
        print("JÁ PUBLICADO:", m["permalink"]); sys.exit(0)

children = []
for img, alt in zip(imgs, alts):
    c = call("POST", f"{USER}/media", {"image_url": f"{RAW}/{os.path.basename(img)}", "is_carousel_item": "true", "alt_text": alt})
    children.append(c["id"]); print("item:", os.path.basename(img), c["id"])

def wait(cid):
    for _ in range(30):
        s = call("GET", cid, {"fields": "status_code,status"})
        print("estado", cid, s.get("status_code"))
        if s.get("status_code") == "FINISHED": return
        if s.get("status_code") in ("ERROR", "EXPIRED"): print("falha:", s); sys.exit(1)
        time.sleep(4)
    print("timeout à espera do container", cid); sys.exit(1)

for cid in children: wait(cid)
car = call("POST", f"{USER}/media", {"media_type": "CAROUSEL", "children": ",".join(children), "caption": caption})
wait(car["id"])
# não repetir media_publish em caso de erro: verificar primeiro
pub = call_soft("POST", f"{USER}/media_publish", {"creation_id": car["id"]})
if pub is None:
    m = ja_publicado()
    if m:
        print("JÁ PUBLICADO (confirmado após erro no media_publish):", m["permalink"]); sys.exit(0)
    sys.exit(1)
mid = pub["id"]; print("publicado:", mid)
info = call("GET", mid, {"fields": "permalink,media_type,caption,timestamp,children{id,media_type}"})
n = len(info.get("children", {}).get("data", []))
print(json.dumps({"permalink": info["permalink"], "media_type": info["media_type"], "n_imagens": n, "caption_igual": info.get("caption", "").strip() == caption}, ensure_ascii=False))
assert n == len(imgs) and info.get("caption", "").strip() == caption, "publicação diferente do pacote"

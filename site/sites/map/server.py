from flask import Flask, request, jsonify
from pathlib import Path
import os, json, hashlib, tempfile, threading, math, hmac, time
from urllib.request import Request, urlopen
from urllib.parse import urlencode

app = Flask(__name__)
app.config['MAX_CONTENT_LENGTH'] = 2 * 1024 * 1024
DATA_FILE = Path(os.environ.get('TRAVELMAP_DATA', str(Path(__file__).with_name('data.json'))))
SETTINGS = Path(os.environ.get('TRAVELMAP_SETTINGS', '/opt/project/.travelmap-settings.json'))
PASSWORD = json.loads(SETTINGS.read_text())['password'] if SETTINGS.exists() else os.environ.get('TRAVELMAP_PASSWORD', '')
lock = threading.Lock()
search_lock = threading.Lock()
cache = {}
last_search = 0

def revision(raw):
    return hashlib.sha256(raw).hexdigest()

def authorized():
    return bool(PASSWORD) and hmac.compare_digest(request.headers.get('X-Edit-Password', '').encode(), PASSWORD.encode())

@app.after_request
def headers(response):
    response.headers['Cache-Control'] = 'no-store'
    response.headers['X-Content-Type-Options'] = 'nosniff'
    return response

@app.get('/api/places')
def places():
    with lock:
        raw = DATA_FILE.read_bytes()
    return jsonify(places=json.loads(raw), revision=revision(raw))

@app.post('/api/auth')
def auth():
    return (jsonify(ok=True), 200) if authorized() else (jsonify(error='Неверный пароль'), 403)

@app.post('/api/places')
def save():
    if not authorized():
        return jsonify(error='Неверный пароль. Войдите в режим редактирования заново.'), 403
    body = request.get_json(silent=True)
    if not isinstance(body, dict) or not isinstance(body.get('places'), list) or len(body['places']) > 10000:
        return jsonify(error='Некорректный список мест'), 400
    for place in body['places']:
        if not isinstance(place, dict) or not isinstance(place.get('name'), str) or not 1 <= len(place['name'].strip()) <= 200:
            return jsonify(error='Укажите название места, до 200 символов'), 400
        for key, limit in [('latitude', 90), ('longitude', 180)]:
            value = place.get(key)
            if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or abs(value) > limit:
                return jsonify(error='Некорректные координаты'), 400
        for key, limit in [('note', 2000), ('date', 10)]:
            if key in place and (not isinstance(place[key], str) or len(place[key]) > limit):
                return jsonify(error='Слишком длинная заметка или дата'), 400
    with lock:
        old = DATA_FILE.read_bytes()
        if body.get('revision') != revision(old):
            return jsonify(error='Карта изменена в другой вкладке. Обновите страницу перед сохранением.'), 409
        raw = json.dumps(body['places'], ensure_ascii=False, indent=2).encode()
        fd, name = tempfile.mkstemp(dir=DATA_FILE.parent, prefix='.places-')
        try:
            with os.fdopen(fd, 'wb') as output:
                output.write(raw)
                output.flush()
                os.fsync(output.fileno())
            os.chmod(name, 0o644)
            os.replace(name, DATA_FILE)
        finally:
            if os.path.exists(name):
                os.unlink(name)
    return jsonify(ok=True, revision=revision(raw))

@app.get('/api/search')
def search():
    global last_search
    if not authorized():
        return jsonify(error='Сначала включите режим редактирования'), 403
    query = request.args.get('q', '').strip()
    if not 2 <= len(query) <= 200:
        return jsonify(error='Введите от 2 до 200 символов'), 400
    with search_lock:
        if query in cache:
            return jsonify(cache[query])
        if time.monotonic() - last_search < 1.1:
            return jsonify(error='Подождите секунду перед следующим поиском'), 429
        last_search = time.monotonic()
        url = os.environ.get('TRAVELMAP_GEOCODER', 'https://nominatim.openstreetmap.org/search')
        url += '?' + urlencode(dict(q=query, format='json', limit=5, **{'accept-language': 'ru'}))
        try:
            req = Request(url, headers={'User-Agent': 'Sniper541PersonalTravelMap/2.0 (https://sniper541.com/map/)'})
            with urlopen(req, timeout=8) as response:
                results = json.load(response)
            data = [dict(name=p['display_name'], latitude=float(p['lat']), longitude=float(p['lon'])) for p in results]
            if len(cache) >= 300:
                cache.clear()
            cache[query] = data
            return jsonify(data)
        except Exception:
            return jsonify(error='Поиск временно недоступен. Выберите точку на карте.'), 502

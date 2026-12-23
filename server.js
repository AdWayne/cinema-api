// REST API кинотеатра. Хранилище: JSON-файл (data.json), без внешней БД.
const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const API_KEY = process.env.API_KEY || 'cinema-secret-key'; // заголовок X-API-Key
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data.json');

const seed = () => ({
  seq: { film: 5, hall: 3, session: 4, ticket: 1 },
  films: [
    { id: 1, title: 'Интерстеллар', genre: 'Фантастика', durationMin: 169, ageLimit: 12, rating: 8.6 },
    { id: 2, title: 'Начало', genre: 'Фантастика', durationMin: 148, ageLimit: 12, rating: 8.7 },
    { id: 3, title: 'Король Лев', genre: 'Мультфильм', durationMin: 118, ageLimit: 0, rating: 8.5 },
    { id: 4, title: 'Джокер', genre: 'Драма', durationMin: 122, ageLimit: 18, rating: 8.4 }
  ],
  halls: [
    { id: 1, name: 'Зал 1 (IMAX)', seats: 120 },
    { id: 2, name: 'Зал 2', seats: 80 }
  ],
  sessions: [
    { id: 1, filmId: 1, hallId: 1, startTime: '2026-12-20T18:00:00', price: 3500 },
    { id: 2, filmId: 2, hallId: 2, startTime: '2026-12-20T20:30:00', price: 2800 },
    { id: 3, filmId: 3, hallId: 2, startTime: '2026-12-21T12:00:00', price: 2000 }
  ],
  tickets: []
});

let db;
function load() {
  try { db = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); }
  catch { db = seed(); save(); }
}
function save() {
  try { fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2)); } catch (e) { console.error('save failed', e.message); }
}
load();

const app = express();
app.use(cors());
app.use(express.json());

// --- Авторизация по ключу (кроме /health и корня) ---
app.get('/', (req, res) => res.json({ service: 'cinema-api', status: 'ok', docs: '/api/films, /api/halls, /api/sessions, /api/tickets' }));
app.get('/health', (req, res) => res.json({ status: 'ok', time: new Date().toISOString() }));
// --- Документация Swagger (открыта без ключа) ---
app.get('/openapi.yaml', (req, res) => res.type('text/yaml; charset=utf-8').sendFile(path.join(__dirname, 'openapi.yaml')));
app.get('/docs', (req, res) => res.type('html').send(`<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><title>Cinema API — документация</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css"></head>
<body><div id="swagger"></div>
<script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
<script>SwaggerUIBundle({ url: '/openapi.yaml', dom_id: '#swagger' });</script>
</body></html>`));

app.use('/api', (req, res, next) => {
  if (req.get('X-API-Key') !== API_KEY) return res.status(401).json({ error: 'Неверный или отсутствует X-API-Key' });
  next();
});

const err = (res, code, msg) => res.status(code).json({ error: msg });

// --- Универсальный CRUD для справочников ---
function crud(name, key, required, validate) {
  const base = `/api/${name}`;
  app.get(base, (req, res) => res.json(db[name]));
  app.get(`${base}/:id`, (req, res) => {
    const it = db[name].find(x => x.id === +req.params.id);
    it ? res.json(it) : err(res, 404, 'Не найдено');
  });
  app.post(base, (req, res) => {
    for (const f of required) if (req.body[f] === undefined || req.body[f] === '') return err(res, 400, `Поле «${f}» обязательно`);
    const bad = validate && validate(req.body);
    if (bad) return err(res, 400, bad);
    const it = { id: db.seq[key]++, ...req.body };
    db[name].push(it); save();
    res.status(201).json(it);
  });
  app.put(`${base}/:id`, (req, res) => {
    const i = db[name].findIndex(x => x.id === +req.params.id);
    if (i < 0) return err(res, 404, 'Не найдено');
    const bad = validate && validate({ ...db[name][i], ...req.body });
    if (bad) return err(res, 400, bad);
    db[name][i] = { ...db[name][i], ...req.body, id: db[name][i].id };
    save(); res.json(db[name][i]);
  });
  app.delete(`${base}/:id`, (req, res) => {
    const i = db[name].findIndex(x => x.id === +req.params.id);
    if (i < 0) return err(res, 404, 'Не найдено');
    db[name].splice(i, 1); save(); res.status(204).end();
  });
}

crud('films', 'film', ['title', 'durationMin']);
crud('halls', 'hall', ['name', 'seats']);
crud('sessions', 'session', ['filmId', 'hallId', 'startTime', 'price'], b => {
  if (!db.films.some(f => f.id === +b.filmId)) return 'Фильм не найден';
  if (!db.halls.some(h => h.id === +b.hallId)) return 'Зал не найден';
  if (isNaN(Date.parse(b.startTime))) return 'Некорректная дата startTime';
});

// --- Билеты: продажа с контролем свободных мест (не уходит в минус) ---
app.get('/api/tickets', (req, res) => {
  const sid = req.query.sessionId ? +req.query.sessionId : null;
  res.json(sid ? db.tickets.filter(t => t.sessionId === sid) : db.tickets);
});

app.get('/api/sessions/:id/availability', (req, res) => {
  const s = db.sessions.find(x => x.id === +req.params.id);
  if (!s) return err(res, 404, 'Сеанс не найден');
  const hall = db.halls.find(h => h.id === s.hallId);
  const sold = db.tickets.filter(t => t.sessionId === s.id && !t.refunded).length;
  res.json({ sessionId: s.id, seats: hall.seats, sold, free: hall.seats - sold });
});

app.post('/api/tickets', (req, res) => {
  const { sessionId, seat, customer, externalId } = req.body;
  if (!sessionId || !seat) return err(res, 400, 'Нужны sessionId и seat');
  const s = db.sessions.find(x => x.id === +sessionId);
  if (!s) return err(res, 404, 'Сеанс не найден');
  // идемпотентность: повторная отправка того же документа 1С не создаёт дубль
  if (externalId) {
    const dup = db.tickets.find(t => t.externalId === externalId);
    if (dup) return res.status(200).json(dup);
  }
  if (db.tickets.some(t => t.sessionId === s.id && t.seat === String(seat) && !t.refunded))
    return err(res, 409, `Место ${seat} уже занято`);
  const hall = db.halls.find(h => h.id === s.hallId);
  const sold = db.tickets.filter(t => t.sessionId === s.id && !t.refunded).length;
  if (sold >= hall.seats) return err(res, 409, 'Свободных мест нет');
  const t = { id: db.seq.ticket++, sessionId: s.id, seat: String(seat), customer: customer || '', price: s.price,
              externalId: externalId || null, refunded: false, createdAt: new Date().toISOString() };
  db.tickets.push(t); save();
  res.status(201).json(t);
});

app.post('/api/tickets/:id/refund', (req, res) => {
  const t = db.tickets.find(x => x.id === +req.params.id);
  if (!t) return err(res, 404, 'Билет не найден');
  t.refunded = true; save(); res.json(t);
});

// Сводка продаж для отчётов/проверки
app.get('/api/stats', (req, res) => {
  const active = db.tickets.filter(t => !t.refunded);
  res.json({ ticketsSold: active.length, revenue: active.reduce((s, t) => s + t.price, 0) });
});

app.use((req, res) => err(res, 404, 'Маршрут не найден'));

if (require.main === module) app.listen(PORT, () => console.log(`cinema-api on :${PORT}`));
module.exports = app;

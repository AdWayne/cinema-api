# Cinema REST API

Запуск (Node.js 18+, зависимостей нет):

```powershell
node server.js
```

Адрес `http://localhost:3000/api`. Заголовок `X-API-Key: cinema-secret` (меняется переменной `API_KEY`). Без ключа открыт только `/api/health`.
Данные хранятся в `data.json` (создаётся при первом запуске с демо-данными). Формат — JSON, UTF-8, даты ISO 8601.

| Метод | URL | Назначение |
|---|---|---|
| GET | /api/health | проверка |
| GET | /api/genres, /api/halls | справочники |
| GET/POST | /api/movies | список (?active=true&genre=) / создать |
| GET/PUT/DELETE | /api/movies/{code} | фильм |
| GET/POST | /api/sessions | список (?date=YYYY-MM-DD&movie=) / создать сеанс |
| GET | /api/sessions/{code}, /api/sessions/{code}/seats | сеанс, занятые места |
| GET/POST | /api/tickets | список (?session=&date=) / продать билет |
| GET/DELETE | /api/tickets/{code} | билет / возврат |
| GET | /api/stats/revenue | выручка (?date=) — для сверки с отчётом 1С |

Ошибки: `{"error":"..."}` с кодами 400 / 401 / 404 / 409 (занято место, зал занят).

Пример продажи билета:

```json
POST /api/tickets
{ "code": "T-1C-000123", "sessionCode": "S001", "row": 3, "seat": 7, "customer": "Айдос" }
```

`code` можно передать из 1С (номер документа) — тогда повторная отправка даёт 409, а не дубль.

Тест: запустить сервер и `node test.js`.

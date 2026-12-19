process.env.DATA_FILE = require('path').join(require('os').tmpdir(), 'cinema-test-' + Date.now() + '.json');
const app = require('./server');
const assert = require('assert');
const srv = app.listen(0, async () => {
  const base = `http://localhost:${srv.address().port}`;
  const H = { 'X-API-Key': 'cinema-secret-key', 'Content-Type': 'application/json' };
  const call = async (m, p, b) => { const r = await fetch(base + p, { method: m, headers: H, body: b && JSON.stringify(b) });
    return { s: r.status, j: r.status === 204 ? null : await r.json() }; };
  try {
    assert.equal((await fetch(base + '/api/films')).status, 401);
    assert.equal((await call('GET', '/api/films')).j.length, 4);
    const f = await call('POST', '/api/films', { title: 'Тест', durationMin: 100 });
    assert.equal(f.s, 201);
    assert.equal((await call('POST', '/api/films', { title: 'x' })).s, 400);
    // 2 места в зале -> проверим занятость и идемпотентность
    const t1 = await call('POST', '/api/tickets', { sessionId: 1, seat: 'A1', externalId: 'doc-1' });
    assert.equal(t1.s, 201);
    assert.equal((await call('POST', '/api/tickets', { sessionId: 1, seat: 'A1', externalId: 'doc-1' })).j.id, t1.j.id);
    assert.equal((await call('POST', '/api/tickets', { sessionId: 1, seat: 'A1' })).s, 409);
    assert.equal((await call('GET', '/api/sessions/1/availability')).j.free, 119);
    await call('POST', `/api/tickets/${t1.j.id}/refund`);
    assert.equal((await call('GET', '/api/sessions/1/availability')).j.free, 120);
    console.log('ALL TESTS PASSED');
  } catch (e) { console.error('FAIL', e); process.exitCode = 1; }
  srv.close();
});

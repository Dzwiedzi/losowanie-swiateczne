const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createApp } = require('../src/server');

async function startTestServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'losowanie-test-'));
  const prevPw = process.env.ADMIN_PASSWORD;
  process.env.ADMIN_PASSWORD = 'tajne-haslo-testowe';
  const { server } = createApp({ dataDir: tmpDir });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  return {
    baseUrl,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      fs.rmSync(tmpDir, { recursive: true, force: true });
      if (prevPw === undefined) delete process.env.ADMIN_PASSWORD;
      else process.env.ADMIN_PASSWORD = prevPw;
    },
  };
}

test('full admin setup, household draw, and participant reveal flow', async () => {
  const srv = await startTestServer();
  try {
    // 1. Healthcheck & pages
    const healthRes = await fetch(`${srv.baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    assert.deepEqual(await healthRes.json(), { status: 'ok' });

    const homeRes = await fetch(`${srv.baseUrl}/`);
    assert.equal(homeRes.status, 200);
    const homeHtml = await homeRes.text();
    assert.match(homeHtml, /christmas-tree/);

    const adminPageRes = await fetch(`${srv.baseUrl}/admin`);
    assert.equal(adminPageRes.status, 200);

    // 2. Unauthenticated admin access rejected
    const unauthState = await fetch(`${srv.baseUrl}/api/admin/state`);
    assert.equal(unauthState.status, 401);

    // 3. Wrong password rejected
    const badLogin = await fetch(`${srv.baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'zle' }),
    });
    assert.equal(badLogin.status, 401);

    // 4. Correct login sets cookie
    const loginRes = await fetch(`${srv.baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'tajne-haslo-testowe' }),
    });
    assert.equal(loginRes.status, 200);
    const cookie = loginRes.headers.get('set-cookie').split(';')[0];
    assert.match(cookie, /^losowanie_admin=/);

    const authHeaders = {
      'Content-Type': 'application/json',
      Cookie: cookie,
    };

    // 5. Update settings with budget note
    const setRes = await fetch(`${srv.baseUrl}/api/admin/settings`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        title: 'Święta u Kowalskich',
        budgetNote: 'Budżet: 100 zł',
      }),
    });
    assert.equal(setRes.status, 200);

    // 6. Create two households
    const h1 = await (
      await fetch(`${srv.baseUrl}/api/admin/households`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ name: 'Dom Kasi i Tomka' }),
      })
    ).json();

    const h2 = await (
      await fetch(`${srv.baseUrl}/api/admin/households`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ name: 'Dom Babci' }),
      })
    ).json();

    // 7. Add participants
    const people = [
      { name: 'Kasia', householdId: h1.household.id },
      { name: 'Tomek', householdId: h1.household.id },
      { name: 'Babcia Zosia', householdId: h2.household.id },
      { name: 'Dziadek Jan', householdId: h2.household.id },
    ];
    for (const p of people) {
      const pRes = await fetch(`${srv.baseUrl}/api/admin/participants`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify(p),
      });
      assert.equal(pRes.status, 201);
    }

    // 8. Run draw
    const drawRes = await fetch(`${srv.baseUrl}/api/admin/draw`, {
      method: 'POST',
      headers: authHeaders,
    });
    assert.equal(drawRes.status, 200);
    const drawState = await drawRes.json();
    assert.equal(drawState.draw.assignments.length, 4);

    // Spoilers must be hidden by default
    for (const a of drawState.draw.assignments) {
      assert.equal(a.receiverName, undefined);
      assert.equal(a.viewedAt, null);
    }

    // 9. Reveal using lowercase code without hyphen
    const sample = drawState.draw.assignments[0];
    const looseCode = sample.codePlain.replace('-', '').toLowerCase();

    const revealRes = await fetch(`${srv.baseUrl}/api/reveal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: looseCode }),
    });
    assert.equal(revealRes.status, 200);
    const revealData = await revealRes.json();
    assert.equal(revealData.giverName, sample.giverName);
    assert.equal(revealData.budgetNote, 'Budżet: 100 zł');
    assert.notEqual(revealData.receiverName, sample.giverName);

    // Must not have drawn from the same household
    if (sample.giverName === 'Kasia' || sample.giverName === 'Tomek') {
      assert.ok(['Babcia Zosia', 'Dziadek Jan'].includes(revealData.receiverName));
    } else {
      assert.ok(['Kasia', 'Tomek'].includes(revealData.receiverName));
    }

    // 10. Admin state now marks this participant as viewed and can inspect pairs if requested
    const stateWithPairs = await (
      await fetch(`${srv.baseUrl}/api/admin/state?includePairs=1`, { headers: authHeaders })
    ).json();
    const updated = stateWithPairs.draw.assignments.find((a) => a.giverId === sample.giverId);
    assert.ok(updated.viewedAt);
    assert.equal(updated.receiverName, revealData.receiverName);

    // 11. Invalid code returns 404
    const badReveal = await fetch(`${srv.baseUrl}/api/reveal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'ZZZZ-ZZZZ' }),
    });
    assert.equal(badReveal.status, 404);
  } finally {
    await srv.close();
  }
});

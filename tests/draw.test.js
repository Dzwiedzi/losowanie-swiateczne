const test = require('node:test');
const assert = require('node:assert/strict');
const {
  generateDraw,
  validateDrawFeasibility,
  normalizeCode,
  hashCode,
} = require('../src/draw');

test('normalizeCode strips spaces/hyphens and uppercases', () => {
  assert.equal(normalizeCode('  k7m9-p4x2 '), 'K7M9P4X2');
  assert.equal(normalizeCode('abcd 1234'), 'ABCD1234');
  assert.equal(hashCode('k7m9-p4x2'), hashCode('K7M9P4X2'));
});

test('validateDrawFeasibility rejects fewer than 2 participants', () => {
  const res = validateDrawFeasibility([{ id: '1', name: 'Jan', householdId: null }], []);
  assert.equal(res.ok, false);
});

test('validateDrawFeasibility rejects oversized household', () => {
  const households = [
    { id: 'h1', name: 'Kowalscy' },
    { id: 'h2', name: 'Nowakowie' },
  ];
  const participants = [
    { id: '1', name: 'Mama', householdId: 'h1' },
    { id: '2', name: 'Tata', householdId: 'h1' },
    { id: '3', name: 'Syn', householdId: 'h1' },
    { id: '4', name: 'Córka', householdId: 'h1' },
    { id: '5', name: 'Ciocia', householdId: 'h2' },
    { id: '6', name: 'Wujek', householdId: 'h2' },
  ];
  const res = validateDrawFeasibility(participants, households);
  assert.equal(res.ok, false);
  assert.match(res.error, /Kowalscy/);
});

test('generateDraw produces valid bijection respecting household boundaries across many trials', () => {
  const households = [
    { id: 'h1', name: 'Dom Anny i Piotra' },
    { id: 'h2', name: 'Dom Kasi i Marka' },
    { id: 'h3', name: 'Dom Babci' },
  ];
  const participants = [
    { id: 'p1', name: 'Anna', householdId: 'h1' },
    { id: 'p2', name: 'Piotr', householdId: 'h1' },
    { id: 'p3', name: 'Zosia', householdId: 'h1' },
    { id: 'p4', name: 'Kasia', householdId: 'h2' },
    { id: 'p5', name: 'Marek', householdId: 'h2' },
    { id: 'p6', name: 'Tomek', householdId: 'h2' },
    { id: 'p7', name: 'Babcia', householdId: 'h3' },
    { id: 'p8', name: 'Wujek Adam', householdId: null },
  ];

  const byId = new Map(participants.map((p) => [p.id, p]));

  for (let trial = 0; trial < 50; trial++) {
    const assignments = generateDraw(participants, households);
    assert.equal(assignments.length, participants.length);

    const givers = new Set();
    const receivers = new Set();
    const codes = new Set();

    for (const a of assignments) {
      assert.notEqual(a.giverId, a.receiverId);
      const giver = byId.get(a.giverId);
      const receiver = byId.get(a.receiverId);
      if (giver.householdId && receiver.householdId) {
        assert.notEqual(giver.householdId, receiver.householdId);
      }
      givers.add(a.giverId);
      receivers.add(a.receiverId);
      codes.add(normalizeCode(a.codePlain));
      assert.match(a.codePlain, /^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    }

    assert.equal(givers.size, participants.length);
    assert.equal(receivers.size, participants.length);
    assert.equal(codes.size, participants.length);
  }
});

test('generateDraw works on tight balanced 2-household family (3 vs 3)', () => {
  const households = [
    { id: 'h1', name: 'Dom 1' },
    { id: 'h2', name: 'Dom 2' },
  ];
  const participants = [
    { id: '1', name: 'A1', householdId: 'h1' },
    { id: '2', name: 'A2', householdId: 'h1' },
    { id: '3', name: 'A3', householdId: 'h1' },
    { id: '4', name: 'B1', householdId: 'h2' },
    { id: '5', name: 'B2', householdId: 'h2' },
    { id: '6', name: 'B3', householdId: 'h2' },
  ];

  const assignments = generateDraw(participants, households);
  assert.equal(assignments.length, 6);
  const byId = new Map(participants.map((p) => [p.id, p]));
  for (const a of assignments) {
    assert.notEqual(byId.get(a.giverId).householdId, byId.get(a.receiverId).householdId);
  }
});

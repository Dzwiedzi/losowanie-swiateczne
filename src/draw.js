const crypto = require('node:crypto');

// Alphabet without visually ambiguous characters (0/O, 1/I/L)
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/**
 * Normalizes a user-entered private access code by removing non-alphanumeric characters
 * and converting to uppercase.
 * @param {string} raw
 * @returns {string}
 */
function normalizeCode(raw) {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/**
 * Generates a formatted 8-character code like "K7M9-P4X2".
 * @returns {string}
 */
function generatePrivateCode() {
  let chars = '';
  for (let i = 0; i < 8; i++) {
    chars += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
  }
  return `${chars.slice(0, 4)}-${chars.slice(4)}`;
}

/**
 * Hashes a normalized access code with SHA-256.
 * @param {string} code
 * @returns {string}
 */
function hashCode(code) {
  const normalized = normalizeCode(code);
  return crypto.createHash('sha256').update(normalized, 'utf8').digest('hex');
}

/**
 * Shuffles an array in place using cryptographically strong random integers.
 * @template T
 * @param {T[]} arr
 * @returns {T[]}
 */
function cryptoShuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Validates whether a draw is mathematically possible given participants and households.
 * @param {Array<{id: string, name: string, householdId: string|null}>} participants
 * @param {Array<{id: string, name: string}>} households
 * @returns {{ ok: boolean, error?: string, largestHousehold?: { name: string, count: number } }}
 */
function validateDrawFeasibility(participants, households = []) {
  if (!Array.isArray(participants) || participants.length < 2) {
    return {
      ok: false,
      error: 'Do losowania potrzeba co najmniej 2 uczestników.',
    };
  }

  const householdMap = new Map(households.map((h) => [h.id, h.name]));
  const counts = new Map();

  for (const p of participants) {
    if (!p.householdId) continue;
    counts.set(p.householdId, (counts.get(p.householdId) || 0) + 1);
  }

  const total = participants.length;
  for (const [hId, count] of counts.entries()) {
    const outsideCount = total - count;
    if (count > outsideCount) {
      const hName = householdMap.get(hId) || 'Wybrana rodzina';
      return {
        ok: false,
        error: `Rodzina "${hName}" ma ${count} os., a poza nią jest tylko ${outsideCount} os. Dodaj więcej osób z innych domów lub zmniejsz tę grupę.`,
        largestHousehold: { name: hName, count },
      };
    }
  }

  return { ok: true };
}

/**
 * Checks whether giver can draw receiver (not self, not same non-empty household).
 * @param {{id: string, householdId: string|null}} giver
 * @param {{id: string, householdId: string|null}} receiver
 * @returns {boolean}
 */
function canDraw(giver, receiver) {
  if (giver.id === receiver.id) return false;
  if (giver.householdId && receiver.householdId && giver.householdId === receiver.householdId) {
    return false;
  }
  return true;
}

/**
 * Computes a valid Secret Santa assignment for all participants using MRV-ordered
 * randomized backtracking with forward checking.
 *
 * @param {Array<{id: string, name: string, householdId: string|null}>} participants
 * @param {Array<{id: string, name: string}>} households
 * @returns {Array<{giverId: string, giverName: string, receiverId: string, receiverName: string, householdName: string, codePlain: string, codeHash: string, viewedAt: null, viewCount: number}>}
 */
function generateDraw(participants, households = []) {
  const feasibility = validateDrawFeasibility(participants, households);
  if (!feasibility.ok) {
    throw new Error(feasibility.error);
  }

  const householdNames = new Map(households.map((h) => [h.id, h.name]));
  const n = participants.length;

  // Build randomized valid candidate lists per giver
  const candidatesByIdx = participants.map((giver) => {
    const valid = [];
    for (let j = 0; j < n; j++) {
      if (canDraw(giver, participants[j])) {
        valid.push(j);
      }
    }
    return cryptoShuffle(valid);
  });

  // Order givers by fewest valid candidates first (MRV), breaking ties randomly
  const order = cryptoShuffle(Array.from({ length: n }, (_, i) => i)).sort(
    (a, b) => candidatesByIdx[a].length - candidatesByIdx[b].length
  );

  const assignedReceiver = new Array(n).fill(-1);
  const usedReceiver = new Array(n).fill(false);

  // Forward-check: ensure no remaining unassigned giver runs out of available receivers
  function hasRemainingCandidate(step) {
    for (let s = step + 1; s < n; s++) {
      const gIdx = order[s];
      let hasOne = false;
      for (const rIdx of candidatesByIdx[gIdx]) {
        if (!usedReceiver[rIdx]) {
          hasOne = true;
          break;
        }
      }
      if (!hasOne) return false;
    }
    return true;
  }

  function solve(step) {
    if (step === n) return true;
    const gIdx = order[step];
    for (const rIdx of candidatesByIdx[gIdx]) {
      if (usedReceiver[rIdx]) continue;
      assignedReceiver[gIdx] = rIdx;
      usedReceiver[rIdx] = true;
      if (hasRemainingCandidate(step) && solve(step + 1)) {
        return true;
      }
      usedReceiver[rIdx] = false;
      assignedReceiver[gIdx] = -1;
    }
    return false;
  }

  if (!solve(0)) {
    throw new Error('Nie udało się znaleźć poprawnego losowania dla podanych ograniczeń rodzinnych.');
  }

  const usedCodes = new Set();
  return participants.map((giver, idx) => {
    const receiver = participants[assignedReceiver[idx]];
    let codePlain = generatePrivateCode();
    let normalized = normalizeCode(codePlain);
    while (usedCodes.has(normalized)) {
      codePlain = generatePrivateCode();
      normalized = normalizeCode(codePlain);
    }
    usedCodes.add(normalized);

    return {
      giverId: giver.id,
      giverName: giver.name,
      receiverId: receiver.id,
      receiverName: receiver.name,
      householdName: giver.householdId ? householdNames.get(giver.householdId) || '' : '',
      codePlain,
      codeHash: hashCode(codePlain),
      viewedAt: null,
      viewCount: 0,
    };
  });
}

module.exports = {
  normalizeCode,
  generatePrivateCode,
  hashCode,
  validateDrawFeasibility,
  canDraw,
  generateDraw,
};

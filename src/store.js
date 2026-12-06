const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const HOUSEHOLD_COLORS = [
  '#C94A4A', // cranberry
  '#3A8A68', // spruce green
  '#D49B42', // warm gold
  '#5C7DA8', // winter blue
  '#A65E7E', // plum berry
  '#C4703F', // cinnamon
  '#568E87', // frosted teal
  '#8C72B0', // twilight violet
];

function createDefaultState() {
  return {
    settings: {
      title: process.env.EVENT_TITLE || 'Rodzinne Losowanie Prezentów',
      subtitle: 'Wpisz swoje prywatne hasło, aby otworzyć świąteczną kopertę.',
      budgetNote: '',
    },
    households: [],
    participants: [],
    draw: null,
  };
}

class DrawStore {
  /**
   * @param {string} dataDir
   */
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.stateFile = path.join(dataDir, 'state.json');
    fs.mkdirSync(this.dataDir, { recursive: true });
    this.state = this.load();
  }

  /**
   * Loads state from disk or initializes a clean default state.
   */
  load() {
    if (!fs.existsSync(this.stateFile)) {
      const initial = createDefaultState();
      this.save(initial);
      return initial;
    }

    const raw = fs.readFileSync(this.stateFile, 'utf8');
    const parsed = JSON.parse(raw);
    const defaults = createDefaultState();

    return {
      settings: { ...defaults.settings, ...(parsed.settings || {}) },
      households: Array.isArray(parsed.households) ? parsed.households : [],
      participants: Array.isArray(parsed.participants) ? parsed.participants : [],
      draw: parsed.draw || null,
    };
  }

  /**
   * Atomically writes the state JSON file using write-then-rename.
   * @param {object} nextState
   */
  save(nextState = this.state) {
    this.state = nextState;
    const tmpFile = `${this.stateFile}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(this.state, null, 2), 'utf8');
    fs.renameSync(tmpFile, this.stateFile);
  }

  getPublicInfo() {
    const draw = this.state.draw;
    return {
      title: this.state.settings.title,
      subtitle: this.state.settings.subtitle,
      budgetNote: this.state.settings.budgetNote,
      hasDraw: Boolean(draw && Array.isArray(draw.assignments) && draw.assignments.length > 0),
      participantCount: draw?.assignments?.length || this.state.participants.length,
    };
  }

  getAdminState(includePairs = false) {
    const draw = this.state.draw;
    return {
      settings: this.state.settings,
      households: this.state.households,
      participants: this.state.participants,
      draw: draw
        ? {
            createdAt: draw.createdAt,
            assignments: draw.assignments.map((a) => ({
              giverId: a.giverId,
              giverName: a.giverName,
              householdName: a.householdName,
              codePlain: a.codePlain,
              viewedAt: a.viewedAt,
              viewCount: a.viewCount || 0,
              ...(includePairs ? { receiverName: a.receiverName } : {}),
            })),
          }
        : null,
    };
  }

  updateSettings({ title, subtitle, budgetNote }) {
    if (typeof title === 'string' && title.trim()) {
      this.state.settings.title = title.trim().slice(0, 120);
    }
    if (typeof subtitle === 'string') {
      this.state.settings.subtitle = subtitle.trim().slice(0, 240);
    }
    if (typeof budgetNote === 'string') {
      this.state.settings.budgetNote = budgetNote.trim().slice(0, 240);
    }
    this.save();
    return this.state.settings;
  }

  addHousehold(name) {
    const clean = typeof name === 'string' ? name.trim() : '';
    if (!clean) {
      throw new Error('Podaj nazwę rodziny lub domu.');
    }
    if (this.state.households.some((h) => h.name.toLowerCase() === clean.toLowerCase())) {
      throw new Error('Taka rodzina już istnieje.');
    }
    const color = HOUSEHOLD_COLORS[this.state.households.length % HOUSEHOLD_COLORS.length];
    const household = {
      id: `h_${crypto.randomBytes(5).toString('hex')}`,
      name: clean.slice(0, 80),
      color,
    };
    this.state.households.push(household);
    this.save();
    return household;
  }

  deleteHousehold(householdId) {
    const idx = this.state.households.findIndex((h) => h.id === householdId);
    if (idx === -1) {
      throw new Error('Nie znaleziono wskazanej rodziny.');
    }
    this.state.households.splice(idx, 1);
    for (const p of this.state.participants) {
      if (p.householdId === householdId) {
        p.householdId = null;
      }
    }
    this.save();
  }

  addParticipant(name, householdId = null) {
    const clean = typeof name === 'string' ? name.trim() : '';
    if (!clean) {
      throw new Error('Podaj imię uczestnika.');
    }
    if (this.state.participants.some((p) => p.name.toLowerCase() === clean.toLowerCase())) {
      throw new Error(`Uczestnik "${clean}" już jest na liście.`);
    }
    const validHousehold =
      householdId && this.state.households.some((h) => h.id === householdId) ? householdId : null;

    const participant = {
      id: `p_${crypto.randomBytes(5).toString('hex')}`,
      name: clean.slice(0, 80),
      householdId: validHousehold,
    };
    this.state.participants.push(participant);
    this.save();
    return participant;
  }

  updateParticipant(participantId, { name, householdId }) {
    const participant = this.state.participants.find((p) => p.id === participantId);
    if (!participant) {
      throw new Error('Nie znaleziono uczestnika.');
    }
    if (typeof name === 'string') {
      const clean = name.trim();
      if (!clean) throw new Error('Imię nie może być puste.');
      const duplicate = this.state.participants.some(
        (p) => p.id !== participantId && p.name.toLowerCase() === clean.toLowerCase()
      );
      if (duplicate) throw new Error(`Uczestnik "${clean}" już istnieje.`);
      participant.name = clean.slice(0, 80);
    }
    if (householdId !== undefined) {
      participant.householdId =
        householdId && this.state.households.some((h) => h.id === householdId) ? householdId : null;
    }
    this.save();
    return participant;
  }

  deleteParticipant(participantId) {
    const idx = this.state.participants.findIndex((p) => p.id === participantId);
    if (idx === -1) {
      throw new Error('Nie znaleziono uczestnika.');
    }
    this.state.participants.splice(idx, 1);
    this.save();
  }

  setDraw(assignments) {
    this.state.draw = {
      createdAt: new Date().toISOString(),
      assignments,
    };
    this.save();
    return this.state.draw;
  }

  clearDraw() {
    this.state.draw = null;
    this.save();
  }

  revealByCodeHash(codeHash) {
    if (!this.state.draw || !Array.isArray(this.state.draw.assignments)) {
      return null;
    }
    const assignment = this.state.draw.assignments.find((a) => a.codeHash === codeHash);
    if (!assignment) return null;

    if (!assignment.viewedAt) {
      assignment.viewedAt = new Date().toISOString();
    }
    assignment.viewCount = (assignment.viewCount || 0) + 1;
    this.save();

    return {
      giverName: assignment.giverName,
      receiverName: assignment.receiverName,
      householdName: assignment.householdName,
      budgetNote: this.state.settings.budgetNote,
      title: this.state.settings.title,
    };
  }
}

module.exports = {
  DrawStore,
  HOUSEHOLD_COLORS,
};

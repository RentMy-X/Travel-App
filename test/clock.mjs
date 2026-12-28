// For test/beta.mjs: the app runs as if it were the moment in CLOCK.
const Real = Date, shift = Real.parse(process.env.CLOCK) - Real.now();
globalThis.Date = class extends Real {
  constructor(...a) { if (a.length) super(...a); else super(Real.now() + shift); }
  static now() { return Real.now() + shift; }
  static parse(s) { return Real.parse(s); } // its own, because Next only copies those
  static UTC(...a) { return Real.UTC(...a); }
};

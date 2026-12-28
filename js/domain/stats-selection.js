// Période + caves (port de lib/features/stats/domain/stats_selection.dart).

export const PERIOD_PRESETS = [
  { id: 'last12Months', label: '12 derniers mois' },
  { id: 'thisYear', label: 'Cette année' },
  { id: 'lastYear', label: 'Année dernière' },
  { id: 'custom', label: 'Personnalisée' },
];

const day = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** Période de dates incluses (jours entiers). */
export class DateRange {
  constructor(start, end) {
    this.start = day(start instanceof Date ? start : parseDay(start));
    this.end = day(end instanceof Date ? end : parseDay(end));
  }
  contains(d) {
    const t = day(d).getTime();
    return t >= this.start.getTime() && t <= this.end.getTime();
  }
  equals(o) {
    return o instanceof DateRange && o.start.getTime() === this.start.getTime() && o.end.getTime() === this.end.getTime();
  }
  toJSON() {
    return { start: dayString(this.start), end: dayString(this.end) };
  }
  static fromJSON(o) {
    return o && o.start && o.end ? new DateRange(parseDay(o.start), parseDay(o.end)) : null;
  }
}

/** Date locale → « AAAA-MM-JJ ». */
export function dayString(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** « AAAA-MM-JJ » (ou ISO complet) → Date locale à minuit. */
export function parseDay(s) {
  if (s instanceof Date) return day(s);
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s ?? ''));
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/**
 * Choix de l'utilisateur : période + caves.
 * `cellars === null` = toutes les caves (y compris celles ajoutées plus tard).
 */
export class StatsSelection {
  constructor({ preset = 'last12Months', customRange = null, cellars = null } = {}) {
    this.preset = preset;
    this.customRange = customRange;
    this.cellars = cellars ? new Set(cellars) : null;
  }

  range(now = new Date()) {
    const today = day(now);
    const y = today.getFullYear();
    switch (this.preset) {
      case 'last12Months':
        return new DateRange(new Date(y - 1, today.getMonth(), today.getDate() + 1), today);
      case 'thisYear':
        return new DateRange(new Date(y, 0, 1), today);
      case 'lastYear':
        return new DateRange(new Date(y - 1, 0, 1), new Date(y - 1, 11, 31));
      default:
        return this.customRange ?? new DateRange(today, today);
    }
  }

  /** Caves effectivement retenues parmi celles qui existent. */
  effectiveCellars(available) {
    return this.cellars === null ? new Set(available) : new Set([...available].filter((c) => this.cellars.has(c)));
  }

  copyWith({ preset, customRange, cellars, allCellars = false } = {}) {
    return new StatsSelection({
      preset: preset ?? this.preset,
      customRange: customRange ?? this.customRange,
      cellars: allCellars ? null : (cellars ?? this.cellars),
    });
  }

  /** Coche / décoche une cave ; revient à « toutes » si tout est coché. */
  toggleCellar(name, available) {
    const next = this.effectiveCellars(available);
    if (next.has(name)) next.delete(name); else next.add(name);
    return next.size === available.length ? this.copyWith({ allCellars: true }) : this.copyWith({ cellars: next });
  }

  toJSON() {
    return {
      preset: this.preset,
      ...(this.customRange ? this.customRange.toJSON() : {}),
      ...(this.cellars ? { cellars: [...this.cellars] } : {}),
    };
  }

  static fromJSON(m) {
    if (!m || typeof m !== 'object') return new StatsSelection();
    const preset = PERIOD_PRESETS.some((p) => p.id === m.preset) ? m.preset : 'last12Months';
    return new StatsSelection({
      preset,
      customRange: DateRange.fromJSON(m),
      cellars: Array.isArray(m.cellars) ? m.cellars : null,
    });
  }
}

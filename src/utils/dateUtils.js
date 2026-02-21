/**
 * Ensure a date falls on a weekday (Mon–Fri).
 * Saturday -> previous Friday; Sunday -> next Monday.
 * @param {Date|string|number|null|undefined} val - Date value
 * @returns {Date|null} Date on a weekday, or null if input invalid
 */
export function toWeekdayDate(val) {
  if (val == null) return null;
  const d = val instanceof Date ? val : new Date(val);
  if (isNaN(d.getTime())) return null;
  const day = d.getDay(); // 0 = Sunday, 6 = Saturday
  if (day === 0) {
    const m = new Date(d);
    m.setDate(m.getDate() + 1);
    return m;
  }
  if (day === 6) {
    const m = new Date(d);
    m.setDate(m.getDate() - 1);
    return m;
  }
  return d;
}

/**
 * Return ISO date string (YYYY-MM-DD) for a date, adjusted to a weekday.
 * @param {Date|string|number|null|undefined} val - Date value
 * @returns {string|null} ISO date string or null
 */
export function toWeekdayISO(val) {
  const d = toWeekdayDate(val);
  if (!d) return null;
  return d.toISOString().slice(0, 10);
}

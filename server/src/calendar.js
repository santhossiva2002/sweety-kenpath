export const slots = ['fasting', 'breakfast', 'lunch', 'dinner'];

export const slotLabel = {
  fasting: 'Morning (fasting)',
  breakfast: 'After breakfast',
  lunch: 'After lunch',
  dinner: 'After dinner'
};

const pad = (number) => String(number).padStart(2, '0');
const leap = (year) => year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
const days = (year, month) => [
  31, leap(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31
][month - 1];

export function todayInZone(now = new Date(), timeZone = 'Asia/Kolkata') {
  const parts = new Intl.DateTimeFormat('en-GB', {
    calendar: 'gregory', numberingSystem: 'latn', timeZone,
    year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(now);
  const get = (type) => parts.find((part) => part.type === type).value;
  return `${get('year').padStart(4, '0')}-${get('month')}-${get('day')}`;
}

export function dateError(date, today) {
  if (typeof date !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(date)) {
    return 'Enter a valid date (YYYY-MM-DD).';
  }
  const [year, month, day] = date.split('-').map(Number);
  // Keep reports representable with a four-digit AD year, including the prior month.
  if (year < 2 || month < 1 || month > 12 || day < 1 || day > days(year, month)) {
    return 'Enter a valid calendar date.';
  }
  if (date > today) return 'Date cannot be in the future.';
  return null;
}

export function readingError(input, today) {
  const { date, slot, value } = input ?? {};
  if (value === undefined || value === null || value === '') return 'Please enter a glucose value.';
  if (!Number.isInteger(value) || value < 40 || value > 600) {
    return 'Value must be a whole number between 40 and 600 mg/dL.';
  }
  return dateError(date, today)
    ?? (slots.includes(slot) ? null : 'Choose one of the four reading slots.');
}

export function dateRanges(date) {
  const [year, month] = date.split('-').map(Number);
  const previousMonth = month === 1 ? 12 : month - 1;
  const previousYear = month === 1 ? year - 1 : year;
  const prefix = `${String(previousYear).padStart(4, '0')}-${pad(previousMonth)}-`;
  return {
    daily: { startDate: date, endDate: date },
    monthToDate: { startDate: `${date.slice(0, 7)}-01`, endDate: date },
    previousMonth: { startDate: `${prefix}01`, endDate: `${prefix}${days(previousYear, previousMonth)}` }
  };
}

export function makeReports(rows, ranges) {
  const entries = Object.entries(ranges).map(([name, range]) => {
    const readings = rows.filter(({ date }) => date >= range.startDate && date <= range.endDate);
    const count = readings.length;
    const values = readings.map(({ value }) => value);
    const result = {
      ...range, count,
      min: count ? Math.min(...values) : null,
      max: count ? Math.max(...values) : null,
      average: count ? Math.round(values.reduce((sum, value) => sum + value, 0) * 10 / count) / 10 : null
    };
    if (name === 'daily') result.readings = readings;
    return [name, result];
  });
  return Object.fromEntries(entries);
}

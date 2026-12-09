export const slots = [
  ['fasting', 'Morning (fasting)'],
  ['breakfast', 'After breakfast'],
  ['lunch', 'After lunch'],
  ['dinner', 'After dinner'],
];

export const slotLabel = Object.fromEntries(slots);

const dayParts = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
});

const dateDisplay = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric',
});

export function calendarToday(now = new Date()) {
  const parts = Object.fromEntries(dayParts.formatToParts(now).map(({ type, value }) => [type, value]));
  return [parts.year, parts.month, parts.day].join('-');
}

export function displayDate(date) {
  return dateDisplay.format(new Date(date + 'T00:00:00Z'));
}

export function validateReading({ date, value }, today = calendarToday()) {
  if (!date) return 'Please choose a date.';
  if (date > today) return 'Date cannot be in the future.';
  if (value.trim() === '') return 'Please enter a glucose value.';
  if (!/^\d+$/.test(value.trim())) return 'Enter a whole number between 40 and 600 mg/dL.';
  if (Number(value) < 40 || Number(value) > 600) return 'Value must be between 40 and 600 mg/dL.';
  return '';
}

export function sameDaySlot(readings, candidate, editingId) {
  return readings.some((reading) =>
    reading.date === candidate.date && reading.slot === candidate.slot && reading.id !== editingId);
}

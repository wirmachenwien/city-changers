import { z } from 'zod';

// Match scripts/handbook/book.py: missing dates are valid, bad dates are ignored.
const calendarDay = z.iso.date().refine(value => !value.startsWith('0000-'));

function optionalDay(field: string) {
  return z.unknown().optional().transform(value => {
    if (value == null || value === '') return '';
    const result = calendarDay.safeParse(value);
    if (result.success) return result.data;
    console.warn(`Ignoring invalid ${field} ${JSON.stringify(value)}; expected YYYY-MM-DD`);
    return '';
  });
}

export const publicationFields = {
  date: optionalDay('date'),
  modified: optionalDay('modified'),
};

export function orderedDates(date: string, modified: string) {
  if (date && modified && modified < date) {
    console.warn(`Ignoring modified ${modified} before publication date ${date}`);
    return { date, modified: '' };
  }
  return { date, modified };
}

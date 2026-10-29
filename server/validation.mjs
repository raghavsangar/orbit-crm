export class InputError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
export function text(value, field, max = 200, required = true) {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) {
    throw new InputError(`${field} ${required ? 'is required and' : ''} must be ${max} characters or fewer.`);
  }
  return value.trim();
}
export function choice(value, options, field) {
  if (!options.includes(value)) throw new InputError(`Choose a valid ${field}.`);
  return value;
}
export function amount(value, field = 'Deal value') {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1e12) {
    throw new InputError(`${field} must be between 0 and 1 trillion.`);
  }
  return Math.round(value * 100) / 100;
}
export function date(value, field) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) {
    throw new InputError(`Choose a valid ${field}.`);
  }
  return value;
}
export function email(value) {
  const result = text(value, 'Email', 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result)) throw new InputError('Enter a valid email address.');
  return result;
}
export function boolean(value, field) {
  if (typeof value !== 'boolean') throw new InputError(`${field} must be true or false.`);
  return value;
}

import { InputError, amount, choice, text } from './validation.mjs';

export const LOCATION_STATUSES = ['ready', 'secured', 'searching', 'unknown'];
export const AUTHORITIES = ['decision_maker', 'joint', 'researching', 'unknown'];
export const TEMPERATURE_ORDER = { Hot: 0, Warm: 1, Cold: 2, Unqualified: 3 };
export function qualify(input, budgetTarget = 25000) {
  const months = input.startInMonths ?? null;
  if (months !== null && (typeof months !== 'number' || !Number.isFinite(months) || months < 0 || months > 120)) {
    throw new InputError('Start timeline must be between 0 and 120 months.');
  }
  const budget = input.budget === null || input.budget === undefined ? null : amount(input.budget, 'Budget');
  const locationStatus = choice(input.locationStatus ?? 'unknown', LOCATION_STATUSES, 'location status');
  const decisionAuthority = choice(input.decisionAuthority ?? 'unknown', AUTHORITIES, 'decision authority');
  const temperature = months === null ? 'Unqualified' : months <= 1 ? 'Hot' : months <= 3 ? 'Warm' : 'Cold';
  const breakdown = {
    timeline: { points: { Hot: 40, Warm: 25, Cold: 10, Unqualified: 0 }[temperature], max: 40 },
    budget: { points: budget === null || budget === 0 ? 0 : budget >= budgetTarget ? 30 : budget >= budgetTarget * .5 ? 20 : 10, max: 30 },
    location: { points: { ready: 20, secured: 12, searching: 5, unknown: 0 }[locationStatus], max: 20 },
    authority: { points: { decision_maker: 10, joint: 7, researching: 3, unknown: 0 }[decisionAuthority], max: 10 },
  };
  return {
    budget, startInMonths: months, location: text(input.location ?? '', 'Location', 160, false),
    locationStatus, decisionAuthority, temperature,
    leadScore: Math.max(1, Object.values(breakdown).reduce((total, item) => total + item.points, 0)),
    scoreBreakdown: breakdown,
    qualificationComplete: months !== null && budget !== null && locationStatus !== 'unknown' && decisionAuthority !== 'unknown',
  };
}
export function prioritize(a, b) {
  return TEMPERATURE_ORDER[a.temperature] - TEMPERATURE_ORDER[b.temperature]
    || b.leadScore - a.leadScore || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
}
export function responseDueAt(temperature, createdAt = new Date().toISOString()) {
  const hours = { Hot: 4, Warm: 24, Cold: 72, Unqualified: 24 }[temperature];
  return new Date(Date.parse(createdAt) + hours * 3600000).toISOString();
}

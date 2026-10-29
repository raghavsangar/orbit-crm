import { randomUUID } from 'node:crypto';

export const STAGES = ['New lead', 'Qualified', 'Proposal', 'Negotiation', 'Won', 'Lost'];
export const OWNERS = ['Alex Morgan', 'Jamie Chen', 'Sam Taylor', 'Jordan Lee'];
export const CHECKLIST = ['Welcome email sent', 'Discovery call completed', 'Proposal shared', 'Contract signed', 'Kickoff scheduled'];

export function makeSeed() {
  const date = (days) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
  };
  const records = [
    ['Layers', 'Olivia Rhye', 'olivia@layers.example', 'Design & creative', 'Negotiation', 24500, 'High'],
    ['Sisyphus', 'Phoenix Baker', 'phoenix@sisyphus.example', 'Software & technology', 'Proposal', 18200, 'High'],
    ['Circooles', 'Lana Steiner', 'lana@circooles.example', 'Marketing & media', 'Qualified', 12800, 'Medium'],
    ['Catalog', 'Demi Wilkinson', 'demi@catalog.example', 'E-commerce', 'Proposal', 32000, 'High'],
    ['Quotient', 'Drew Cano', 'drew@quotient.example', 'Finance & consulting', 'Negotiation', 28500, 'High'],
    ['Hourglass', 'Natali Craig', 'natali@hourglass.example', 'Software & technology', 'Won', 36000, 'Medium'],
    ['Northstar', 'Orlando Diggs', 'orlando@northstar.example', 'Finance & consulting', 'New lead', 15000, 'Medium'],
    ['Luminous', 'Andi Lane', 'andi@luminous.example', 'Design & creative', 'Qualified', 22000, 'Medium'],
    ['Capsule', 'Kate Morrison', 'kate@capsule.example', 'Healthcare', 'Won', 28000, 'High'],
    ['Spherule', 'Avery Miles', 'avery@spherule.example', 'Software & technology', 'Proposal', 45000, 'High'],
    ['Wildflower', 'Taylor Woods', 'taylor@wildflower.example', 'E-commerce', 'New lead', 8500, 'Low'],
    ['Goodkind', 'Riley Park', 'riley@goodkind.example', 'Marketing & media', 'Negotiation', 16500, 'Medium'],
    ['Cloudwatch', 'Morgan Blake', 'morgan@cloudwatch.example', 'Software & technology', 'Qualified', 38000, 'High'],
    ['Brightside', 'Casey Quinn', 'casey@brightside.example', 'Design & creative', 'Won', 21500, 'Medium'],
    ['Evergreen', 'Emery Stone', 'emery@evergreen.example', 'Finance & consulting', 'New lead', 19500, 'Medium'],
    ['Outline', 'Reese Lane', 'reese@outline.example', 'Design & creative', 'Lost', 12000, 'Low'],
    ['Morrow', 'Robin James', 'robin@morrow.example', 'Healthcare', 'Won', 42000, 'High'],
    ['Daybreak', 'Cameron Bell', 'cameron@daybreak.example', 'Marketing & media', 'Qualified', 14000, 'Medium'],
    ['Aperture', 'Blair Davis', 'blair@aperture.example', 'Software & technology', 'Won', 31000, 'Medium'],
    ['Paloma', 'Sage Reed', 'sage@paloma.example', 'E-commerce', 'Proposal', 27500, 'High'],
    ['Fieldwork', 'Alex Rivera', 'alex@fieldwork.example', 'Design & creative', 'Won', 18000, 'Medium'],
    ['Waypoint', 'Jules Harper', 'jules@waypoint.example', 'Finance & consulting', 'New lead', 41000, 'High'],
    ['Kindred', 'Skyler Ross', 'skyler@kindred.example', 'Healthcare', 'Lost', 9500, 'Low'],
    ['Forma', 'Dakota Lee', 'dakota@forma.example', 'Design & creative', 'Won', 26500, 'Medium'],
  ];
  const clients = records.map((r, i) => ({
    id: randomUUID(), company: r[0], name: r[1], email: r[2], industry: r[3], stage: r[4], value: r[5], priority: r[6],
    role: ['Co-founder & CEO', 'Head of Operations', 'Marketing Director', 'VP of Growth'][i % 4],
    phone: '', website: '', owner: OWNERS[i % 4],
    source: ['Referral', 'Website', 'LinkedIn', 'Outbound', 'Event'][i % 5],
    closeDate: date(r[4] === 'Won' || r[4] === 'Lost' ? -(i * 4 + 2) : i % 8 + 2),
    closedAt: r[4] === 'Won' || r[4] === 'Lost' ? new Date(`${date(-(i * 4 + 2))}T10:00:00Z`).toISOString() : null,
    createdAt: new Date(`${date(-(i * 5 + 6))}T10:00:00Z`).toISOString(),
    updatedAt: new Date(Date.now() - i * 3600000).toISOString(),
    onboarding: CHECKLIST.map((_, step) => step < (r[4] === 'Won' ? 3 + i % 3 : Math.min(STAGES.indexOf(r[4]), 3))),
    notes: i < 6 ? [{ id: randomUUID(), text: 'Great initial conversation. The team is looking for a thoughtful, long-term partner. Follow up with a tailored proposal.', author: 'Alex Morgan', createdAt: new Date(Date.now() - (i + 1) * 86400000).toISOString() }] : [],
  }));
  const tasks = [
    ['Follow up on the proposal', 0, 0, 'High'],
    ['Send a little introduction', 6, 0, 'Medium'],
    ['Prepare discovery call notes', 2, 1, 'Medium'],
    ['Share the updated contract', 4, -1, 'High'],
    ['Schedule the kickoff call', 5, 2, 'High'],
    ['Review project requirements', 3, 3, 'Medium'],
    ['Send the welcome pack', 8, 1, 'Low'],
    ['Check in with the team', 9, 4, 'Medium'],
  ].map(([title, client, days, priority], i) => ({
    id: randomUUID(), title, clientId: clients[client].id, dueDate: date(days), priority,
    owner: OWNERS[i % 4], completed: false, createdAt: new Date().toISOString(),
  }));
  const activities = [
    ['Deal moved to Negotiation', 'Layers is one step closer to a yes.', 'stage', 0],
    ['A new relationship begins', 'Northstar joined your workspace.', 'client', 6],
    ['Another win for the team', 'Hourglass signed a $36,000 deal.', 'won', 5],
    ['Proposal is on its way', 'The Catalog proposal is ready for review.', 'stage', 3],
    ['Discovery call completed', 'Circooles is ready for the next step.', 'checklist', 2],
  ].map(([title, detail, kind, i], index) => ({
    id: randomUUID(), title, detail, kind, clientId: clients[i].id,
    time: new Date(Date.now() - (index * 47 + 12) * 60000).toISOString(),
  }));
  return { clients, tasks, activities, settings: { name: 'Alex Morgan', workspace: 'Studio workspace', email: 'alex@studio.example', goal: 300000 } };
}

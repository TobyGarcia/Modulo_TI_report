import motives from '../../../shared/ticket-motives.json' with { type: 'json' };

export const ticketMotives = motives;
export const motiveValue = (groupId, optionId) => groupId && optionId ? `${groupId}:${optionId}` : '';
export const findTicketMotive = (groupId, optionId) => ticketMotives.find(group => group.id === groupId)?.options.find(option => option.id === optionId) || null;

export default ticketMotives;

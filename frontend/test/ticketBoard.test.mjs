import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ticketBoardLabel, ticketBoardState } from '../src/utils/ticketBoard.js';
import { aggregateTicketStates } from '../src/utils/ticketStats.js';

test('agrupa ambas formas de asignación y conserva los resueltos históricos', () => {
  const states = ['nuevo', 'abierto', 'asignado', 'en_proceso', 'resuelto', 'cerrado'];
  const displayed = states.map((estado) => ({ estado: ticketBoardState(estado) }));
  assert.deepEqual(displayed.map((ticket) => ticket.estado), [
    'nuevo', 'asignado', 'asignado', 'en_proceso', 'cerrado', 'cerrado',
  ]);
  const counts = Object.fromEntries(aggregateTicketStates(displayed).map(({ key, value }) => [key, value]));
  assert.equal(counts.asignado, 2);
  assert.equal(counts.cerrado, 2);
  assert.equal(counts.abierto, 0);
  assert.equal(counts.resuelto, 0);
  assert.equal(ticketBoardLabel('abierto'), 'Asignado');
  assert.equal(ticketBoardLabel('resuelto'), 'Cerrado');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApiFetch } from '../src/utils/apiTransport.js';

test('una respuesta perdida después del commit no duplica escrituras ni cambia de servidor', async () => {
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    const calls = [], committed = [];
    const lostResponse = new TypeError('Respuesta perdida después del commit');
    const fetchApi = createApiFetch(async (url, init) => {
      calls.push({ url, init });
      committed.push(init.body);
      throw lostResponse;
    }, 'https://principal.example.invalid/api');
    const options = { method, body: JSON.stringify({ prueba: method }), headers: { Authorization: 'Bearer prueba-local' } };
    await assert.rejects(fetchApi('/api/tickets', options), error => error === lostResponse);
    assert.equal(committed.length, 1, method);
    assert.equal(calls.length, 1, method);
    assert.equal(calls[0].url, 'https://principal.example.invalid/api/tickets');
    assert.equal(calls[0].init, options);
  }
});

test('cancelar una solicitud conserva AbortError y no repite el envío', async () => {
  const controller = new AbortController(); controller.abort();
  let calls = 0;
  const fetchApi = createApiFetch(async (url, init) => {
    calls++; init.signal.throwIfAborted();
  }, 'https://principal.example.invalid/api');
  await assert.rejects(fetchApi('/api/tickets', { signal: controller.signal }), { name: 'AbortError' });
  assert.equal(calls, 1);
});

test('una lectura fallida no transfiere las credenciales a otro origen', async () => {
  const calls = [], failure = new TypeError('Sin conexión');
  const fetchApi = createApiFetch(async url => { calls.push(url); throw failure; }, 'https://principal.example.invalid/api');
  await assert.rejects(fetchApi('/api/auth/me'), error => error === failure);
  await assert.rejects(fetchApi('/api/tickets'), error => error === failure);
  assert.deepEqual(calls, ['https://principal.example.invalid/api/auth/me', 'https://principal.example.invalid/api/tickets']);
});

test('conserva errores HTTP, solicitudes externas y rutas web del mismo origen', async () => {
  const response = new Response('No autorizado', { status: 401 });
  const calls = [];
  const fetchApi = createApiFetch(async input => { calls.push(input); return response; }, 'https://principal.example.invalid/api/');
  assert.equal(await fetchApi('/api/tickets?estado=nuevo'), response);
  await fetchApi('https://externo.example.invalid/recurso');
  const request = new Request('https://externo.example.invalid/datos');
  await fetchApi(request);
  await createApiFetch(async input => { calls.push(input); }, '')('/api/auth/me');
  assert.deepEqual(calls, ['https://principal.example.invalid/api/tickets?estado=nuevo', 'https://externo.example.invalid/recurso', request, '/api/auth/me']);
});

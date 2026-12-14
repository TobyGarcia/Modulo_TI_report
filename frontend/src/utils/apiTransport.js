// Un error de red puede ocurrir después de que el servidor confirme una operación.
// El transporte conserva el servidor elegido y devuelve ese error al llamador;
// nunca repite una solicitud ni traslada la sesión a otro entorno.
export function buildApiUrl(baseUrl, input) {
  if (!baseUrl || typeof input !== 'string' || !input.startsWith('/api/')) return input;
  return `${baseUrl.replace(/\/$/, '')}${input.slice('/api'.length)}`;
}

export function createApiFetch(fetchImplementation, baseUrl) {
  return (input, init) => fetchImplementation(buildApiUrl(baseUrl, input), init);
}

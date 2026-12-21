const { test } = require('node:test');
const assert = require('node:assert/strict');
const pool = require('../src/config/db');
const { sendTransactionalEmail } = require('../src/services/email.service');
const {
  buildTicketNotificationEmail,
  buildTestNotificationEmail,
} = require('../src/utils/ticketEmailTemplates');

const PNG_BASE64_PREFIX = 'iVBORw0KGgo';

test('plantillas de tickets incluyen identidad ITZ y logotipos PNG inline CID válidos', () => {
  const baseTicket = {
    id: 42,
    folio: 'ITZ-20261221-000042',
    solicitante_nombre: 'Karen García Miranda',
    solicitante_email: 'karen.garcia@itzamna.mx',
    empresa: 'ITZAMNA OIL & GAS',
    area_afectada: 'Operaciones',
    motivo_grupo: 'Soporte Técnico',
    motivo_opcion: 'Correo / OneDrive',
    prioridad: 'alta',
    tecnico_nombre: 'Mauricio Blanquet',
    descripcion_problema: 'No sincroniza OneDrive <script>alert(1)</script>',
    diagnostico_tecnico: 'Token de sesión expirado',
    solucion_tecnico: 'Se reinició OneDrive y se revalidó la sesión corporativa',
    created_at: '2026-12-21T14:00:00Z',
    fecha_asignado: '2026-12-21T14:05:00Z',
    fecha_inicio_atencion: '2026-12-21T14:10:00Z',
    fecha_resolucion: '2026-12-21T14:35:00Z',
    calificacion_servicio: 5,
  };

  for (const event of ['ticket_recibido', 'ticket_asignado', 'ticket_en_proceso', 'ticket_finalizado']) {
    const mail = buildTicketNotificationEmail({
      ticket: baseTicket,
      event,
      hasPdf: event === 'ticket_finalizado',
      pdfFileName: 'Reporte-ITZ-20261221-000042.pdf',
    });

    assert.match(mail.htmlContent, /#111112/i);
    assert.match(mail.htmlContent, /#FEC926/i);
    assert.match(mail.htmlContent, /src="cid:itz-logo-blanco"/);
    assert.match(mail.htmlContent, /src="cid:itz-isologo-amarillo"/);
    assert.doesNotMatch(mail.htmlContent, /<svg/i);
    assert.doesNotMatch(mail.htmlContent, /data:image\//i);
    assert.doesNotMatch(mail.htmlContent, /<script>/i);

    const ids = mail.inlineAttachments.map((a) => a.contentId);
    assert.ok(ids.includes('itz-logo-blanco'));
    assert.ok(ids.includes('itz-isologo-amarillo'));
    for (const item of mail.inlineAttachments) {
      assert.equal(item.contentType, 'image/png');
      assert.equal(item.isInline, true);
      assert.ok(item.contentBase64.startsWith(PNG_BASE64_PREFIX), `${item.name} debe ser PNG válido`);
    }
  }
});

test('la ficha usa 3 pasos y omite folio, empresa, área y equipo vinculado', () => {
  const mail = buildTicketNotificationEmail({
    ticket: {
      id: 99,
      folio: 'MCC-20261221-000009',
      solicitante_nombre: 'Andrés Domínguez',
      empresa: 'MCCLICK OILFIELD SERVICES',
      area_afectada: 'Campo · Base YL',
      equipo_hostname: 'ITZCAMKAGM',
      motivo_opcion: 'Internet / VPN',
      prioridad: 'media',
      tecnico_nombre: 'Alejandro Huchin',
    },
    event: 'ticket_en_proceso',
  });

  // Solo 3 pasos: Recibido, En proceso y Finalizado (sin paso Asignado)
  assert.match(mail.htmlContent, /1\. Recibido/);
  assert.match(mail.htmlContent, /2\. En proceso/);
  assert.match(mail.htmlContent, /3\. Finalizado/);
  assert.doesNotMatch(mail.htmlContent, /2\. Asignado|Asignado<\/td>/);

  // Sin filas de Folio, Empresa, Área ni Equipo vinculado en la tabla de detalles
  assert.doesNotMatch(mail.htmlContent, />\s*Empresa\s*</);
  assert.doesNotMatch(mail.htmlContent, /Área \/ Departamento/);
  assert.doesNotMatch(mail.htmlContent, /Proyecto \/ Base/);
  assert.doesNotMatch(mail.htmlContent, /Equipo vinculado/);
  assert.doesNotMatch(mail.htmlContent, />\s*Folio\s*<\/td>/);

  // Conserva únicamente los dos logos PNG oficiales de ITZ
  assert.deepEqual(
    mail.inlineAttachments.map((a) => a.contentId).sort(),
    ['itz-isologo-amarillo', 'itz-logo-blanco']
  );
});

test('sendViaMicrosoftGraph envía adjuntos PNG inline con isInline=true y contentId junto al PDF', async () => {
  const originalFetch = global.fetch;
  const originalQuery = pool.query;
  const prevEnv = {
    EMAIL_PROVIDER: process.env.EMAIL_PROVIDER,
    M365_TENANT_ID: process.env.M365_TENANT_ID,
    M365_CLIENT_ID: process.env.M365_CLIENT_ID,
    M365_CLIENT_SECRET: process.env.M365_CLIENT_SECRET,
    EMAIL_FROM: process.env.EMAIL_FROM,
  };

  let graphPayload = null;
  let loggedRow = null;

  try {
    process.env.EMAIL_PROVIDER = 'microsoft_graph';
    process.env.M365_TENANT_ID = 'tenant-itz-test';
    process.env.M365_CLIENT_ID = 'client-itz-test';
    process.env.M365_CLIENT_SECRET = 'secret-itz-test';
    process.env.EMAIL_FROM = 'mesa.ti@itzamna.mx';

    global.fetch = async (url, options = {}) => {
      if (String(url).includes('/oauth2/v2.0/token')) {
        return { ok: true, status: 200, json: async () => ({ access_token: 'tok-m365' }) };
      }
      if (String(url).includes('/sendMail')) {
        const contentType = options.headers?.['content-type'] || options.headers?.['Content-Type'] || '';
        graphPayload = contentType === 'text/plain'
          ? Buffer.from(options.body, 'base64').toString('utf8')
          : JSON.parse(options.body);
        return {
          ok: true,
          status: 202,
          headers: new Headers({ 'request-id': 'req-m365-001' }),
          json: async () => ({}),
        };
      }
      throw new Error(`URL inesperada: ${url}`);
    };

    pool.query = async (sql, params = []) => {
      if (sql.includes('INSERT INTO ticket_email_logs')) {
        loggedRow = params;
      }
      return { rows: [] };
    };

    const mail = buildTicketNotificationEmail({
      ticket: {
        id: 15,
        folio: 'ITZ-20261221-000015',
        solicitante_nombre: 'Laura Pérez',
        solicitante_email: 'laura.perez@itzamna.mx',
        empresa: 'ITZAMNA OIL & GAS',
        motivo_opcion: 'Impresora',
      },
      event: 'ticket_finalizado',
      hasPdf: true,
      pdfFileName: 'Reporte-ITZ-20261221-000015.pdf',
    });

    const result = await sendTransactionalEmail({
      ticketId: 15,
      evento: 'ticket_finalizado',
      to: { email: 'laura.perez@itzamna.mx', name: 'Laura Pérez' },
      subject: mail.subject,
      htmlContent: mail.htmlContent,
      textContent: mail.textContent,
      attachments: [
        {
          name: 'Reporte-ITZ-20261221-000015.pdf',
          contentType: 'application/pdf',
          contentBase64: Buffer.from('%PDF-1.4').toString('base64'),
        },
      ],
      inlineAttachments: mail.inlineAttachments,
    });

    assert.equal(result.skipped, false);
    assert.ok(result.messageId);
    assert.equal(typeof graphPayload, 'string');
    assert.match(graphPayload, /Message-ID: </);
    assert.match(graphPayload, /Content-Type: text\/html; charset=UTF-8/);
    assert.match(graphPayload, /Content-Disposition: attachment; filename="Reporte-ITZ-20261221-000015\.pdf"/);
    const htmlB64Match = graphPayload.match(/Content-Type: text\/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n([^\r\n]+)/);
    assert.ok(htmlB64Match);
    const decodedHtml = Buffer.from(htmlB64Match[1], 'base64').toString('utf8');
    assert.match(decodedHtml, new RegExp(`data:image/png;base64,${PNG_BASE64_PREFIX}`));
    assert.equal(loggedRow[8], 'Reporte-ITZ-20261221-000015.pdf');
  } finally {
    global.fetch = originalFetch;
    pool.query = originalQuery;
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test('correo de prueba corporativo incluye logos PNG inline', () => {
  const testMail = buildTestNotificationEmail({ name: 'Alejandro Huchin' });
  assert.match(testMail.subject, /ITZ Mesa de Ayuda TI/);
  assert.match(testMail.htmlContent, /src="cid:itz-logo-blanco"/);
  assert.match(testMail.htmlContent, /src="cid:itz-isologo-amarillo"/);
  assert.equal(testMail.inlineAttachments.length, 2);
});

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const { loadModule } = require('../../../../test-utils/loadModule.cjs');

class ApiError extends Error {
  constructor(message, { status = null, code = null } = {}) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function setup(respond) {
  const calls = [];
  const service = loadModule(path.resolve(__dirname, 'leitfragenLetters.js'), {
    '../../../../services/apiClient': {
      ApiError,
      requestApiV1: async (route, options, parse) => {
        calls.push([route, options]);
        return parse(await respond(route, options));
      },
    },
    '../../../community/services/clientMessageId': { createClientMessageId: () => '1234abcd-5678-4ef0-9abc-def012345678' },
  });
  return { service, calls };
}

const sealed = { id: 'l1', deliver_at: '2027-12-14T08:00:00.000Z', opened_at: null, created_at: '2026-12-14T10:00:00.000Z', sealed: true, body: null };

test('lists letters and never treats a sealed letter as readable', async () => {
  const { service } = setup(async () => ({ letters: [sealed] }));
  const [letter] = await service.getLeitfragenLetters();
  assert.equal(letter.sealed, true);
  assert.equal(letter.body, null);
  assert.equal(letter.deliverAt, sealed.deliver_at);
});

test('sends the delivery date as ISO string with the client id', async () => {
  const { service, calls } = setup(async () => ({ letter: sealed }));
  const deliverAt = new Date('2027-12-14T08:00:00.000Z');
  await service.createLeitfragenLetter({ clientLetterId: 'abcdefgh123', body: 'Hallo', deliverAt });
  assert.deepEqual(calls[0], ['/v1/leitfragen/letters', {
    method: 'POST',
    body: { client_letter_id: 'abcdefgh123', body: 'Hallo', deliver_at: '2027-12-14T08:00:00.000Z' },
  }]);
});

test('rejects invalid responses', async () => {
  const { service } = setup(async () => ({ letters: 'nope' }));
  await assert.rejects(service.getLeitfragenLetters(), /invalid/);
});

test('client ids match the backend format', () => {
  const { service } = setup(async () => null);
  assert.match(service.createLetterClientId(), /^[A-Za-z0-9_-]{8,64}$/);
});

test('maps backend error codes to German messages', () => {
  const { service } = setup(async () => null);
  assert.match(service.getLetterErrorMessage({ code: 'LEITFRAGEN_NOT_COMPLETED' }), /alle Leitfragen/);
  assert.match(service.getLetterErrorMessage({ code: 'LEITFRAGEN_LETTER_ALREADY_SEALED' }), /versiegelten Brief/);
  assert.match(service.getLetterErrorMessage({ status: 429 }), /Zu viele/);
});

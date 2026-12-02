
const crypto = require('crypto');

// ============================================================
// VTPASS ELECTRICITY SERVICE
// ZENIMONIES BANKING
// ============================================================

const VTPASS_BASE_URL = (
  process.env.VTPASS_BASE_URL || 'https://sandbox.vtpass.com'
).replace(/\/+$/, '');

const VTPASS_API_KEY = process.env.VTPASS_API_KEY;
const VTPASS_PUBLIC_KEY = process.env.VTPASS_PUBLIC_KEY;
const VTPASS_SECRET_KEY = process.env.VTPASS_SECRET_KEY;

const REQUEST_TIMEOUT_MS = 30000;

const MIN_ELECTRICITY_AMOUNT = 100;
const MAX_ELECTRICITY_AMOUNT = 1000000;

// ============================================================
// ELECTRICITY PROVIDERS
// ============================================================

const ELECTRICITY_PROVIDERS = {
  EKEDC: { name: 'Eko Electricity', serviceID: 'eko-electric' },
  IKEDC: { name: 'Ikeja Electricity', serviceID: 'ikeja-electric' },
  AEDC: { name: 'Abuja Electricity', serviceID: 'abuja-electric' },
  EEDC: { name: 'Enugu Electricity', serviceID: 'enugu-electric' },
  IBEDC: { name: 'Ibadan Electricity', serviceID: 'ibadan-electric' },
  JED: { name: 'Jos Electricity', serviceID: 'jos-electric' },
  KAEDCO: { name: 'Kaduna Electricity', serviceID: 'kaduna-electric' },
  KEDCO: { name: 'Kano Electricity', serviceID: 'kano-electric' },
  BEDC: { name: 'Benin Electricity', serviceID: 'benin-electric' },
  PHED: {
    name: 'Port Harcourt Electricity',
    serviceID: 'portharcourt-electric',
  },
  APLE: { name: 'Aba Electricity', serviceID: 'aba-electric' },
  YEDC: { name: 'Yola Electricity', serviceID: 'yola-electric' },
};

// ============================================================
// CONFIGURATION
// ============================================================

function validateVTPassConfig() {
  const missing = [];

  if (!VTPASS_API_KEY) missing.push('VTPASS_API_KEY');
  if (!VTPASS_SECRET_KEY) missing.push('VTPASS_SECRET_KEY');
  if (!VTPASS_PUBLIC_KEY) missing.push('VTPASS_PUBLIC_KEY');

  if (missing.length) {
    throw new Error(
      `Missing VTPass configuration: ${missing.join(', ')}`
    );
  }
}

// ============================================================
// REQUEST ID GENERATOR
// ============================================================

function generateElectricityRequestId() {
  const now = new Date();

  const timestamp = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Lagos',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
    .formatToParts(now)
    .reduce((result, part) => {
      if (part.type !== 'literal') {
        result[part.type] = part.value;
      }

      return result;
    }, {});

  const datePart =
    `${timestamp.year}${timestamp.month}${timestamp.day}`;

  const timePart =
    `${timestamp.hour}${timestamp.minute}`;

  const randomPart =
    crypto.randomBytes(8).toString('hex').toUpperCase();

  return `${datePart}${timePart}${randomPart}`;
}

// ============================================================
// PROVIDER NORMALIZATION
// ============================================================

function normalizeProvider(provider) {
  if (!provider) {
    throw new Error('Electricity provider is required.');
  }

  const normalized = String(provider).trim().toUpperCase();

  if (!ELECTRICITY_PROVIDERS[normalized]) {
    throw new Error(
      `Unsupported electricity provider: ${provider}`
    );
  }

  return normalized;
}

function getElectricityServiceId(provider) {
  return ELECTRICITY_PROVIDERS[
    normalizeProvider(provider)
  ].serviceID;
}

// ============================================================
// METER TYPE NORMALIZATION
// ============================================================

function normalizeMeterType(meterType) {
  const normalized = String(meterType || '')
    .trim()
    .toLowerCase();

  if (!['prepaid', 'postpaid'].includes(normalized)) {
    throw new Error(
      'Meter type must be prepaid or postpaid.'
    );
  }

  return normalized;
}

// ============================================================
// VALUE HELPERS
// ============================================================

function firstNonEmptyValue(candidates) {
  for (const candidate of candidates) {
    if (
      candidate === undefined ||
      candidate === null ||
      typeof candidate === 'object'
    ) {
      continue;
    }

    const value = String(candidate).trim();

    if (value !== '') {
      return value;
    }
  }

  return null;
}

function normalizeKey(key) {
  return String(key || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function isUsableToken(value) {
  if (
    value === undefined ||
    value === null ||
    typeof value === 'object'
  ) {
    return false;
  }

  const token = String(value).trim();

  if (!token) return false;

  const normalized = token.toLowerCase();

  return ![
    'null',
    'undefined',
    'false',
    'true',
    'n/a',
    'na',
    'none',
  ].includes(normalized);
}

// ============================================================
// TOKEN EXTRACTION FROM TEXT
// ============================================================

function extractTokenFromText(value) {
  if (typeof value !== 'string') {
    return null;
  }

  const text = value.trim();

  if (!text) return null;

  // Examples:
  // Token : 26362054405982757802
  // Electricity Token: 12345678901234567890
  // Purchased Code = 12345678901234567890

  const patterns = [
    /(?:electricity\s+)?token\s*(?:number)?\s*[:=#-]\s*([A-Za-z0-9-]+)/i,
    /purchased[\s_-]*code\s*[:=#-]\s*([A-Za-z0-9-]+)/i,
    /vend(?:ing)?[\s_-]*token\s*[:=#-]\s*([A-Za-z0-9-]+)/i,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);

    if (match && isUsableToken(match[1])) {
      return match[1].trim();
    }
  }

  return null;
}

// ============================================================
// RECURSIVE TOKEN EXTRACTION
// ============================================================

const TOKEN_KEYS = new Set([
  'token',
  'purchasedcode',
  'tokennumber',
  'tokennumbervalue',
  'electricitytoken',
  'electricitytokennumber',
  'vendtoken',
  'vendcode',
]);

function findTokenInValue(value, depth = 0) {
  if (depth > 8 || value === null || value === undefined) {
    return null;
  }

  if (typeof value === 'string') {
    return extractTokenFromText(value);
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findTokenInValue(item, depth + 1);

      if (found) return found;
    }

    return null;
  }

  if (typeof value !== 'object') {
    return null;
  }

  // First inspect explicitly named token fields.
  for (const [key, candidate] of Object.entries(value)) {
    if (!TOKEN_KEYS.has(normalizeKey(key))) {
      continue;
    }

    if (isUsableToken(candidate)) {
      return String(candidate).trim();
    }

    if (typeof candidate === 'string') {
      const parsed = extractTokenFromText(candidate);

      if (parsed) return parsed;
    }
  }

  // Then inspect nested values, including extras.
  for (const candidate of Object.values(value)) {
    const found = findTokenInValue(
      candidate,
      depth + 1
    );

    if (found) return found;
  }

  return null;
}

function extractElectricityToken(response) {
  if (!response || typeof response !== 'object') {
    return null;
  }

  const token = findTokenInValue(response);

  return isUsableToken(token) ? token : null;
}

// ============================================================
// UNITS EXTRACTION
// ============================================================

const UNIT_KEYS = new Set([
  'units',
  'unit',
  'electricityunits',
  'unitsissued',
  'unitspurchased',
]);

function findUnitsInValue(value, depth = 0) {
  if (depth > 8 || value === null || value === undefined) {
    return null;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findUnitsInValue(item, depth + 1);

      if (found) return found;
    }

    return null;
  }

  if (typeof value !== 'object') {
    return null;
  }

  for (const [key, candidate] of Object.entries(value)) {
    if (
      UNIT_KEYS.has(normalizeKey(key)) &&
      isUsableToken(candidate)
    ) {
      return String(candidate).trim();
    }
  }

  for (const candidate of Object.values(value)) {
    const found = findUnitsInValue(
      candidate,
      depth + 1
    );

    if (found) return found;
  }

  return null;
}

function extractElectricityUnits(response) {
  return findUnitsInValue(response);
}

// ============================================================
// RESPONSE DIAGNOSTICS
// NEVER LOG TOKEN VALUES OR API SECRETS
// ============================================================

function getResponseDiagnostics(response) {
  const content = response?.content || {};
  const transactions = content?.transactions || {};
  const extras = transactions?.extras;

  const extrasType = Array.isArray(extras)
    ? 'array'
    : typeof extras;

  return {
    responseKeys: Object.keys(response || {}),
    contentKeys: Object.keys(content || {}),
    transactionKeys: Object.keys(transactions || {}),
    extrasType,
    extrasKeys:
      extras && typeof extras === 'object'
        ? Object.keys(extras)
        : [],
    code: response?.code || null,
    responseDescription:
      response?.response_description || null,
    tokenPresent: Boolean(
      extractElectricityToken(response)
    ),
    unitsPresent: Boolean(
      extractElectricityUnits(response)
    ),
    tokenLocations: {
      response: Boolean(
        firstNonEmptyValue([
          response?.token,
          response?.Token,
          response?.purchased_code,
        ])
      ),
      content: Boolean(
        findTokenInValue(content)
      ),
      transactions: Boolean(
        findTokenInValue(transactions)
      ),
      extras: Boolean(
        findTokenInValue(extras)
      ),
    },
    errors: response?.content?.errors || null,
  };
}

// ============================================================
// VTPASS API REQUEST
// ============================================================

async function vtpassRequest(
  endpoint,
  payload,
  method = 'POST'
) {
  validateVTPassConfig();

  const controller = new AbortController();

  const timeout = setTimeout(
    () => controller.abort(),
    REQUEST_TIMEOUT_MS
  );

  try {
    const headers = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'api-key': VTPASS_API_KEY,
      'secret-key': VTPASS_SECRET_KEY,
    };

    if (method === 'GET') {
      headers['public-key'] = VTPASS_PUBLIC_KEY;
      delete headers['secret-key'];
    }

    const response = await fetch(
      `${VTPASS_BASE_URL}/api/${endpoint}`,
      {
        method,
        headers,
        ...(method === 'POST'
          ? { body: JSON.stringify(payload) }
          : {}),
        signal: controller.signal,
      }
    );

    const responseText = await response.text();

    let data;

    try {
      data = responseText
        ? JSON.parse(responseText)
        : {};
    } catch {
      const error = new Error(
        'VTPass returned an invalid JSON response.'
      );

      error.httpStatus = response.status;

      throw error;
    }

    if (!response.ok) {
      const error = new Error(
        data.response_description ||
        data.message ||
        `VTPass HTTP error: ${response.status}`
      );

      error.httpStatus = response.status;
      error.providerResponse = data;

      throw error;
    }

    return data;
  } catch (error) {
    if (error.name === 'AbortError') {
      const timeoutError = new Error(
        'VTPass request timed out. Transaction status must be checked.'
      );

      timeoutError.code = 'VTPASS_TIMEOUT';

      throw timeoutError;
    }

    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

// ============================================================
// VERIFY ELECTRICITY METER
// ============================================================

async function verifyElectricityMeter({
  provider,
  meterNumber,
  meterType,
}) {
  const normalizedProvider = normalizeProvider(provider);

  const serviceID =
    getElectricityServiceId(normalizedProvider);

  const normalizedMeterType =
    normalizeMeterType(meterType);

  const billersCode = String(meterNumber || '').trim();

  if (!/^[a-zA-Z0-9-]{5,50}$/.test(billersCode)) {
    throw new Error(
      'Invalid electricity meter number.'
    );
  }

  const response = await vtpassRequest(
    'merchant-verify',
    {
      billersCode,
      serviceID,
      type: normalizedMeterType,
    }
  );

  const code = String(response.code || '').trim();

  const customerName =
    response.content?.Customer_Name ||
    response.content?.customer_name ||
    response.content?.name ||
    null;

  return {
    provider: normalizedProvider,
    serviceID,
    meterNumber: billersCode,
    meterType: normalizedMeterType,
    code,
    verified:
      ['000', '020'].includes(code) &&
      Boolean(customerName) &&
      response.content?.WrongBillersCode !== true,
    customerName,
    customerAddress:
      response.content?.Address ||
      response.content?.address ||
      null,
    customerAccountType:
      response.content?.Customer_Account_Type || null,
    minimumPurchaseAmount:
      response.content?.Min_Purchase_Amount ??
      response.content?.Minimum_Amount ??
      null,
    canVend: response.content?.Can_Vend ?? null,
    commissionDetails:
      response.content?.commission_details || null,
    rawResponse: response,
  };
}

// ============================================================
// PURCHASE ELECTRICITY
// ============================================================

async function purchaseElectricity({
  provider,
  meterNumber,
  meterType,
  amount,
  phone,
  requestId,
}) {
  const normalizedProvider = normalizeProvider(provider);

  const serviceID =
    getElectricityServiceId(normalizedProvider);

  const normalizedMeterType =
    normalizeMeterType(meterType);

  const billersCode = String(meterNumber || '').trim();

  const normalizedPhone =
    String(phone || '').replace(/\D/g, '');

  const purchaseAmount = Number(amount);

  if (!/^[a-zA-Z0-9-]{5,50}$/.test(billersCode)) {
    throw new Error('Invalid electricity meter number.');
  }

  if (
    !Number.isFinite(purchaseAmount) ||
    purchaseAmount < MIN_ELECTRICITY_AMOUNT ||
    purchaseAmount > MAX_ELECTRICITY_AMOUNT
  ) {
    throw new Error(
      `Electricity purchases must be between ₦${MIN_ELECTRICITY_AMOUNT.toLocaleString('en-NG')} and ₦${MAX_ELECTRICITY_AMOUNT.toLocaleString('en-NG')}.`
    );
  }

  if (!/^0\d{10}$/.test(normalizedPhone)) {
    throw new Error('Invalid Nigerian phone number.');
  }

  if (!requestId || String(requestId).trim().length < 10) {
    throw new Error(
      'A valid, pre-generated VTPass request ID is required.'
    );
  }

  const response = await vtpassRequest('pay', {
    request_id: String(requestId),
    serviceID,
    billersCode,
    variation_code: normalizedMeterType,
    amount: purchaseAmount,
    phone: normalizedPhone,
  });

  const transactions =
    response?.content?.transactions || {};

  const token = extractElectricityToken(response);
  const units = extractElectricityUnits(response);

  console.log(
    '[VTPASS ELECTRICITY PURCHASE STRUCTURE]',
    JSON.stringify({
      requestId: String(requestId),
      ...getResponseDiagnostics(response),
    })
  );

  return {
    provider: 'VTPASS',
    providerRequestId: String(requestId),
    providerTransactionId:
      transactions.transactionId || null,
    code: String(response.code || ''),
    status: transactions.status || null,
    responseDescription:
      response.response_description || null,
    token,
    units,
    customerName:
      response.customerName ||
      response.CustomerName ||
      null,
    customerAddress:
      response.customerAddress ||
      response.CustomerAddress ||
      null,
    commissionDetails:
      transactions.commission_details || null,
    rawResponse: response,
  };
}

// ============================================================
// REQUERY ELECTRICITY TRANSACTION
// ============================================================

async function requeryElectricityTransaction(requestId) {
  if (!requestId || !String(requestId).trim()) {
    throw new Error('VTPass request ID is required.');
  }

  const normalizedRequestId = String(requestId).trim();

  const response = await vtpassRequest(
    'requery',
    {
      request_id: normalizedRequestId,
    }
  );

  const transactions =
    response?.content?.transactions || {};

  console.log(
    '[VTPASS ELECTRICITY REQUERY STRUCTURE]',
    JSON.stringify({
      requestId: normalizedRequestId,
      ...getResponseDiagnostics(response),
    })
  );

  return {
    provider: 'VTPASS',
    providerRequestId: normalizedRequestId,
    providerTransactionId:
      transactions.transactionId || null,
    code: String(response.code || ''),
    status: transactions.status || null,
    responseDescription:
      response.response_description || null,
    token: extractElectricityToken(response),
    units: extractElectricityUnits(response),
    rawResponse: response,
  };
}

// ============================================================
// EXPORTS
// ============================================================

module.exports = {
  ELECTRICITY_PROVIDERS,
  normalizeProvider,
  normalizeMeterType,
  getElectricityServiceId,
  generateElectricityRequestId,
  extractElectricityToken,
  extractElectricityUnits,
  verifyElectricityMeter,
  purchaseElectricity,
  requeryElectricityTransaction,
};

const crypto = require('crypto');

// ============================================================
// VTPASS ELECTRICITY SERVICE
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
// ELECTRICITY SERVICE IDS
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
  PHED: { name: 'Port Harcourt Electricity', serviceID: 'portharcourt-electric' },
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

  if (missing.length > 0) {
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
      if (part.type !== 'literal') result[part.type] = part.value;
      return result;
    }, {});

  const datePart = `${timestamp.year}${timestamp.month}${timestamp.day}`;
  const timePart = `${timestamp.hour}${timestamp.minute}`;
  const randomPart = crypto.randomBytes(8).toString('hex').toUpperCase();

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
    throw new Error(`Unsupported electricity provider: ${provider}`);
  }

  return normalized;
}

function getElectricityServiceId(provider) {
  return ELECTRICITY_PROVIDERS[normalizeProvider(provider)].serviceID;
}

// ============================================================
// METER TYPE NORMALIZATION
// ============================================================

function normalizeMeterType(meterType) {
  const normalized = String(meterType || '').trim().toLowerCase();

  if (!['prepaid', 'postpaid'].includes(normalized)) {
    throw new Error('Meter type must be prepaid or postpaid.');
  }

  return normalized;
}

// ============================================================
// RESPONSE EXTRACTION
//
// Only actual vend-token fields are accepted. Fields such as
// tokenAmount, resetToken, configureToken, and exchangeReference
// are metadata and must not be displayed as the electricity token.
// ============================================================

function firstNonEmptyValue(candidates) {
  for (const candidate of candidates) {
    if (candidate === undefined || candidate === null) continue;

    const value = String(candidate).trim();

    if (value !== '') return value;
  }

  return null;
}

function extractElectricityToken(response) {
  const content = response?.content || {};
  const transactions = content?.transactions || {};
  const extras = transactions?.extras || {};

  return firstNonEmptyValue([
    response?.token,
    response?.Token,
    response?.purchased_code,
    response?.PurchasedCode,
    response?.token_number,
    response?.tokenNumber,
    content?.token,
    content?.Token,
    content?.purchased_code,
    content?.PurchasedCode,
    transactions?.token,
    transactions?.Token,
    transactions?.purchased_code,
    transactions?.PurchasedCode,
    extras?.token,
    extras?.Token,
    extras?.purchased_code,
    extras?.PurchasedCode,
  ]);
}

function extractElectricityUnits(response) {
  const content = response?.content || {};
  const transactions = content?.transactions || {};
  const extras = transactions?.extras || {};

  return firstNonEmptyValue([
    response?.units,
    response?.Units,
    content?.units,
    content?.Units,
    transactions?.units,
    transactions?.Units,
    extras?.units,
    extras?.Units,
  ]);
}

function getResponseDiagnostics(response) {
  const content = response?.content || {};
  const transactions = content?.transactions || {};
  const extras = transactions?.extras || {};

  return {
    responseKeys: Object.keys(response || {}),
    contentKeys: Object.keys(content || {}),
    transactionKeys: Object.keys(transactions || {}),
    extrasKeys: Object.keys(extras || {}),
    code: response?.code || null,
    responseDescription: response?.response_description || null,
    tokenFields: {
      responseToken: Boolean(firstNonEmptyValue([response?.token])),
      responseTokenCapitalized: Boolean(firstNonEmptyValue([response?.Token])),
      responsePurchasedCode: Boolean(firstNonEmptyValue([response?.purchased_code])),
      contentToken: Boolean(firstNonEmptyValue([content?.token, content?.Token])),
      transactionToken: Boolean(firstNonEmptyValue([transactions?.token, transactions?.Token])),
      transactionPurchasedCode: Boolean(firstNonEmptyValue([
        transactions?.purchased_code,
        transactions?.PurchasedCode,
      ])),
      extrasToken: Boolean(firstNonEmptyValue([extras?.token, extras?.Token])),
      extrasPurchasedCode: Boolean(firstNonEmptyValue([
        extras?.purchased_code,
        extras?.PurchasedCode,
      ])),
    },
    unitsPresent: Boolean(extractElectricityUnits(response)),
  };
}

// ============================================================
// VTPASS API REQUEST
// ============================================================

async function vtpassRequest(endpoint, payload, method = 'POST') {
  validateVTPassConfig();

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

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

    const response = await fetch(`${VTPASS_BASE_URL}/api/${endpoint}`, {
      method,
      headers,
      ...(method === 'POST' ? { body: JSON.stringify(payload) } : {}),
      signal: controller.signal,
    });

    const responseText = await response.text();
    let data;

    try {
      data = responseText ? JSON.parse(responseText) : {};
    } catch {
      const error = new Error('VTPass returned an invalid JSON response.');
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
  const serviceID = getElectricityServiceId(normalizedProvider);
  const normalizedMeterType = normalizeMeterType(meterType);
  const billersCode = String(meterNumber || '').trim();

  if (!/^[a-zA-Z0-9-]{5,50}$/.test(billersCode)) {
    throw new Error('Invalid electricity meter number.');
  }

  let response;

  try {
    response = await vtpassRequest('merchant-verify', {
      billersCode,
      serviceID,
      type: normalizedMeterType,
    });
  } catch (error) {
    console.error(
      '[VTPASS ELECTRICITY METER VERIFY ERROR]',
      JSON.stringify({
        provider: normalizedProvider,
        serviceID,
        meterType: normalizedMeterType,
        meterLength: billersCode.length,
        meterLastFour: billersCode.slice(-4),
        baseHost: new URL(VTPASS_BASE_URL).host,
        message: error?.message || 'Unknown verification error',
        httpStatus: error?.httpStatus || null,
        providerCode: error?.providerResponse?.code || null,
        providerDescription:
          error?.providerResponse?.response_description ||
          error?.providerResponse?.message ||
          null,
      })
    );

    throw error;
  }

  const content = response?.content || {};

  // VTPass providers may use different capitalization.
  // JED returns Customer_Name and Address.
  const customerName = firstNonEmptyValue([
    content.Customer_Name,
    content.customer_name,
    content.CustomerName,
    content.customerName,
    content.name,
  ]);

  const customerAddress = firstNonEmptyValue([
    content.Address,
    content.address,
    content.Customer_Address,
    content.customer_address,
    content.CustomerAddress,
    content.customerAddress,
  ]);

  const minimumPurchaseAmount = firstNonEmptyValue([
    content.Min_Purchase_Amount,
    content.Minimum_Amount,
    content.minimum_purchase_amount,
    content.minimum_amount,
  ]);

  const customerAccountType = firstNonEmptyValue([
    content.Customer_Account_Type,
    content.customer_account_type,
    content.CustomerAccountType,
  ]);

  const code = String(response?.code || '').trim();

  const hasProviderError = Boolean(
    content.error ||
    content.WrongBillersCode === true ||
    content.wrongBillersCode === true
  );

  const verified =
    ['000', '020'].includes(code) &&
    Boolean(customerName) &&
    !hasProviderError;
console.log(
  '[JED METER FIELD DIAGNOSTICS]',
  JSON.stringify({
    provider: normalizedProvider,
    contentFieldTypes: {
      Customer_Name: typeof content.Customer_Name,
      Address: typeof content.Address,
      Min_Purchase_Amount: typeof content.Min_Purchase_Amount,
      error: typeof content.error,
    },
    customerNameLength:
      String(content.Customer_Name ?? '').trim().length,
    addressLength:
      String(content.Address ?? '').trim().length,
    errorReturned: Boolean(content.error),
    errorType: typeof content.error,
  })
);
  console.log(
    '[VTPASS ELECTRICITY METER VERIFY RESULT]',
    JSON.stringify({
      provider: normalizedProvider,
      serviceID,
      meterType: normalizedMeterType,
      meterLength: billersCode.length,
      meterLastFour: billersCode.slice(-4),
      baseHost: new URL(VTPASS_BASE_URL).host,
      code,
      responseDescription:
        response?.response_description || null,
      contentKeys: Object.keys(content),
      customerNameReturned: Boolean(customerName),
      customerAddressReturned: Boolean(customerAddress),
      minimumPurchaseAmountReturned:
        Boolean(minimumPurchaseAmount),
      customerAccountTypeReturned:
        Boolean(customerAccountType),
      providerErrorReturned: Boolean(content.error),
      wrongBillersCode:
        content.WrongBillersCode ??
        content.wrongBillersCode ??
        null,
      verified,
    })
  );

  return {
    provider: normalizedProvider,
    serviceID,
    meterNumber: billersCode,
    meterType: normalizedMeterType,
    code,
    verified,
    customerName,
    customerAddress,
    customerAccountType,
    minimumPurchaseAmount,
    canVend:
      content.Can_Vend ??
      content.can_vend ??
      null,
    commissionDetails:
      content.commission_details || null,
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
  const serviceID = getElectricityServiceId(normalizedProvider);
  const normalizedMeterType = normalizeMeterType(meterType);

  const billersCode = String(meterNumber || '').trim();
  const normalizedPhone = String(phone || '').replace(/\D/g, '');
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
    throw new Error('A valid, pre-generated VTPass request ID is required.');
  }

  const response = await vtpassRequest('pay', {
    request_id: String(requestId),
    serviceID,
    billersCode,
    variation_code: normalizedMeterType,
    amount: purchaseAmount,
    phone: normalizedPhone,
  });

  const transactions = response?.content?.transactions || {};

  return {
    provider: 'VTPASS',
    providerRequestId: String(requestId),
    providerTransactionId: transactions.transactionId || null,
    code: String(response.code || ''),
    status: transactions.status || null,
    responseDescription: response.response_description || null,
    token: extractElectricityToken(response),
    units: extractElectricityUnits(response),
    customerName:
      response.customerName ||
      response.CustomerName ||
      null,
    customerAddress:
      response.customerAddress ||
      response.CustomerAddress ||
      null,
    commissionDetails: transactions.commission_details || null,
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

  const response = await vtpassRequest('requery', {
    request_id: normalizedRequestId,
  });

  const transactions = response?.content?.transactions || {};

  console.log(
    '[VTPASS ELECTRICITY REQUERY STRUCTURE]',
    JSON.stringify({
      requestId: normalizedRequestId,
      ...getResponseDiagnostics(response),
      errors: response?.content?.errors || null,
    })
  );

  return {
    provider: 'VTPASS',
    providerRequestId: normalizedRequestId,
    providerTransactionId: transactions.transactionId || null,
    code: String(response.code || ''),
    status: transactions.status || null,
    responseDescription: response.response_description || null,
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

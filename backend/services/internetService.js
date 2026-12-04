
const crypto = require('crypto');

// ============================================================
// ZENIMONIES — INTERNET SERVICE
// VTPASS SMILE AND SPECTRANET INTEGRATION
// ============================================================

const VTPASS_BASE_URL = (
  process.env.VTPASS_BASE_URL ||
  'https://sandbox.vtpass.com'
).replace(/\/+$/, '');

const VTPASS_API_KEY = process.env.VTPASS_API_KEY;
const VTPASS_PUBLIC_KEY = process.env.VTPASS_PUBLIC_KEY;
const VTPASS_SECRET_KEY = process.env.VTPASS_SECRET_KEY;

const REQUEST_TIMEOUT_MS = 30000;

const INTERNET_PROVIDERS = {
  SMILE: {
    name: 'Smile',
    serviceID: 'smile-direct',
  },
  SPECTRANET: {
    name: 'Spectranet',
    serviceID: 'spectranet',
  },
};

// ============================================================
// CONFIGURATION VALIDATION
// ============================================================

const validateVTPassConfig = () => {
  const missing = [];

  if (!VTPASS_API_KEY) missing.push('VTPASS_API_KEY');
  if (!VTPASS_PUBLIC_KEY) missing.push('VTPASS_PUBLIC_KEY');
  if (!VTPASS_SECRET_KEY) missing.push('VTPASS_SECRET_KEY');

  if (missing.length > 0) {
    const error = new Error(
      `Missing VTPass configuration: ${missing.join(', ')}`
    );

    error.code = 'VTPASS_CONFIGURATION_ERROR';
    throw error;
  }
};

// ============================================================
// PROVIDER NORMALIZATION
// ============================================================

const normalizeInternetProvider = (provider) => {
  const normalized = String(provider || '')
    .trim()
    .toUpperCase()
    .replace(/[\s_-]+/g, '');

  if (['SMILE', 'SMILEDIRECT'].includes(normalized)) {
    return 'SMILE';
  }

  if (['SPECTRANET'].includes(normalized)) {
    return 'SPECTRANET';
  }

  throw new Error('Unsupported Internet provider.');
};

const getInternetServiceId = (provider) => {
  const normalized = normalizeInternetProvider(provider);

  return INTERNET_PROVIDERS[normalized].serviceID;
};

// ============================================================
// REQUEST ID GENERATOR
// ============================================================

const generateInternetRequestId = () => {
  const timestamp = new Date()
    .toLocaleString('en-GB', {
      timeZone: 'Africa/Lagos',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    })
    .replace(/\D/g, '');

  return (
    timestamp +
    crypto.randomBytes(8).toString('hex').toUpperCase()
  );
};

// ============================================================
// SHARED VTPASS REQUEST
// ============================================================

const vtpassRequest = async (
  endpoint,
  payload = null,
  method = 'POST'
) => {
  validateVTPassConfig();

  const normalizedMethod = method.toUpperCase();

  const headers = {
    'api-key': VTPASS_API_KEY,
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };

  if (normalizedMethod === 'GET') {
    headers['public-key'] = VTPASS_PUBLIC_KEY;
  } else {
    headers['secret-key'] = VTPASS_SECRET_KEY;
  }

  const controller = new AbortController();

  const timeout = setTimeout(
    () => controller.abort(),
    REQUEST_TIMEOUT_MS
  );

  try {
    const options = {
      method: normalizedMethod,
      headers,
      signal: controller.signal,
    };

    if (
      payload &&
      normalizedMethod !== 'GET'
    ) {
      options.body = JSON.stringify(payload);
    }

    const response = await fetch(
      `${VTPASS_BASE_URL}/api/${endpoint}`,
      options
    );

    const responseText = await response.text();

    let result;

    try {
      result = responseText
        ? JSON.parse(responseText)
        : {};
    } catch (_) {
      throw new Error(
        'VTPass returned an invalid JSON response.'
      );
    }

    if (!response.ok) {
      const error = new Error(
        result?.response_description ||
        result?.message ||
        `VTPass request failed with HTTP ${response.status}.`
      );

      error.httpStatus = response.status;
      error.providerResponse = result;
      throw error;
    }

    return result;
  } catch (error) {
    if (error.name === 'AbortError') {
      const timeoutError = new Error(
        'VTPass request timed out.'
      );

      timeoutError.code = 'VTPASS_TIMEOUT';
      throw timeoutError;
    }

    throw error;
  } finally {
    clearTimeout(timeout);
  }
};

// ============================================================
// RESPONSE HELPERS
// ============================================================

const getResponseTransactions = (result) =>
  result?.content?.transactions ||
  result?.rawResponse?.content?.transactions ||
  {};

const getResponseCode = (result) =>
  String(
    result?.code ||
    result?.response_code ||
    ''
  ).trim();

const getResponseMessage = (result) =>
  result?.response_description ||
  result?.responseDescription ||
  result?.message ||
  result?.content?.transactions?.response_description ||
  null;

// ============================================================
// VERIFY SMILE CUSTOMER EMAIL
//
// VTPASS ENDPOINT:
// POST /api/merchant-verify/smile/email
// ============================================================

const verifySmileEmail = async ({ email }) => {
  const normalizedEmail = String(email || '')
    .trim()
    .toLowerCase();

  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
  ) {
    throw new Error('A valid Smile account email is required.');
  }

  const serviceID = getInternetServiceId('SMILE');

  const result = await vtpassRequest(
    'merchant-verify/smile/email',
    {
      billersCode: normalizedEmail,
      serviceID,
    },
    'POST'
  );

  const code = getResponseCode(result);

  if (!['000', '020'].includes(code)) {
    const error = new Error(
      getResponseMessage(result) ||
      'Smile account verification failed.'
    );

    error.providerResponse = result;
    throw error;
  }

  const content = result?.content || {};

  const accounts = (
    content?.AccountList?.Account ||
    []
  );

  const accountList = Array.isArray(accounts)
    ? accounts
    : accounts
      ? [accounts]
      : [];

  return {
    success: true,
    provider: 'SMILE',
    email: normalizedEmail,
    customerName:
      content?.Customer_Name ||
      content?.customer_name ||
      null,
    accounts: accountList.map((account) => ({
      accountId: String(
        account?.AccountId || ''
      ).trim(),
      friendlyName:
        account?.FriendlyName || null,
    })).filter((account) => account.accountId),
    rawResponse: result,
  };
};

// ============================================================
// GET INTERNET SUBSCRIPTION PLANS
//
// VTPASS ENDPOINT:
// GET /api/service-variations?serviceID=...
// ============================================================

const getInternetPlans = async ({ provider }) => {
  const normalizedProvider =
    normalizeInternetProvider(provider);

  const serviceID =
    getInternetServiceId(normalizedProvider);

  const result = await vtpassRequest(
    `service-variations?serviceID=${encodeURIComponent(serviceID)}`,
    null,
    'GET'
  );

  const variations =
    result?.content?.variations ||
    result?.variations ||
    [];

  if (!Array.isArray(variations)) {
    throw new Error(
      'VTPass returned an invalid subscription plan list.'
    );
  }

  const plans = variations.map((variation) => ({
    variationCode: String(
      variation?.variation_code || ''
    ).trim(),

    name:
      variation?.name ||
      variation?.variation_name ||
      'Internet subscription',

    amount: Number(
      variation?.variation_amount
    ),

    fixedPrice:
      variation?.fixedPrice === 'Yes' ||
      variation?.fixedPrice === true,
  })).filter((plan) => (
    plan.variationCode &&
    Number.isFinite(plan.amount) &&
    plan.amount > 0
  ));

  return {
    success: true,
    provider: normalizedProvider,
    serviceID,
    plans,
    rawResponse: result,
  };
};

// ============================================================
// PURCHASE INTERNET SUBSCRIPTION
//
// VTPASS ENDPOINT:
// POST /api/pay
// ============================================================

const purchaseInternet = async ({
  provider,
  customerId,
  email,
  variationCode,
  amount,
  phone,
  requestId,
}) => {
  const normalizedProvider =
    normalizeInternetProvider(provider);

  const serviceID =
    getInternetServiceId(normalizedProvider);

  const normalizedCustomerId = String(
    customerId || ''
  ).trim();

  const normalizedVariationCode = String(
    variationCode || ''
  ).trim();

  const normalizedPhone = String(
    phone || ''
  ).replace(/\D/g, '');

  const numericAmount = Number(amount);

  if (!normalizedCustomerId) {
    throw new Error(
      'Internet customer account ID is required.'
    );
  }

  if (!normalizedVariationCode) {
    throw new Error(
      'Internet subscription plan is required.'
    );
  }

  if (
    !Number.isFinite(numericAmount) ||
    numericAmount <= 0
  ) {
    throw new Error('Invalid Internet subscription amount.');
  }

  if (!/^0\d{10}$/.test(normalizedPhone)) {
    throw new Error(
      'A valid Nigerian phone number is required.'
    );
  }

  if (!requestId) {
    throw new Error(
      'VTPass request ID is required.'
    );
  }

  // Smile uses the verified AccountId.
  // Spectranet uses the customer identifier supplied
  // by the customer during the purchase process.

  const payload = {
    request_id: requestId,
    serviceID,
    billersCode: normalizedCustomerId,
    variation_code: normalizedVariationCode,
    amount: numericAmount,
    phone: normalizedPhone,
  };

  const result = await vtpassRequest(
    'pay',
    payload,
    'POST'
  );

  const transactions =
    getResponseTransactions(result);

  return {
    code: getResponseCode(result),
    status:
      result?.content?.transactions?.status ||
      result?.status ||
      'pending',

    responseDescription:
      getResponseMessage(result),

    providerTransactionId:
      transactions?.transactionId ||
      transactions?.transaction_id ||
      null,

    rawResponse: result,
  };
};

// ============================================================
// REQUERY INTERNET TRANSACTION
//
// VTPASS ENDPOINT:
// POST /api/requery
// ============================================================

const requeryInternetTransaction = async (
  requestId
) => {
  const normalizedRequestId = String(
    requestId || ''
  ).trim();

  if (!normalizedRequestId) {
    throw new Error(
      'Original VTPass request ID is required.'
    );
  }

  const result = await vtpassRequest(
    'requery',
    {
      request_id: normalizedRequestId,
    },
    'POST'
  );

  const transactions =
    getResponseTransactions(result);

  return {
    code: getResponseCode(result),

    status:
      transactions?.status ||
      result?.status ||
      'pending',

    responseDescription:
      getResponseMessage(result),

    providerTransactionId:
      transactions?.transactionId ||
      transactions?.transaction_id ||
      null,

    rawResponse: result,
  };
};

// ============================================================
// EXPORTS
// ============================================================

module.exports = {
  INTERNET_PROVIDERS,
  normalizeInternetProvider,
  getInternetServiceId,
  generateInternetRequestId,
  verifySmileEmail,
  getInternetPlans,
  purchaseInternet,
  requeryInternetTransaction,
};

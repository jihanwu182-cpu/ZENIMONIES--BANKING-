
const crypto = require('crypto');

const VTPASS_BASE_URL = (
  process.env.VTPASS_BASE_URL || 'https://sandbox.vtpass.com'
).replace(/\/+$/, '');

const VTPASS_API_KEY = process.env.VTPASS_API_KEY;
const VTPASS_PUBLIC_KEY = process.env.VTPASS_PUBLIC_KEY;
const VTPASS_SECRET_KEY = process.env.VTPASS_SECRET_KEY;

const REQUEST_TIMEOUT_MS = 30000;

const INTERNET_PROVIDERS = {
  smile: {
    name: 'Smile',
    serviceID: 'smile-direct',
    minAmount: 100,
    maxAmount: 150000,
  },
  spectranet: {
    name: 'Spectranet',
    serviceID: 'spectranet',
    minAmount: 1,
    maxAmount: 100000,
  },
};

// ============================================================
// PROVIDER HELPERS
// ============================================================

function normalizeInternetProvider(provider) {
  const value = String(provider || '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]/g, '');

  if (['smile', 'smiledirect'].includes(value)) {
    return 'smile';
  }

  if (['spectranet', 'spectranetinternet'].includes(value)) {
    return 'spectranet';
  }

  throw new Error('Unsupported internet provider.');
}

function getInternetServiceId(provider) {
  const normalized = normalizeInternetProvider(provider);

  return INTERNET_PROVIDERS[normalized].serviceID;
}

// ============================================================
// REQUEST ID
// ============================================================

function generateInternetRequestId() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Lagos',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());

  const values = {};

  for (const part of parts) {
    if (part.type !== 'literal') {
      values[part.type] = part.value;
    }
  }

  const timestamp =
    `${values.year}${values.month}${values.day}` +
    `${values.hour}${values.minute}${values.second}`;

  const randomPart = crypto.randomBytes(4).toString('hex');

  return `${timestamp}${randomPart}`;
}

// ============================================================
// VTPASS CONFIGURATION
// ============================================================

function validateVtpassConfig(method = 'POST') {
  if (!VTPASS_API_KEY) {
    throw new Error(
      'VTPASS_API_KEY is missing from environment variables.'
    );
  }

  if (method.toUpperCase() === 'GET' && !VTPASS_PUBLIC_KEY) {
    throw new Error(
      'VTPASS_PUBLIC_KEY is missing from environment variables.'
    );
  }

  if (method.toUpperCase() !== 'GET' && !VTPASS_SECRET_KEY) {
    throw new Error(
      'VTPASS_SECRET_KEY is missing from environment variables.'
    );
  }
}

// ============================================================
// VTPASS REQUEST
// ============================================================

async function vtpassRequest(endpoint, payload = {}, method = 'POST') {
  const requestMethod = method.toUpperCase();

  validateVtpassConfig(requestMethod);

  const headers = {
    Accept: 'application/json',
    'api-key': VTPASS_API_KEY,
  };

  if (requestMethod === 'GET') {
    headers['public-key'] = VTPASS_PUBLIC_KEY;
  } else {
    headers['secret-key'] = VTPASS_SECRET_KEY;
    headers['Content-Type'] = 'application/json';
  }

  const url = `${VTPASS_BASE_URL}/api/${endpoint}`;

  const controller = new AbortController();

  const timeout = setTimeout(
    () => controller.abort(),
    REQUEST_TIMEOUT_MS
  );

  try {
    const options = {
      method: requestMethod,
      headers,
      signal: controller.signal,
    };

    if (requestMethod !== 'GET') {
      options.body = JSON.stringify(payload);
    }

    const response = await fetch(url, options);

    const responseText = await response.text();

    let data;

    try {
      data = responseText ? JSON.parse(responseText) : {};
    } catch {
      throw new Error(
        'VTPass returned an invalid JSON response.'
      );
    }

    if (!response.ok) {
      const error = new Error(
        data.response_description ||
        data.message ||
        `VTPass request failed with HTTP ${response.status}.`
      );

      error.statusCode = response.status;
      error.providerResponse = data;

      throw error;
    }

    return data;
  } catch (error) {
    if (error.name === 'AbortError') {
      const timeoutError = new Error(
        'VTPass request timed out. Transaction status must be checked before retrying.'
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
// RESPONSE HELPERS
// ============================================================

function getProviderCode(response) {
  return String(
    response?.code ??
    response?.responseCode ??
    response?.content?.transactions?.responseCode ??
    ''
  ).trim();
}

function getProviderTransactionStatus(response) {
  return String(
    response?.content?.transactions?.status ??
    response?.content?.transactions?.transactionStatus ??
    response?.status ??
    ''
  ).trim().toLowerCase();
}

function isProviderSuccessful(response) {
  return (
    getProviderCode(response) === '000' &&
    getProviderTransactionStatus(response) === 'delivered'
  );
}

function normalizePlan(variation) {
  const amount = Number(
    variation.variation_amount ??
    variation.amount ??
    0
  );

  return {
    variation_code: String(
      variation.variation_code || ''
    ),
    name: String(
      variation.name ||
      variation.variation_name ||
      variation.variation_code ||
      ''
    ),
    variation_amount: amount,
    fixedPrice:
      variation.fixedPrice === true ||
      variation.fixedPrice === 'true',
  };
}

// ============================================================
// SMILE EMAIL VERIFICATION
// ============================================================

async function verifySmileEmail(email) {
  const normalizedEmail = String(email || '')
    .trim()
    .toLowerCase();

  if (
    !normalizedEmail ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
  ) {
    throw new Error(
      'Enter a valid Smile registered email address.'
    );
  }

  const response = await vtpassRequest(
    'merchant-verify/smile/email',
    {
      billersCode: normalizedEmail,
      serviceID: INTERNET_PROVIDERS.smile.serviceID,
    },
    'POST'
  );

  if (getProviderCode(response) !== '000') {
    const error = new Error(
      response.response_description ||
      response.message ||
      'Smile email verification failed.'
    );

    error.providerResponse = response;

    throw error;
  }

  const content = response.content || {};
  const accountList = content.AccountList?.Account;

  let accounts = [];

  if (Array.isArray(accountList)) {
    accounts = accountList;
  } else if (accountList) {
    accounts = [accountList];
  }

  const normalizedAccounts = accounts
    .map((account) => ({
      accountId: String(account.AccountId || '').trim(),
      friendlyName: String(account.FriendlyName || '').trim(),
    }))
    .filter((account) => account.accountId);

  if (normalizedAccounts.length === 0) {
    throw new Error(
      'Smile verification returned no usable account IDs.'
    );
  }

  return {
    ...response,
    accounts: normalizedAccounts,
  };
}

// ============================================================
// INTERNET PLANS
// ============================================================

async function getInternetPlans(provider) {
  const normalizedProvider =
    normalizeInternetProvider(provider);

  const serviceID =
    getInternetServiceId(normalizedProvider);

  const response = await vtpassRequest(
    `service-variations?serviceID=${encodeURIComponent(serviceID)}`,
    {},
    'GET'
  );

  const variations = response.content?.variations;

  if (!Array.isArray(variations)) {
    throw new Error(
      `${INTERNET_PROVIDERS[normalizedProvider].name} plans are currently unavailable.`
    );
  }

  return variations
    .map(normalizePlan)
    .filter(
      (plan) =>
        plan.variation_code &&
        Number.isFinite(plan.variation_amount) &&
        plan.variation_amount > 0
    );
}

// ============================================================
// PURCHASE VALIDATION
// ============================================================

function validateInternetPurchase({
  provider,
  customerId,
  variationCode,
  amount,
  phone,
}) {
  const normalizedProvider =
    normalizeInternetProvider(provider);

  const providerConfig =
    INTERNET_PROVIDERS[normalizedProvider];

  const normalizedCustomerId =
    String(customerId || '').trim();

  const normalizedVariationCode =
    String(variationCode || '').trim();

  const numericAmount = Number(amount);

  const normalizedPhone =
    String(phone || '').replace(/\D/g, '');

  if (!normalizedCustomerId) {
    throw new Error(
      'Customer account details are required.'
    );
  }

  if (!normalizedVariationCode) {
    throw new Error(
      'Please select an internet subscription plan.'
    );
  }

  if (
    !Number.isFinite(numericAmount) ||
    numericAmount < providerConfig.minAmount ||
    numericAmount > providerConfig.maxAmount
  ) {
    throw new Error(
      `${providerConfig.name} amount must be between ₦${providerConfig.minAmount.toLocaleString('en-NG')} and ₦${providerConfig.maxAmount.toLocaleString('en-NG')}.`
    );
  }

  if (!/^0[789][01]\d{8}$/.test(normalizedPhone)) {
    throw new Error(
      'Enter a valid 11-digit Nigerian phone number.'
    );
  }

  return {
    provider: normalizedProvider,
    serviceID: providerConfig.serviceID,
    customerId: normalizedCustomerId,
    variationCode: normalizedVariationCode,
    amount: numericAmount,
    phone: normalizedPhone,
  };
}

// ============================================================
// PURCHASE INTERNET SUBSCRIPTION
// ============================================================

async function purchaseInternet({
  provider,
  customerId,
  variationCode,
  amount,
  phone,
  requestId,
}) {
  const details = validateInternetPurchase({
    provider,
    customerId,
    variationCode,
    amount,
    phone,
  });

  const plans = await getInternetPlans(details.provider);

  const selectedPlan = plans.find(
    (plan) =>
      plan.variation_code === details.variationCode
  );

  if (!selectedPlan) {
    throw new Error(
      'The selected internet plan is no longer available.'
    );
  }

  if (
    Number(selectedPlan.variation_amount) !== details.amount
  ) {
    throw new Error(
      'The selected plan amount does not match the current provider price.'
    );
  }

  // Use the ID already saved by the controller.
  // Only generate a new ID if no ID was supplied.
  const actualRequestId =
    String(requestId || '').trim() ||
    generateInternetRequestId();

  const payload = {
    request_id: actualRequestId,
    serviceID: details.serviceID,
    billersCode: details.customerId,
    variation_code: details.variationCode,
    amount: details.amount,
    phone: details.phone,
  };

  // Spectranet requires quantity: 1.
  if (details.provider === 'spectranet') {
    payload.quantity = 1;
  }

  const response = await vtpassRequest(
    'pay',
    payload,
    'POST'
  );

  return {
    provider: details.provider,
    serviceID: details.serviceID,
    requestId: actualRequestId,
    customerId: details.customerId,
    variationCode: details.variationCode,
    amount: details.amount,
    phone: details.phone,
    plan: selectedPlan,
    response,
    code: getProviderCode(response),
    transactionStatus: getProviderTransactionStatus(response),
    successful: isProviderSuccessful(response),
  };
}

// ============================================================
// REQUERY INTERNET TRANSACTION
// ============================================================

async function requeryInternetTransaction(requestId) {
  const normalizedRequestId =
    String(requestId || '').trim();

  if (!normalizedRequestId) {
    throw new Error(
      'Internet transaction request ID is required.'
    );
  }

  const response = await vtpassRequest(
    'requery',
    {
      request_id: normalizedRequestId,
    },
    'POST'
  );

  return {
    requestId: normalizedRequestId,
    response,
    code: getProviderCode(response),
    transactionStatus: getProviderTransactionStatus(response),
    successful: isProviderSuccessful(response),
  };
}

// ============================================================
// EXPORTS
// ============================================================

module.exports = {
  INTERNET_PROVIDERS,
  normalizeInternetProvider,
  getInternetServiceId,
  generateInternetRequestId,
  vtpassRequest,
  verifySmileEmail,
  getInternetPlans,
  purchaseInternet,
  requeryInternetTransaction,
  getProviderCode,
  getProviderTransactionStatus,
  isProviderSuccessful,
};

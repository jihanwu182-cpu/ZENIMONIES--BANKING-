
const {
  generateRequestId,
} = require('./vtpassService');

// ============================================================
// ZENIMONIES
// EDUCATION PAYMENT SERVICE
// VTPASS
//
// Supported:
// - WAEC Registration
// - WAEC Result Checker
// - JAMB
// ============================================================

const VTPASS_BASE_URL = (
  process.env.VTPASS_BASE_URL ||
  'https://sandbox.vtpass.com'
).replace(/\/+$/, '');

const VTPASS_API_KEY = process.env.VTPASS_API_KEY;
const VTPASS_PUBLIC_KEY = process.env.VTPASS_PUBLIC_KEY;
const VTPASS_SECRET_KEY = process.env.VTPASS_SECRET_KEY;

// ============================================================
// SERVICE IDS
// ============================================================

const EDUCATION_SERVICE_IDS = {
  WAEC_REGISTRATION: 'waec-registration',
  WAEC_RESULT: 'waec',
  JAMB: 'jamb',
};

// ============================================================
// CONFIGURATION
// ============================================================

const validateConfig = () => {
  const missing = [];

  if (!VTPASS_API_KEY) missing.push('VTPASS_API_KEY');
  if (!VTPASS_PUBLIC_KEY) missing.push('VTPASS_PUBLIC_KEY');
  if (!VTPASS_SECRET_KEY) missing.push('VTPASS_SECRET_KEY');

  if (missing.length) {
    const error = new Error(
      `Missing VTpass environment variables: ${missing.join(', ')}`
    );

    error.code = 'VTPASS_CONFIGURATION_ERROR';
    throw error;
  }
};

// ============================================================
// NORMALIZE SERVICE
// ============================================================

const normalizeEducationService = (service) => {
  if (!service) return null;

  const value = String(service).trim().toLowerCase();

  const serviceMap = {
    'waec-registration': EDUCATION_SERVICE_IDS.WAEC_REGISTRATION,
    waec_registration: EDUCATION_SERVICE_IDS.WAEC_REGISTRATION,
    waec: EDUCATION_SERVICE_IDS.WAEC_RESULT,
    'waec-result': EDUCATION_SERVICE_IDS.WAEC_RESULT,
    waec_result: EDUCATION_SERVICE_IDS.WAEC_RESULT,
    jamb: EDUCATION_SERVICE_IDS.JAMB,
  };

  return serviceMap[value] || null;
};

const getEducationServiceId = (service) => {
  const serviceId = normalizeEducationService(service);

  if (!serviceId) {
    const error = new Error('Unsupported education service.');
    error.code = 'UNSUPPORTED_EDUCATION_SERVICE';
    throw error;
  }

  return serviceId;
};

// ============================================================
// VTPASS HTTP REQUEST
// ============================================================

const vtpassRequest = async ({
  endpoint,
  method = 'GET',
  body = null,
}) => {
  validateConfig();

  const headers = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };

  if (method === 'GET') {
    headers['api-key'] = VTPASS_API_KEY;
    headers['public-key'] = VTPASS_PUBLIC_KEY;
  } else if (method === 'POST') {
    headers['api-key'] = VTPASS_API_KEY;
    headers['secret-key'] = VTPASS_SECRET_KEY;
  }

  const controller = new AbortController();

  const timeout = setTimeout(() => {
    controller.abort();
  }, 30000);

  try {
    const response = await fetch(
      `${VTPASS_BASE_URL}${endpoint}`,
      {
        method,
        headers,
        body: body !== null ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      }
    );

    const responseText = await response.text();

    let data;

    try {
      data = responseText ? JSON.parse(responseText) : null;
    } catch {
      data = { raw: responseText };
    }

    if (!response.ok) {
      const error = new Error(
        data?.response_description ||
        data?.message ||
        `VTpass request failed with status ${response.status}.`
      );

      error.code = 'VTPASS_HTTP_ERROR';
      error.status = response.status;
      error.response = data;

      throw error;
    }

    return data;
  } catch (error) {
    if (error?.name === 'AbortError') {
      const timeoutError = new Error(
        'VTpass request timed out. Check the transaction status before retrying.'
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
// GET EDUCATION VARIATIONS
// ============================================================

const getEducationVariations = async (service) => {
  const serviceId = getEducationServiceId(service);

  const result = await vtpassRequest({
    endpoint:
      `/api/service-variations?serviceID=${encodeURIComponent(serviceId)}`,
    method: 'GET',
  });

  const variations =
    result?.content?.variations ||
    result?.content?.varations ||
    [];

  return {
    serviceID: serviceId,
    variations: Array.isArray(variations) ? variations : [],
    responseDescription: result?.response_description || null,
    raw: result,
  };
};

// ============================================================
// VERIFY JAMB PROFILE
// ============================================================

const verifyJambProfile = async ({
  profileId,
  variationCode,
  service = 'jamb',
}) => {
  const serviceId = getEducationServiceId(service);

  if (serviceId !== EDUCATION_SERVICE_IDS.JAMB) {
    const error = new Error(
      'JAMB profile verification is only available for JAMB.'
    );

    error.code = 'INVALID_JAMB_SERVICE';
    throw error;
  }

  const cleanProfileId = String(profileId || '').trim();
  const cleanVariationCode = String(variationCode || '').trim();

  if (!cleanProfileId) {
    const error = new Error('JAMB Profile ID is required.');
    error.code = 'JAMB_PROFILE_ID_REQUIRED';
    throw error;
  }

  if (!cleanVariationCode) {
    const error = new Error('JAMB variation code is required.');
    error.code = 'EDUCATION_VARIATION_REQUIRED';
    throw error;
  }

  const requestId = generateRequestId();

  const result = await vtpassRequest({
    endpoint: '/api/merchant-verify',
    method: 'POST',
    body: {
      request_id: requestId,
      serviceID: serviceId,
      billersCode: cleanProfileId,
      type: cleanVariationCode,
    },
  });

  return {
    requestId,
    serviceID: serviceId,
    profileId: cleanProfileId,
    variationCode: cleanVariationCode,
    response: result,
  };
};

// ============================================================
// PURCHASE EDUCATION
// ============================================================

const purchaseEducation = async ({
  service,
  billersCode = null,
  profileId = null,
  variationCode,
  amount,
  phone,
  additionalFields = {},
  requestId = null,
}) => {
  const serviceId = getEducationServiceId(service);

  const cleanVariationCode = String(variationCode || '').trim();
  const cleanPhone = String(phone || '').replace(/\s+/g, '').trim();
  const numericAmount = Number(amount);

  if (!cleanVariationCode) {
    const error = new Error('Education variation code is required.');
    error.code = 'EDUCATION_VARIATION_REQUIRED';
    throw error;
  }

  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    const error = new Error('A valid education payment amount is required.');
    error.code = 'INVALID_EDUCATION_AMOUNT';
    throw error;
  }

  if (!/^0\d{10}$/.test(cleanPhone)) {
    const error = new Error('A valid Nigerian phone number is required.');
    error.code = 'INVALID_PHONE_NUMBER';
    throw error;
  }

  const cleanProfileId = String(
    profileId || billersCode || ''
  ).trim();

  if (
    serviceId === EDUCATION_SERVICE_IDS.JAMB &&
    !cleanProfileId
  ) {
    const error = new Error('JAMB Profile ID is required.');
    error.code = 'JAMB_PROFILE_ID_REQUIRED';
    throw error;
  }

  const cleanRequestId = String(
    requestId || generateRequestId()
  ).trim();

  if (!cleanRequestId) {
    const error = new Error('A valid VTpass request ID is required.');
    error.code = 'REQUEST_ID_REQUIRED';
    throw error;
  }

  // Protected fields are created here and cannot be overridden.
  const payload = {
    request_id: cleanRequestId,
    serviceID: serviceId,
  };

  if (serviceId === EDUCATION_SERVICE_IDS.JAMB) {
    payload.billersCode = cleanProfileId;
  }

  payload.variation_code = cleanVariationCode;
  payload.amount = numericAmount;
  payload.phone = cleanPhone;

  // WAEC quantity is optional. Accept only a valid positive integer.
  if (
    serviceId !== EDUCATION_SERVICE_IDS.JAMB &&
    additionalFields?.quantity !== undefined
  ) {
    const quantity = Number(additionalFields.quantity);

    if (
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > 100
    ) {
      const error = new Error('Invalid education product quantity.');
      error.code = 'INVALID_EDUCATION_QUANTITY';
      throw error;
    }

    payload.quantity = quantity;
  }

  let result;

  try {
    result = await vtpassRequest({
      endpoint: '/api/pay',
      method: 'POST',
      body: payload,
    });
  } catch (error) {
    // Preserve the ID so the controller can reconcile a timeout.
    error.requestId = cleanRequestId;
    throw error;
  }

  return {
    requestId: cleanRequestId,
    serviceID: serviceId,
    billersCode:
      serviceId === EDUCATION_SERVICE_IDS.JAMB
        ? cleanProfileId
        : null,
    variationCode: cleanVariationCode,
    amount: numericAmount,
    phone: cleanPhone,
    response: result,
  };
};

// ============================================================
// REQUERY EDUCATION TRANSACTION
// ============================================================

const requeryEducationTransaction = async (requestId) => {
  const cleanRequestId = String(requestId || '').trim();

  if (!cleanRequestId) {
    const error = new Error('VTpass request ID is required.');
    error.code = 'REQUEST_ID_REQUIRED';
    throw error;
  }

  return vtpassRequest({
    endpoint: '/api/requery',
    method: 'POST',
    body: {
      request_id: cleanRequestId,
    },
  });
};

// ============================================================
// PROVIDER STATUS
// Unknown statuses remain pending.
// Never refund an unclear provider response.
// ============================================================

const getEducationProviderStatus = (providerResponse) => {
  const transaction =
    providerResponse?.content?.transactions ||
    providerResponse?.data?.content?.transactions ||
    providerResponse?.transaction ||
    {};

  const code = String(
    providerResponse?.code ||
    providerResponse?.response_code ||
    ''
  ).trim();

  const status = String(
    transaction?.status ||
    providerResponse?.status ||
    providerResponse?.transaction_status ||
    ''
  ).trim().toLowerCase();

  if (
    ['delivered', 'completed', 'success', 'successful'].includes(status)
  ) {
    return 'completed';
  }

  if (
    ['failed', 'failure', 'rejected', 'cancelled', 'canceled'].includes(status)
  ) {
    return 'failed';
  }

  if (
    code === '000' &&
    ['delivered', 'completed', 'success', 'successful'].includes(status)
  ) {
    return 'completed';
  }

  // VTpass commonly uses 099 for processing.
  // Unknown response codes/statuses are not safe to refund.
  return 'pending';
};

// ============================================================
// EXPORTS
// ============================================================

module.exports = {
  EDUCATION_SERVICE_IDS,
  normalizeEducationService,
  getEducationServiceId,
  getEducationVariations,
  verifyJambProfile,
  purchaseEducation,
  requeryEducationTransaction,
  getEducationProviderStatus,
};

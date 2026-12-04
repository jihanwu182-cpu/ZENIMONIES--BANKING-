
const crypto = require('crypto');
const pool = require('../config/database');

const {
  generateRequestId,
} = require('../services/vtpassService');

const {
  EDUCATION_SERVICE_IDS,
  getEducationServiceId,
  getEducationVariations,
  verifyJambProfile,
  purchaseEducation,
  requeryEducationTransaction,
  getEducationProviderStatus,
} = require('../services/educationService');

// ============================================================
// ZENIMONIES
// EDUCATION PAYMENT CONTROLLER
//
// Supported:
// - WAEC Registration PIN
// - WAEC Result Checker PIN
// - JAMB PIN
//
// Uses bill_payments and central transactions tables.
// ============================================================

// ============================================================
// HELPERS
// ============================================================

const createReference = () =>
  `ZEDU-${Date.now()}-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;

const getUserId = (req) =>
  req.user?.id ||
  req.user?.userId ||
  req.user?.user_id ||
  null;

const cleanString = (value) =>
  String(value || '').trim();

const cleanPhoneNumber = (phone) =>
  String(phone || '').replace(/\s+/g, '').trim();

const isValidPhoneNumber = (phone) =>
  /^0\d{10}$/.test(cleanPhoneNumber(phone));

const getServiceName = (service) => {
  switch (service) {
    case EDUCATION_SERVICE_IDS.WAEC_REGISTRATION:
      return 'WAEC Registration PIN';

    case EDUCATION_SERVICE_IDS.WAEC_RESULT:
      return 'WAEC Result Checker PIN';

    case EDUCATION_SERVICE_IDS.JAMB:
      return 'JAMB PIN';

    default:
      return 'Education Payment';
  }
};

const getProviderReference = (
  providerResponse,
  fallbackRequestId = null
) =>
  providerResponse?.content?.transactions?.transactionId ||
  providerResponse?.transactionId ||
  providerResponse?.requestId ||
  fallbackRequestId ||
  null;

const getProviderMessage = (providerResponse) =>
  providerResponse?.response_description ||
  providerResponse?.message ||
  providerResponse?.content?.transactions?.response_description ||
  null;

const extractPurchasedCode = (providerResponse) =>
  providerResponse?.purchased_code ||
  providerResponse?.Pin ||
  providerResponse?.pin ||
  providerResponse?.content?.transactions?.purchased_code ||
  providerResponse?.content?.transactions?.token ||
  null;

const extractTokens = (providerResponse) => {
  if (Array.isArray(providerResponse?.tokens)) {
    return providerResponse.tokens;
  }

  if (Array.isArray(providerResponse?.content?.tokens)) {
    return providerResponse.content.tokens;
  }

  return [];
};

// ============================================================
// GET EDUCATION PLANS
//
// GET /api/education/plans?service=waec
// GET /api/education/plans?service=waec-registration
// GET /api/education/plans?service=jamb
// ============================================================

const getPlans = async (req, res) => {
  try {
    const service = cleanString(req.query?.service);

    if (!service) {
      return res.status(400).json({
        success: false,
        code: 'EDUCATION_SERVICE_REQUIRED',
        message: 'Education service is required.',
      });
    }

    const serviceId = getEducationServiceId(service);

    const result = await getEducationVariations(serviceId);

    const plans = Array.isArray(result.variations)
      ? result.variations.map((variation) => ({
          variation_code:
            variation?.variation_code ||
            variation?.variationCode ||
            null,

          name:
            variation?.name ||
            variation?.product_name ||
            null,

          amount: Number(
            variation?.variation_amount ??
            variation?.amount ??
            0
          ),

          fixedPrice: variation?.fixedPrice ?? null,
        }))
      : [];

    return res.status(200).json({
      success: true,
      serviceID: serviceId,
      serviceName: getServiceName(serviceId),
      plans,
      responseDescription: result.responseDescription || null,
    });
  } catch (error) {
    console.error(
      'Get education plans error:',
      error?.code || error?.message || 'Unknown error'
    );

    const statusMap = {
      UNSUPPORTED_EDUCATION_SERVICE: 400,
      VTPASS_CONFIGURATION_ERROR: 500,
      VTPASS_TIMEOUT: 504,
    };

    return res.status(statusMap[error?.code] || 500).json({
      success: false,
      code: error?.code || 'EDUCATION_PLANS_ERROR',
      message: error?.message || 'Unable to load education plans.',
    });
  }
};

// ============================================================
// VERIFY JAMB PROFILE
//
// POST /api/education/jamb/verify
//
// Body:
// {
//   "profile_id": "0123456789",
//   "variation_code": "utme-no-mock"
// }
//
// No wallet debit occurs here.
// ============================================================

const verifyJamb = async (req, res) => {
  try {
    const userId = getUserId(req);

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required.',
      });
    }

    const profileId = cleanString(
      req.body?.profile_id ||
      req.body?.profileId
    );

    const variationCode = cleanString(
      req.body?.variation_code ||
      req.body?.variationCode
    );

    if (!profileId) {
      return res.status(400).json({
        success: false,
        code: 'JAMB_PROFILE_ID_REQUIRED',
        message: 'JAMB Profile ID is required.',
      });
    }

    if (!variationCode) {
      return res.status(400).json({
        success: false,
        code: 'EDUCATION_VARIATION_REQUIRED',
        message: 'JAMB variation code is required.',
      });
    }

    const result = await verifyJambProfile({
      profileId,
      variationCode,
      service: 'jamb',
    });

const providerResponse = result.response;

const customerName =
  providerResponse?.content?.Customer_Name ||
  providerResponse?.content?.customer_name ||
  null;

// VTpass JAMB verification uses code 000
// and Customer_Name to indicate successful verification.
const verificationSuccessful =
  String(providerResponse?.code || '').trim() === '000' &&
  Boolean(customerName);

if (!verificationSuccessful) {
  const providerStatus =
    getEducationProviderStatus(providerResponse);

  return res.status(
    providerStatus === 'pending' ? 202 : 400
  ).json({
    success: false,
    status: providerStatus,
    code: 'JAMB_PROFILE_VERIFICATION_FAILED',
    profileId,
    requestId: result.requestId,
    message:
      getProviderMessage(providerResponse) ||
      (
        providerStatus === 'pending'
          ? 'JAMB profile verification is being processed.'
          : 'JAMB Profile ID could not be verified.'
      ),
  });
}

return res.status(200).json({
  success: true,
  status: 'completed',
  profileId,
  customerName,
  requestId: result.requestId,
  message: 'JAMB Profile ID verified successfully.',
});
  } catch (error) {
    console.error(
      'JAMB profile verification error:',
      error?.code || error?.message || 'Unknown error'
    );

    const statusMap = {
      JAMB_PROFILE_ID_REQUIRED: 400,
      EDUCATION_VARIATION_REQUIRED: 400,
      INVALID_JAMB_SERVICE: 400,
      VTPASS_CONFIGURATION_ERROR: 500,
      VTPASS_TIMEOUT: 504,
      VTPASS_HTTP_ERROR: 502,
    };

    return res.status(statusMap[error?.code] || 502).json({
      success: false,
      code: error?.code || 'JAMB_PROFILE_VERIFICATION_FAILED',
      message:
        error?.message ||
        'Unable to verify the JAMB Profile ID.',
    });
  }
};

// ============================================================
// PURCHASE EDUCATION PRODUCT
//
// POST /api/education
//
// WAEC:
// {
//   "service": "waec",
//   "variation_code": "waecdirect",
//   "phone": "08012345678"
// }
//
// WAEC Registration:
// {
//   "service": "waec-registration",
//   "variation_code": "...",
//   "phone": "08012345678"
// }
//
// JAMB:
// {
//   "service": "jamb",
//   "variation_code": "utme-no-mock",
//   "profile_id": "0123456789",
//   "phone": "08012345678"
// }
//
// transaction_pin is handled by transactionPinMiddleware.
// ============================================================

const purchase = async (req, res) => {
  const userId = getUserId(req);

  if (!userId) {
    return res.status(401).json({
      success: false,
      message: 'Authentication required.',
    });
  }

  const serviceInput = cleanString(
    req.body?.service ||
    req.body?.service_id ||
    req.body?.serviceID
  );

  if (!serviceInput) {
    return res.status(400).json({
      success: false,
      code: 'EDUCATION_SERVICE_REQUIRED',
      message: 'Education service is required.',
    });
  }

  let serviceId;

  try {
    serviceId = getEducationServiceId(serviceInput);
  } catch (error) {
    return res.status(400).json({
      success: false,
      code: error?.code || 'UNSUPPORTED_EDUCATION_SERVICE',
      message: error?.message || 'Unsupported education service.',
    });
  }

  const variationCode = cleanString(
    req.body?.variation_code ||
    req.body?.variationCode
  );

  if (!variationCode) {
    return res.status(400).json({
      success: false,
      code: 'EDUCATION_VARIATION_REQUIRED',
      message: 'Please select an education plan.',
    });
  }

  const phone = cleanPhoneNumber(req.body?.phone);

  if (!isValidPhoneNumber(phone)) {
    return res.status(400).json({
      success: false,
      code: 'INVALID_PHONE_NUMBER',
      message: 'Enter a valid Nigerian phone number.',
    });
  }

  const profileId = cleanString(
    req.body?.profile_id ||
    req.body?.profileId
  );

  if (
    serviceId === EDUCATION_SERVICE_IDS.JAMB &&
    !profileId
  ) {
    return res.status(400).json({
      success: false,
      code: 'JAMB_PROFILE_ID_REQUIRED',
      message: 'JAMB Profile ID is required.',
    });
  }

  // ==========================================================
  // VERIFY CURRENT VTPASS PRICE
  // Never trust the frontend price.
  // ==========================================================

  let variationsResult;

  try {
    variationsResult = await getEducationVariations(serviceId);
  } catch (error) {
    console.error(
      'Education variation lookup error:',
      error?.code || error?.message || 'Unknown error'
    );

    return res.status(502).json({
      success: false,
      code: error?.code || 'EDUCATION_VARIATION_LOOKUP_FAILED',
      message:
        'Unable to verify the selected education plan right now. Please try again.',
    });
  }

  const selectedVariation =
    variationsResult.variations.find(
      (variation) =>
        String(
          variation?.variation_code ||
          variation?.variationCode ||
          ''
        ).trim() === variationCode
    );

  if (!selectedVariation) {
    return res.status(400).json({
      success: false,
      code: 'INVALID_EDUCATION_PLAN',
      message:
        'The selected education plan is no longer available. Please refresh the plans and try again.',
    });
  }

  const amount = Number(
    selectedVariation?.variation_amount ??
    selectedVariation?.amount
  );

  if (!Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({
      success: false,
      code: 'INVALID_EDUCATION_PLAN_AMOUNT',
      message: 'The selected education plan has an invalid price.',
    });
  }

  // ==========================================================
  // VALIDATE QUANTITY
  // ==========================================================

  let quantity = 1;

  if (
    serviceId === EDUCATION_SERVICE_IDS.WAEC_RESULT ||
    serviceId === EDUCATION_SERVICE_IDS.WAEC_REGISTRATION
  ) {
    quantity = Number(req.body?.quantity ?? 1);

    if (
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > 100
    ) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_EDUCATION_QUANTITY',
        message: 'Enter a valid education product quantity.',
      });
    }
  }

  // ==========================================================
  // JAMB PROFILE VERIFICATION BEFORE WALLET DEBIT
  // ==========================================================

  let jambVerification = null;

  if (serviceId === EDUCATION_SERVICE_IDS.JAMB) {
    try {
      jambVerification = await verifyJambProfile({
        profileId,
        variationCode,
        service: 'jamb',
      });

      const verificationStatus =
        getEducationProviderStatus(
          jambVerification.response
        );

      if (verificationStatus !== 'completed') {
        return res.status(
          verificationStatus === 'pending' ? 202 : 400
        ).json({
          success: verificationStatus === 'pending',
          status: verificationStatus,
          code: 'JAMB_PROFILE_VERIFICATION_FAILED',
          message:
            getProviderMessage(jambVerification.response) ||
            (
              verificationStatus === 'pending'
                ? 'JAMB profile verification is still processing. Please try again later.'
                : 'JAMB Profile ID could not be verified. No money was deducted.'
            ),
        });
      }
    } catch (error) {
      console.error(
        'JAMB purchase profile verification error:',
        error?.code || error?.message || 'Unknown error'
      );

      return res.status(
        error?.code === 'VTPASS_TIMEOUT' ? 504 : 400
      ).json({
        success: false,
        code: error?.code || 'JAMB_PROFILE_VERIFICATION_FAILED',
        message:
          error?.message ||
          'The JAMB Profile ID could not be verified. No money was deducted.',
      });
    }
  }

  // ==========================================================
  // LOCAL REFERENCES
  // Generate provider request ID BEFORE contacting VTpass.
  // ==========================================================

  const reference = createReference();
  const providerRequestId = generateRequestId();

  const serviceName = getServiceName(serviceId);

  // WAEC uses phone as local customer reference.
  // JAMB uses the actual JAMB profile ID.
  const billersCode =
    serviceId === EDUCATION_SERVICE_IDS.JAMB
      ? profileId
      : phone;

  // ==========================================================
  // STEP 1: RESERVE / DEBIT CUSTOMER WALLET
  // ==========================================================

  const client = await pool.connect();

  let account;
  let billPaymentId;

  try {
    await client.query('BEGIN');

    const accountResult = await client.query(
      `
      SELECT
        id,
        user_id,
        account_number,
        currency,
        balance,
        status
      FROM accounts
      WHERE user_id = $1
        AND currency = 'NGN'
        AND status = 'active'
      ORDER BY created_at ASC
      LIMIT 1
      FOR UPDATE
      `,
      [userId]
    );

    if (accountResult.rows.length === 0) {
      await client.query('ROLLBACK');

      return res.status(404).json({
        success: false,
        message: 'Active NGN wallet account not found.',
      });
    }

    account = accountResult.rows[0];

    const balance = Number(account.balance);

    if (!Number.isFinite(balance)) {
      await client.query('ROLLBACK');

      return res.status(500).json({
        success: false,
        message: 'Unable to read wallet balance.',
      });
    }

    if (balance < amount * quantity) {
      await client.query('ROLLBACK');

      return res.status(400).json({
        success: false,
        code: 'INSUFFICIENT_BALANCE',
        message: 'Insufficient wallet balance.',
      });
    }

    const totalAmount = amount * quantity;

    const balanceBefore = balance;
    const balanceAfter = balance - totalAmount;

    // --------------------------------------------------------
    // CREATE PENDING BILL PAYMENT
    // Provider request ID is saved immediately.
    // --------------------------------------------------------

    const paymentResult = await client.query(
      `
      INSERT INTO bill_payments (
        account_id,
        biller_id,
        category,
        biller_name,
        customer_reference,
        customer_name,
        amount,
        currency,
        reference,
        provider_request_id,
        status
      )
      VALUES (
        $1,
        NULL,
        'education',
        $2,
        $3,
        $4,
        $5,
        'NGN',
        $6,
        $7,
        'pending'
      )
      RETURNING id
      `,
      [
        account.id,
        serviceName,
        billersCode,
        jambVerification?.response?.content?.Customer_Name || null,
        totalAmount,
        reference,
        providerRequestId,
      ]
    );

    billPaymentId = paymentResult.rows[0].id;

    // --------------------------------------------------------
    // DEBIT WALLET
    // --------------------------------------------------------

    await client.query(
      `
      UPDATE accounts
      SET
        balance = $1,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $2
      `,
      [balanceAfter, account.id]
    );

    // --------------------------------------------------------
    // CENTRAL TRANSACTION
    // --------------------------------------------------------

    await client.query(
      `
      INSERT INTO transactions (
        account_id,
        type,
        amount,
        currency,
        reference,
        description,
        status,
        balance_before,
        balance_after
      )
      VALUES (
        $1,
        'education_payment',
        $2,
        'NGN',
        $3,
        $4,
        'pending',
        $5,
        $6
      )
      `,
      [
        account.id,
        totalAmount,
        reference,
        `${serviceName} - ${variationCode}`,
        balanceBefore,
        balanceAfter,
      ]
    );

    await client.query('COMMIT');
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (_) {}

    console.error(
      'Education wallet transaction error:',
      error?.message || 'Unknown error'
    );

    return res.status(500).json({
      success: false,
      code: 'EDUCATION_WALLET_TRANSACTION_FAILED',
      message: 'Unable to start the education payment.',
    });
  } finally {
    client.release();
  }

  // ==========================================================
  // STEP 2: SEND PAYMENT TO VTPASS
  // ==========================================================

  let providerResult;

  try {
    providerResult = await purchaseEducation({
      service: serviceId,
      billersCode,
      profileId,
      variationCode,
      amount: totalAmount,
      phone,
      requestId: providerRequestId,

      additionalFields:
        serviceId === EDUCATION_SERVICE_IDS.WAEC_RESULT ||
        serviceId === EDUCATION_SERVICE_IDS.WAEC_REGISTRATION
          ? { quantity }
          : {},
    });
  } catch (error) {
    console.error(
      'VTpass education purchase error:',
      error?.code || error?.message || 'Unknown error'
    );

    // Never automatically refund an uncertain provider outcome.
    try {
      await pool.query(
        `
        UPDATE bill_payments
        SET
          provider_request_id = $1,
          provider_response = $2,
          status = 'pending'
        WHERE id = $3
          AND status = 'pending'
        `,
        [
          providerRequestId,
          {
            error: error?.message || 'VTpass request outcome unknown.',
            code: error?.code || 'VTPASS_REQUEST_ERROR',
          },
          billPaymentId,
        ]
      );
    } catch (databaseError) {
      console.error(
        'Education pending reconciliation update error:',
        databaseError?.message
      );
    }

    return res.status(202).json({
      success: true,
      status: 'pending',
      reference,
      requestId: providerRequestId,
      message:
        'Your education payment is being processed. We are checking the provider status.',
    });
  }

  const providerResponse = providerResult.response;

  const providerStatus =
    getEducationProviderStatus(providerResponse);

  const providerReference = getProviderReference(
    providerResponse,
    providerResult.requestId
  );

  const providerMessage = getProviderMessage(providerResponse);

  const purchasedCode = extractPurchasedCode(providerResponse);

  const tokens = extractTokens(providerResponse);

  const totalAmount = amount * quantity;

  // ==========================================================
  // STEP 3: COMPLETED
  // ==========================================================

  if (providerStatus === 'completed') {
    try {
      await pool.query(
        `
        UPDATE bill_payments
        SET
          provider_request_id = $1,
          provider_reference = $2,
          provider_response = $3,
          commission_details = $4,
          status = 'completed',
          completed_at = CURRENT_TIMESTAMP
        WHERE id = $5
          AND status = 'pending'
        `,
        [
          providerRequestId,
          providerReference,
          providerResponse,
          providerResponse?.content?.transactions?.commission_details || null,
          billPaymentId,
        ]
      );

      await pool.query(
        `
        UPDATE transactions
        SET status = 'completed'
        WHERE reference = $1
          AND status = 'pending'
        `,
        [reference]
      );
    } catch (error) {
      console.error(
        'Education completion update error:',
        error?.message || 'Unknown error'
      );

      return res.status(202).json({
        success: true,
        status: 'pending',
        reference,
        requestId: providerRequestId,
        message:
          'The education payment was processed by the provider and is being finalized in your account.',
      });
    }

    return res.status(200).json({
      success: true,
      status: 'completed',
      reference,
      requestId: providerRequestId,
      providerReference,
      service: serviceId,
      serviceName,
      variationCode,
      quantity,
      amount: totalAmount,
      phone,
      profileId:
        serviceId === EDUCATION_SERVICE_IDS.JAMB
          ? profileId
          : null,
      purchasedCode,
      tokens,
      customerName:
        jambVerification?.response?.content?.Customer_Name ||
        providerResponse?.content?.transactions?.name ||
        null,
      message: 'Education payment successful.',
    });
  }

  // ==========================================================
  // STEP 4: PENDING OR UNKNOWN
  // ==========================================================

  if (providerStatus === 'pending') {
    try {
      await pool.query(
        `
        UPDATE bill_payments
        SET
          provider_request_id = $1,
          provider_reference = $2,
          provider_response = $3,
          status = 'pending'
        WHERE id = $4
          AND status = 'pending'
        `,
        [
          providerRequestId,
          providerReference,
          providerResponse,
          billPaymentId,
        ]
      );

      await pool.query(
        `
        UPDATE transactions
        SET status = 'pending'
        WHERE reference = $1
          AND status = 'pending'
        `,
        [reference]
      );
    } catch (error) {
      console.error(
        'Education pending update error:',
        error?.message || 'Unknown error'
      );
    }

    return res.status(202).json({
      success: true,
      status: 'pending',
      reference,
      requestId: providerRequestId,
      providerReference,
      service: serviceId,
      serviceName,
      variationCode,
      quantity,
      amount: totalAmount,
      phone,
      profileId:
        serviceId === EDUCATION_SERVICE_IDS.JAMB
          ? profileId
          : null,
      message:
        'Your education payment is being processed. Please check your transaction history for the final status.',
    });
  }

  // ==========================================================
  // STEP 5: EXPLICIT PROVIDER FAILURE
  // Refund only after provider confirms failure.
  // ==========================================================

  const refundClient = await pool.connect();

  try {
    await refundClient.query('BEGIN');

    const lockedPaymentResult = await refundClient.query(
      `
      SELECT
        id,
        account_id,
        amount,
        currency,
        reference,
        status,
        biller_name
      FROM bill_payments
      WHERE id = $1
      FOR UPDATE
      `,
      [billPaymentId]
    );

    if (lockedPaymentResult.rows.length === 0) {
      throw new Error('Education payment not found during refund.');
    }

    const lockedPayment = lockedPaymentResult.rows[0];

    if (lockedPayment.status !== 'pending') {
      await refundClient.query('COMMIT');

      return res.status(202).json({
        success: true,
        status: lockedPayment.status,
        reference,
        message: 'This education payment has already been finalized.',
      });
    }

    const lockedAccount = await refundClient.query(
      `
      SELECT id, balance
      FROM accounts
      WHERE id = $1
      FOR UPDATE
      `,
      [account.id]
    );

    if (lockedAccount.rows.length === 0) {
      throw new Error('Account not found during education refund.');
    }

    const currentBalance = Number(lockedAccount.rows[0].balance);
    const refundAmount = Number(lockedPayment.amount);

    if (
      !Number.isFinite(currentBalance) ||
      !Number.isFinite(refundAmount) ||
      refundAmount <= 0
    ) {
      throw new Error('Invalid education refund balance or amount.');
    }

    const refundedBalance = currentBalance + refundAmount;

    await refundClient.query(
      `
      UPDATE accounts
      SET
        balance = $1,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $2
      `,
      [refundedBalance, account.id]
    );

    await refundClient.query(
      `
      UPDATE bill_payments
      SET
        provider_request_id = $1,
        provider_reference = $2,
        provider_response = $3,
        commission_details = $4,
        status = 'failed',
        failure_reason = $5
      WHERE id = $6
        AND status = 'pending'
      `,
      [
        providerRequestId,
        providerReference,
        providerResponse,
        providerResponse?.content?.transactions?.commission_details || null,
        providerMessage || 'VTpass rejected the education payment.',
        billPaymentId,
      ]
    );

    await refundClient.query(
      `
      UPDATE transactions
      SET status = 'failed'
      WHERE reference = $1
        AND status = 'pending'
      `,
      [reference]
    );

    await refundClient.query(
      `
      INSERT INTO transactions (
        account_id,
        type,
        amount,
        currency,
        reference,
        description,
        status,
        balance_before,
        balance_after
      )
      VALUES (
        $1,
        'education_refund',
        $2,
        'NGN',
        $3,
        $4,
        'completed',
        $5,
        $6
      )
      `,
      [
        account.id,
        refundAmount,
        `${reference}-REFUND`,
        `Refund for failed ${serviceName}`,
        currentBalance,
        refundedBalance,
      ]
    );

    await refundClient.query('COMMIT');
  } catch (error) {
    try {
      await refundClient.query('ROLLBACK');
    } catch (_) {}

    console.error(
      'Education payment refund error:',
      error?.message || 'Unknown error'
    );

    return res.status(500).json({
      success: false,
      code: 'EDUCATION_REFUND_PENDING',
      reference,
      message:
        'The education provider rejected the payment, but wallet reconciliation requires attention. Please contact support with the transaction reference.',
    });
  } finally {
    refundClient.release();
  }

  return res.status(400).json({
    success: false,
    status: 'failed',
    reference,
    requestId: providerRequestId,
    service: serviceId,
    serviceName,
    variationCode,
    amount: totalAmount,
    message:
      providerMessage ||
      'Education payment failed. Your wallet has been refunded.',
  });
};

// ============================================================
// REQUERY EDUCATION TRANSACTION
//
// POST /api/education/requery
//
// Body:
// {
//   "request_id": "VTpass request ID"
// }
// ============================================================

const requery = async (req, res) => {
  const userId = getUserId(req);

  if (!userId) {
    return res.status(401).json({
      success: false,
      message: 'Authentication required.',
    });
  }

  const requestId = cleanString(
    req.body?.request_id ||
    req.body?.requestId
  );

  if (!requestId) {
    return res.status(400).json({
      success: false,
      code: 'REQUEST_ID_REQUIRED',
      message: 'VTpass request ID is required.',
    });
  }

  try {
    // ========================================================
    // FIND CUSTOMER PAYMENT
    // ========================================================

    const paymentResult = await pool.query(
      `
      SELECT
        bp.id,
        bp.account_id,
        bp.amount,
        bp.currency,
        bp.reference,
        bp.status,
        bp.provider_request_id,
        bp.provider_reference,
        bp.biller_name,
        bp.customer_reference
      FROM bill_payments bp
      INNER JOIN accounts a
        ON a.id = bp.account_id
      WHERE bp.provider_request_id = $1
        AND a.user_id = $2
        AND bp.category = 'education'
      LIMIT 1
      `,
      [requestId, userId]
    );

    if (paymentResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        code: 'EDUCATION_PAYMENT_NOT_FOUND',
        message: 'Education payment could not be found.',
      });
    }

    const payment = paymentResult.rows[0];

    if (payment.status === 'completed') {
      return res.status(200).json({
        success: true,
        status: 'completed',
        requestId,
        reference: payment.reference,
        providerReference: payment.provider_reference || requestId,
        message: 'This education payment has already been completed.',
      });
    }

    if (payment.status === 'failed') {
      return res.status(200).json({
        success: true,
        status: 'failed',
        requestId,
        reference: payment.reference,
        providerReference: payment.provider_reference || requestId,
        message: 'This education payment has already been marked as failed.',
      });
    }

    // ========================================================
    // ASK VTPASS FOR CURRENT STATUS
    // ========================================================

    const providerResponse =
      await requeryEducationTransaction(requestId);

    const providerStatus =
      getEducationProviderStatus(providerResponse);

    const providerReference = getProviderReference(
      providerResponse,
      requestId
    );

    const providerMessage =
      getProviderMessage(providerResponse);

    const purchasedCode =
      extractPurchasedCode(providerResponse);

    const tokens = extractTokens(providerResponse);

    // ========================================================
    // STILL PENDING OR UNKNOWN
    // ========================================================

    if (providerStatus === 'pending') {
      await pool.query(
        `
        UPDATE bill_payments
        SET
          provider_reference = $1,
          provider_response = $2,
          status = 'pending'
        WHERE id = $3
          AND status = 'pending'
        `,
        [
          providerReference,
          providerResponse,
          payment.id,
        ]
      );

      return res.status(200).json({
        success: true,
        status: 'pending',
        requestId,
        reference: payment.reference,
        providerReference,
        purchasedCode,
        tokens,
        providerResponse,
        message: 'The education payment is still being processed.',
      });
    }

    // ========================================================
    // COMPLETED
    // ========================================================

    if (providerStatus === 'completed') {
      const client = await pool.connect();

      try {
        await client.query('BEGIN');

        const lockedPaymentResult = await client.query(
          `
          SELECT id, status
          FROM bill_payments
          WHERE id = $1
          FOR UPDATE
          `,
          [payment.id]
        );

        if (
          lockedPaymentResult.rows.length === 0 ||
          lockedPaymentResult.rows[0].status !== 'pending'
        ) {
          await client.query('COMMIT');

          return res.status(200).json({
            success: true,
            status: lockedPaymentResult.rows[0]?.status || 'pending',
            requestId,
            reference: payment.reference,
            message: 'This education payment has already been finalized.',
          });
        }

        await client.query(
          `
          UPDATE bill_payments
          SET
            provider_reference = $1,
            provider_response = $2,
            status = 'completed',
            completed_at = CURRENT_TIMESTAMP
          WHERE id = $3
            AND status = 'pending'
          `,
          [
            providerReference,
            providerResponse,
            payment.id,
          ]
        );

        await client.query(
          `
          UPDATE transactions
          SET status = 'completed'
          WHERE reference = $1
            AND status = 'pending'
          `,
          [payment.reference]
        );

        await client.query('COMMIT');
      } catch (error) {
        try {
          await client.query('ROLLBACK');
        } catch (_) {}

        throw error;
      } finally {
        client.release();
      }

      return res.status(200).json({
        success: true,
        status: 'completed',
        requestId,
        reference: payment.reference,
        providerReference,
        purchasedCode,
        tokens,
        providerResponse,
        message: 'Education payment completed successfully.',
      });
    }

    // ========================================================
    // EXPLICIT PROVIDER FAILURE
    // REFUND CUSTOMER
    // ========================================================

    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      const lockedPaymentResult = await client.query(
        `
        SELECT
          id,
          account_id,
          amount,
          currency,
          reference,
          status,
          biller_name
        FROM bill_payments
        WHERE id = $1
        FOR UPDATE
        `,
        [payment.id]
      );

      if (lockedPaymentResult.rows.length === 0) {
        throw new Error('Education payment not found during requery.');
      }

      const lockedPayment = lockedPaymentResult.rows[0];

      if (lockedPayment.status !== 'pending') {
        await client.query('COMMIT');

        return res.status(200).json({
          success: true,
          status: lockedPayment.status,
          requestId,
          reference: lockedPayment.reference,
          message: 'This education payment has already been finalized.',
        });
      }

      const accountResult = await client.query(
        `
        SELECT id, balance
        FROM accounts
        WHERE id = $1
        FOR UPDATE
        `,
        [lockedPayment.account_id]
      );

      if (accountResult.rows.length === 0) {
        throw new Error('Customer account not found during refund.');
      }

      const currentBalance = Number(accountResult.rows[0].balance);
      const refundAmount = Number(lockedPayment.amount);

      if (
        !Number.isFinite(currentBalance) ||
        !Number.isFinite(refundAmount) ||
        refundAmount <= 0
      ) {
        throw new Error('Invalid education refund amount or balance.');
      }

      const refundedBalance = currentBalance + refundAmount;

      // ------------------------------------------------------
      // REFUND WALLET
      // ------------------------------------------------------

      await client.query(
        `
        UPDATE accounts
        SET
          balance = $1,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = $2
        `,
        [refundedBalance, lockedPayment.account_id]
      );

      // ------------------------------------------------------
      // MARK BILL PAYMENT FAILED
      // ------------------------------------------------------

      await client.query(
        `
        UPDATE bill_payments
        SET
          provider_reference = $1,
          provider_response = $2,
          status = 'failed',
          failure_reason = $3
        WHERE id = $4
          AND status = 'pending'
        `,
        [
          providerReference,
          providerResponse,
          providerMessage || 'VTpass rejected the education payment.',
          lockedPayment.id,
        ]
      );

      // ------------------------------------------------------
      // MARK ORIGINAL TRANSACTION FAILED
      // ------------------------------------------------------

      await client.query(
        `
        UPDATE transactions
        SET status = 'failed'
        WHERE reference = $1
          AND status = 'pending'
        `,
        [lockedPayment.reference]
      );

      // ------------------------------------------------------
      // CREATE REFUND TRANSACTION
      // ------------------------------------------------------

      await client.query(
        `
        INSERT INTO transactions (
          account_id,
          type,
          amount,
          currency,
          reference,
          description,
          status,
          balance_before,
          balance_after
        )
        VALUES (
          $1,
          'education_refund',
          $2,
          $3,
          $4,
          $5,
          'completed',
          $6,
          $7
        )
        `,
        [
          lockedPayment.account_id,
          refundAmount,
          lockedPayment.currency || 'NGN',
          `${lockedPayment.reference}-REFUND`,
          `Refund for failed ${lockedPayment.biller_name || 'education payment'}`,
          currentBalance,
          refundedBalance,
        ]
      );

      await client.query('COMMIT');

      return res.status(200).json({
        success: true,
        status: 'failed',
        refunded: true,
        requestId,
        reference: lockedPayment.reference,
        providerReference,
        refundAmount,
        purchasedCode,
        tokens,
        message:
          providerMessage ||
          'Education payment failed and your wallet has been refunded.',
      });
    } catch (refundError) {
      try {
        await client.query('ROLLBACK');
      } catch (_) {}

      console.error(
        'Education requery refund error:',
        refundError?.message || 'Unknown error'
      );

      return res.status(500).json({
        success: false,
        code: 'EDUCATION_REFUND_PENDING',
        reference: payment.reference,
        message:
          'The education provider rejected the payment, but the wallet refund requires reconciliation. Please contact support with the transaction reference.',
      });
    } finally {
      client.release();
    }
  } catch (error) {
    console.error(
      'Education transaction requery error:',
      error?.code || error?.message || 'Unknown error'
    );

    return res.status(
      error?.code === 'VTPASS_TIMEOUT' ? 504 : 502
    ).json({
      success: false,
      code: error?.code || 'EDUCATION_REQUERY_FAILED',
      message:
        error?.message ||
        'Unable to check the education payment status.',
    });
  }
};

// ============================================================
// EXPORTS
// ============================================================

module.exports = {
  getPlans,
  verifyJamb,
  purchase,
  requery,
};

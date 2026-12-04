
const crypto = require('crypto');
const pool = require('../config/database');

const {
  INSURANCE_SERVICE_IDS,
  generateRequestId,
  getInsurancePlans,
  getMotorInsuranceOptions,
  getMotorInsuranceLgas,
  getMotorInsuranceModels,
  purchaseInsurance,
  requeryInsurance,
} = require('../services/insuranceService');

// ============================================================
// ZENIMONIES
// INSURANCE PAYMENT CONTROLLER
//
// Supported:
// - Third-Party Motor Insurance
// - Personal Accident Insurance
//
// SAFEGUARDS:
// - Wallet debit and pending records are atomic.
// - Provider request ID is saved before provider purchase.
// - Provider timeouts remain pending.
// - Unknown provider responses remain pending.
// - Confirmed failures are refunded atomically.
// - Duplicate refunds are prevented.
// - Completion updates are atomic.
// ============================================================

// ============================================================
// HELPERS
// ============================================================

const createReference = () => {
  return `ZINS-${Date.now()}-${crypto
    .randomBytes(5)
    .toString('hex')
    .toUpperCase()}`;
};

const getUserId = (req) => {
  return (
    req.user?.id ||
    req.user?.userId ||
    req.user?.user_id ||
    null
  );
};

const cleanString = (value) => {
  return String(value || '').trim();
};

const cleanPhoneNumber = (phone) => {
  return String(phone || '')
    .replace(/\s+/g, '')
    .trim();
};

const isValidPhoneNumber = (phone) => {
  return /^0\d{10}$/.test(
    cleanPhoneNumber(phone)
  );
};

const getInsuranceServiceName = (service) => {
  switch (service) {
    case INSURANCE_SERVICE_IDS.MOTOR:
      return 'Third-Party Motor Insurance';

    case INSURANCE_SERVICE_IDS.PERSONAL_ACCIDENT:
      return 'Personal Accident Insurance';

    default:
      return 'Insurance Payment';
  }
};

// Identify the original VTpass service from the stored biller name.
// This is required because requery must use the same authentication
// method as the original insurance purchase.
const getInsuranceServiceIdFromPayment = (payment) => {
  const billerName = cleanString(
    payment?.biller_name
  );

  if (
    billerName ===
    'Third-Party Motor Insurance'
  ) {
    return INSURANCE_SERVICE_IDS.MOTOR;
  }

  if (
    billerName ===
    'Personal Accident Insurance'
  ) {
    return INSURANCE_SERVICE_IDS.PERSONAL_ACCIDENT;
  }

  return null;
};

const getProviderReference = (
  providerResponse,
  fallbackRequestId = null
) => {
  return (
    providerResponse?.content?.transactions
      ?.transactionId ||
    providerResponse?.transactionId ||
    providerResponse?.requestId ||
    providerResponse?.raw?.transactionId ||
    providerResponse?.raw?.requestId ||
    fallbackRequestId ||
    null
  );
};

const getProviderRequestId = (
  providerResponse,
  fallbackRequestId = null
) => {
  return (
    providerResponse?.raw?.requestId ||
    providerResponse?.raw?.request_id ||
    providerResponse?.requestId ||
    providerResponse?.request_id ||
    providerResponse?.content?.requestId ||
    providerResponse?.content?.request_id ||
    fallbackRequestId ||
    null
  );
};

const getProviderMessage = (providerResponse) => {
  return (
    providerResponse?.responseDescription ||
    providerResponse?.response_description ||
    providerResponse?.message ||
    providerResponse?.raw?.response_description ||
    providerResponse?.content?.transactions
      ?.response_description ||
    null
  );
};

const extractPurchasedCode = (providerResponse) => {
  return (
    providerResponse?.purchasedCode ||
    providerResponse?.purchased_code ||
    providerResponse?.Pin ||
    providerResponse?.pin ||
    providerResponse?.raw?.purchased_code ||
    providerResponse?.content?.transactions
      ?.purchased_code ||
    null
  );
};

const extractCertificateUrl = (providerResponse) => {
  return (
    providerResponse?.certificateUrl ||
    providerResponse?.certUrl ||
    providerResponse?.raw?.certUrl ||
    providerResponse?.raw?.certificateUrl ||
    providerResponse?.content?.certUrl ||
    providerResponse?.content?.certificateUrl ||
    providerResponse?.content?.transactions
      ?.certUrl ||
    null
  );
};

const bodyValueMissing = (value) => {
  return (
    value === undefined ||
    value === null ||
    String(value).trim() === ''
  );
};

const getProviderResponseToStore = (result) => {
  return (
    result?.raw ||
    result?.content ||
    result ||
    {}
  );
};

// ============================================================
// ATOMIC COMPLETION
//
// Update bill_payments and transactions together.
// Never mark one completed if the other update fails.
// ============================================================

const completeInsurancePayment = async ({
  paymentId,
  reference,
  providerRequestId,
  providerReference,
  providerResponse,
}) => {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const paymentResult = await client.query(
      `
      SELECT
        id,
        reference,
        status
      FROM bill_payments
      WHERE id = $1
      FOR UPDATE
      `,
      [paymentId]
    );

    if (paymentResult.rows.length === 0) {
      throw new Error(
        'Insurance payment not found during completion.'
      );
    }

    const payment = paymentResult.rows[0];

    if (payment.status === 'completed') {
      await client.query('COMMIT');

      return {
        alreadyFinalized: true,
        status: 'completed',
      };
    }

    if (payment.status !== 'pending') {
      await client.query('COMMIT');

      return {
        alreadyFinalized: true,
        status: payment.status,
      };
    }

    await client.query(
      `
      UPDATE bill_payments
      SET
        provider_request_id = $1,
        provider_reference = $2,
        provider_response = $3,
        status = 'completed',
        completed_at = CURRENT_TIMESTAMP
      WHERE id = $4
        AND status = 'pending'
      `,
      [
        providerRequestId,
        providerReference,
        providerResponse,
        paymentId,
      ]
    );

    await client.query(
      `
      UPDATE transactions
      SET status = 'completed'
      WHERE reference = $1
        AND status = 'pending'
      `,
      [reference]
    );

    await client.query('COMMIT');

    return {
      alreadyFinalized: false,
      status: 'completed',
    };
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (_) {}

    throw error;
  } finally {
    client.release();
  }
};

// ============================================================
// ATOMIC REFUND
//
// Lock bill payment and account.
// Only a pending payment can be refunded.
// ============================================================

const refundInsurancePayment = async ({
  paymentId,
  providerRequestId,
  providerReference,
  providerResponse,
  failureReason,
}) => {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const paymentResult = await client.query(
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
      [paymentId]
    );

    if (paymentResult.rows.length === 0) {
      throw new Error(
        'Insurance payment not found during refund.'
      );
    }

    const payment = paymentResult.rows[0];

    // Duplicate refund protection.
    if (payment.status !== 'pending') {
      await client.query('COMMIT');

      return {
        alreadyFinalized: true,
        status: payment.status,
        reference: payment.reference,
      };
    }

    const accountResult = await client.query(
      `
      SELECT
        id,
        balance
      FROM accounts
      WHERE id = $1
      FOR UPDATE
      `,
      [payment.account_id]
    );

    if (accountResult.rows.length === 0) {
      throw new Error(
        'Account not found during insurance refund.'
      );
    }

    const currentBalance = Number(
      accountResult.rows[0].balance
    );

    const refundAmount = Number(
      payment.amount
    );

    if (
      !Number.isFinite(currentBalance) ||
      !Number.isFinite(refundAmount) ||
      refundAmount <= 0
    ) {
      throw new Error(
        'Invalid insurance refund balance or amount.'
      );
    }

    const refundedBalance =
      currentBalance + refundAmount;

    await client.query(
      `
      UPDATE accounts
      SET
        balance = $1,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $2
      `,
      [
        refundedBalance,
        payment.account_id,
      ]
    );

    await client.query(
      `
      UPDATE bill_payments
      SET
        provider_request_id = $1,
        provider_reference = $2,
        provider_response = $3,
        status = 'failed',
        failure_reason = $4
      WHERE id = $5
        AND status = 'pending'
      `,
      [
        providerRequestId,
        providerReference,
        providerResponse,
        failureReason ||
          'VTpass rejected the insurance payment.',
        payment.id,
      ]
    );

    await client.query(
      `
      UPDATE transactions
      SET status = 'failed'
      WHERE reference = $1
        AND status = 'pending'
      `,
      [payment.reference]
    );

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
        'insurance_refund',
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
        payment.account_id,
        refundAmount,
        payment.currency || 'NGN',
        `${payment.reference}-REFUND`,
        `Refund for failed ${
          payment.biller_name ||
          'insurance payment'
        }`,
        currentBalance,
        refundedBalance,
      ]
    );

    await client.query('COMMIT');

    return {
      alreadyFinalized: false,
      status: 'failed',
      refunded: true,
      reference: payment.reference,
      refundAmount,
    };
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (_) {}

    throw error;
  } finally {
    client.release();
  }
};

// ============================================================
// GET INSURANCE PLANS
//
// GET /api/insurance/plans?serviceID=ui-insure
// GET /api/insurance/plans?serviceID=personal-accident-insurance
// ============================================================

const getPlans = async (req, res) => {
  try {
    const serviceID = cleanString(
      req.query?.serviceID ||
      req.query?.service
    );

    if (!serviceID) {
      return res.status(400).json({
        success: false,
        code: 'INSURANCE_SERVICE_REQUIRED',
        message: 'Insurance service is required.',
      });
    }

    if (
      !Object.values(INSURANCE_SERVICE_IDS)
        .includes(serviceID)
    ) {
      return res.status(400).json({
        success: false,
        code: 'UNSUPPORTED_INSURANCE_SERVICE',
        message: 'Unsupported insurance service.',
      });
    }

    const result = await getInsurancePlans(
      serviceID
    );

    const variations = Array.isArray(
      result?.content?.variations
    )
      ? result.content.variations
      : [];

    const plans = variations.map((variation) => ({
      variation_code:
        variation?.variation_code ||
        variation?.variationCode ||
        null,

      name:
        variation?.name ||
        variation?.product_name ||
        null,

      variation_amount: Number(
        variation?.variation_amount ??
        variation?.amount ??
        0
      ),

      amount: Number(
        variation?.variation_amount ??
        variation?.amount ??
        0
      ),

      fixedPrice:
        variation?.fixedPrice ?? null,

      serviceID,
    }));

    return res.status(200).json({
      success: true,
      serviceID,

      serviceName:
        getInsuranceServiceName(serviceID),

      plans,
      data: plans,

      responseDescription:
        result?.responseDescription || null,
    });
  } catch (error) {
    console.error(
      'Get insurance plans error:',
      error?.message || 'Unknown error'
    );

    return res.status(502).json({
      success: false,
      code: 'INSURANCE_PLANS_ERROR',
      message:
        'Unable to load insurance plans right now.',
    });
  }
};

// ============================================================
// GET MOTOR INSURANCE OPTIONS
//
// GET /api/insurance/motor/options
// ============================================================

const getMotorOptions = async (req, res) => {
  try {
    const result =
      await getMotorInsuranceOptions();

    return res.status(200).json({
      success: true,
      message:
        'Motor insurance options loaded successfully.',
      data: result,
    });
  } catch (error) {
    console.error(
      'Motor insurance options error:',
      error?.message || 'Unknown error'
    );

    return res.status(502).json({
      success: false,
      message:
        'Unable to load motor insurance options.',
    });
  }
};

// ============================================================
// GET MOTOR INSURANCE LGAs
//
// GET /api/insurance/motor/lga/:stateCode
// ============================================================

const getMotorLgas = async (req, res) => {
  try {
    const stateCode = cleanString(
      req.params?.stateCode
    );

    if (!stateCode) {
      return res.status(400).json({
        success: false,
        message: 'State code is required.',
      });
    }

    const result =
      await getMotorInsuranceLgas(stateCode);

    return res.status(200).json({
      success: true,
      message: 'LGAs loaded successfully.',
      data: result,
    });
  } catch (error) {
    console.error(
      'Motor insurance LGA error:',
      error?.message || 'Unknown error'
    );

    return res.status(502).json({
      success: false,
      message: 'Unable to load LGAs.',
    });
  }
};

// ============================================================
// GET MOTOR INSURANCE MODELS
//
// GET /api/insurance/motor/models/:vehicleMakeCode
// ============================================================

const getMotorModels = async (req, res) => {
  try {
    const vehicleMakeCode = cleanString(
      req.params?.vehicleMakeCode
    );

    if (!vehicleMakeCode) {
      return res.status(400).json({
        success: false,
        message:
          'Vehicle make code is required.',
      });
    }

    const result =
      await getMotorInsuranceModels(
        vehicleMakeCode
      );

    return res.status(200).json({
      success: true,
      message:
        'Vehicle models loaded successfully.',
      data: result,
    });
  } catch (error) {
    console.error(
      'Motor insurance model error:',
      error?.message || 'Unknown error'
    );

    return res.status(502).json({
      success: false,
      message:
        'Unable to load vehicle models.',
    });
  }
};

// ============================================================
// PURCHASE INSURANCE
//
// POST /api/insurance
// ============================================================

const purchase = async (req, res) => {
  const userId = getUserId(req);

  if (!userId) {
    return res.status(401).json({
      success: false,
      message: 'Authentication required.',
    });
  }

  const serviceID = cleanString(
    req.body?.serviceID ||
    req.body?.service ||
    req.body?.service_id
  );

  if (!serviceID) {
    return res.status(400).json({
      success: false,
      code: 'INSURANCE_SERVICE_REQUIRED',
      message: 'Insurance service is required.',
    });
  }

  if (
    !Object.values(INSURANCE_SERVICE_IDS)
      .includes(serviceID)
  ) {
    return res.status(400).json({
      success: false,
      code: 'UNSUPPORTED_INSURANCE_SERVICE',
      message: 'Unsupported insurance service.',
    });
  }

  const variationCode = cleanString(
    req.body?.variation_code ||
    req.body?.variationCode
  );

  if (!variationCode) {
    return res.status(400).json({
      success: false,
      code: 'INSURANCE_VARIATION_REQUIRED',
      message: 'Please select an insurance plan.',
    });
  }

  const phone = cleanPhoneNumber(
    req.body?.phone
  );

  if (!isValidPhoneNumber(phone)) {
    return res.status(400).json({
      success: false,
      code: 'INVALID_PHONE_NUMBER',
      message:
        'Enter a valid Nigerian phone number.',
    });
  }

  // ----------------------------------------------------------
  // MOTOR VALIDATION
  // ----------------------------------------------------------

  if (
    serviceID === INSURANCE_SERVICE_IDS.MOTOR
  ) {
    const requiredFields = [
      ['billersCode', 'Vehicle plate number'],
      ['Insured_Name', 'Insured name'],
      ['email', 'Email address'],
      ['engine_capacity', 'Engine capacity'],
      ['Chasis_Number', 'Chassis number'],
      ['Plate_Number', 'Plate number'],
      ['vehicle_make', 'Vehicle make'],
      ['vehicle_color', 'Vehicle colour'],
      ['vehicle_model', 'Vehicle model'],
      ['YearofMake', 'Year of make'],
      ['state', 'State'],
      ['lga', 'LGA'],
    ];

    for (const [field, label] of requiredFields) {
      if (bodyValueMissing(req.body?.[field])) {
        return res.status(400).json({
          success: false,
          code: 'INSURANCE_FIELD_REQUIRED',
          message: `${label} is required.`,
        });
      }
    }
  }

  // ----------------------------------------------------------
  // PERSONAL ACCIDENT VALIDATION
  // ----------------------------------------------------------

  if (
    serviceID ===
    INSURANCE_SERVICE_IDS.PERSONAL_ACCIDENT
  ) {
    const requiredFields = [
      ['billersCode', 'Full name'],
      ['full_name', 'Full name'],
      ['address', 'Address'],
      ['dob', 'Date of birth'],
      ['next_kin_name', 'Next of kin name'],
      ['next_kin_phone', 'Next of kin phone'],
      ['business_occupation', 'Occupation'],
    ];

    for (const [field, label] of requiredFields) {
      if (bodyValueMissing(req.body?.[field])) {
        return res.status(400).json({
          success: false,
          code: 'INSURANCE_FIELD_REQUIRED',
          message: `${label} is required.`,
        });
      }
    }

    const nextKinPhone = cleanPhoneNumber(
      req.body?.next_kin_phone
    );

    if (!isValidPhoneNumber(nextKinPhone)) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_NEXT_OF_KIN_PHONE',
        message:
          'Enter a valid Nigerian next of kin phone number.',
      });
    }
  }

  // ----------------------------------------------------------
  // VERIFY LIVE VTpass PLAN PRICE
  // ----------------------------------------------------------

  let variationsResult;

  try {
    variationsResult =
      await getInsurancePlans(serviceID);
  } catch (error) {
    console.error(
      'Insurance variation lookup error:',
      error?.message || 'Unknown error'
    );

    return res.status(502).json({
      success: false,
      code: 'INSURANCE_VARIATION_LOOKUP_FAILED',
      message:
        'Unable to verify the selected insurance plan right now. Please try again.',
    });
  }

  const variations = Array.isArray(
    variationsResult?.content?.variations
  )
    ? variationsResult.content.variations
    : [];

  const selectedVariation = variations.find(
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
      code: 'INVALID_INSURANCE_PLAN',
      message:
        'The selected insurance plan is no longer available. Please refresh the plans and try again.',
    });
  }

  const amount = Number(
    selectedVariation?.variation_amount ??
    selectedVariation?.amount
  );

  if (
    !Number.isFinite(amount) ||
    amount <= 0
  ) {
    return res.status(400).json({
      success: false,
      code: 'INVALID_INSURANCE_PLAN_AMOUNT',
      message:
        'The selected insurance plan has an invalid price.',
    });
  }

  const reference = createReference();

  const serviceName =
    getInsuranceServiceName(serviceID);

  const customerReference = cleanString(
    req.body?.billersCode ||
    req.body?.Plate_Number ||
    req.body?.full_name ||
    req.body?.Insured_Name
  );

  const customerName =
    cleanString(
      req.body?.Insured_Name ||
      req.body?.full_name ||
      req.body?.next_kin_name
    ) || null;

  const providerRequestId =
    generateRequestId();

  // ----------------------------------------------------------
  // STEP 1: ATOMIC WALLET DEBIT + PENDING RECORDS
  // ----------------------------------------------------------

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
        code: 'ACTIVE_ACCOUNT_NOT_FOUND',
        message:
          'Active NGN wallet account not found.',
      });
    }

    account = accountResult.rows[0];

    const balance = Number(account.balance);

    if (!Number.isFinite(balance)) {
      await client.query('ROLLBACK');

      return res.status(500).json({
        success: false,
        message:
          'Unable to read wallet balance.',
      });
    }

    if (balance < amount) {
      await client.query('ROLLBACK');

      return res.status(400).json({
        success: false,
        code: 'INSUFFICIENT_BALANCE',
        message: 'Insufficient wallet balance.',
      });
    }

    const balanceBefore = balance;
    const balanceAfter = balance - amount;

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
        'insurance',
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
        customerReference,
        customerName,
        amount,
        reference,
        providerRequestId,
      ]
    );

    billPaymentId =
      paymentResult.rows[0].id;

    await client.query(
      `
      UPDATE accounts
      SET
        balance = $1,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $2
      `,
      [
        balanceAfter,
        account.id,
      ]
    );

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
        'insurance_payment',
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
        amount,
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
      'Insurance wallet transaction error:',
      error?.message || 'Unknown error'
    );

    return res.status(500).json({
      success: false,
      code: 'INSURANCE_WALLET_TRANSACTION_FAILED',
      message:
        'Unable to start the insurance payment.',
    });
  } finally {
    client.release();
  }

  // ----------------------------------------------------------
  // STEP 2: SEND PURCHASE TO VTpass
  // ----------------------------------------------------------

  let providerResult;

  try {
    const vtpassPayload = {
      ...req.body,
      serviceID,
      variation_code: variationCode,
      phone,
      amount,
      request_id: providerRequestId,
    };

    delete vtpassPayload.transaction_pin;

    providerResult =
      await purchaseInsurance(vtpassPayload);
  } catch (error) {
    console.error(
      'VTpass insurance purchase error:',
      error?.message || 'Unknown error'
    );

    // A timeout does not prove the provider failed.
    // Keep the debit pending for requery.
    return res.status(202).json({
      success: true,
      status: 'pending',
      reference,
      request_id: providerRequestId,
      message:
        'Your insurance payment is being processed. We are checking the provider status.',
    });
  }

  const actualProviderRequestId =
    getProviderRequestId(
      providerResult,
      providerRequestId
    );

  const providerReference =
    getProviderReference(
      providerResult,
      actualProviderRequestId
    );

  const providerMessage =
    getProviderMessage(providerResult);

  const purchasedCode =
    extractPurchasedCode(providerResult);

  const certificateUrl =
    extractCertificateUrl(providerResult);

  const providerResponseToStore =
    getProviderResponseToStore(providerResult);

  console.log(
    'ZENIMONIES INSURANCE PROVIDER RESULT:',
    {
      generatedRequestId: providerRequestId,
      providerRequestId: actualProviderRequestId,
      providerReference,
      status: providerResult?.status,
      responseCode: providerResult?.responseCode,
      serviceID,
    }
  );

  // ----------------------------------------------------------
  // STEP 3: PROVIDER SUCCESS
  // ----------------------------------------------------------

  if (providerResult?.status === 'successful') {
    try {
      const completion =
        await completeInsurancePayment({
          paymentId: billPaymentId,
          reference,
          providerRequestId:
            actualProviderRequestId,
          providerReference,
          providerResponse:
            providerResponseToStore,
        });

      return res.status(200).json({
        success: true,
        status: 'successful',
        reference,
        providerReference,
        request_id: actualProviderRequestId,
        serviceID,
        serviceName,
        variationCode,
        amount,
        transaction_id:
          providerResult.transactionId || null,
        purchased_code: purchasedCode,
        certificate_url: certificateUrl,
        data: providerResult.content || null,
        message:
          completion.alreadyFinalized
            ? 'Insurance payment has already been finalized.'
            : 'Insurance payment successful.',
      });
    } catch (error) {
      // Provider success must never trigger an automatic refund.
      console.error(
        'Insurance completion update error:',
        error?.message || 'Unknown error'
      );

      return res.status(202).json({
        success: true,
        status: 'pending',
        reference,
        request_id: actualProviderRequestId,
        message:
          'The provider processed the insurance payment. Account confirmation is being reconciled.',
      });
    }
  }

  // ----------------------------------------------------------
  // STEP 4: PROVIDER PENDING
  // ----------------------------------------------------------

  if (providerResult?.status === 'pending') {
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
          actualProviderRequestId,
          providerReference,
          providerResponseToStore,
          billPaymentId,
        ]
      );
    } catch (error) {
      console.error(
        'Insurance pending update error:',
        error?.message || 'Unknown error'
      );
    }

    return res.status(202).json({
      success: true,
      status: 'pending',
      reference,
      providerReference,
      request_id: actualProviderRequestId,
      message:
        'Your insurance payment is being processed. Please check your transaction history for the final status.',
    });
  }

  // ----------------------------------------------------------
  // STEP 5: CONFIRMED PROVIDER FAILURE
  // ----------------------------------------------------------

  try {
    const refundResult =
      await refundInsurancePayment({
        paymentId: billPaymentId,
        providerRequestId:
          actualProviderRequestId,
        providerReference,
        providerResponse:
          providerResponseToStore,
        failureReason:
          providerMessage ||
          'VTpass rejected the insurance payment.',
      });

    if (refundResult.alreadyFinalized) {
      return res.status(200).json({
        success: true,
        status: refundResult.status,
        reference,
        message:
          'This insurance payment has already been finalized.',
      });
    }

    console.log(
      'ZENIMONIES INSURANCE REFUNDED:',
      reference,
      refundResult.refundAmount
    );

    return res.status(400).json({
      success: false,
      status: 'failed',
      refunded: true,
      reference,
      providerReference,
      request_id: actualProviderRequestId,
      serviceID,
      serviceName,
      variationCode,
      amount,
      message:
        providerMessage ||
        'Insurance payment failed. Your wallet has been refunded.',
    });
  } catch (error) {
    console.error(
      'Insurance refund error:',
      error?.message || 'Unknown error'
    );

    return res.status(500).json({
      success: false,
      code: 'INSURANCE_REFUND_PENDING',
      reference,
      request_id: actualProviderRequestId,
      message:
        'The provider rejected the payment, but the wallet refund requires reconciliation. Please contact support with the transaction reference.',
    });
  }
};

// ============================================================
// REQUERY INSURANCE PAYMENT
//
// POST /api/insurance/requery
//
// Accepts:
// - request_id
// - requestId
// - ZENIMONIES transaction reference
// ============================================================

const requery = async (req, res) => {
  const userId = getUserId(req);

  if (!userId) {
    return res.status(401).json({
      success: false,
      message: 'Authentication required.',
    });
  }

  const suppliedRequestId = cleanString(
    req.body?.request_id ||
    req.body?.requestId
  );

  const suppliedReference = cleanString(
    req.body?.reference ||
    req.body?.transaction_reference ||
    req.body?.transactionReference
  );

  if (
    !suppliedRequestId &&
    !suppliedReference
  ) {
    return res.status(400).json({
      success: false,
      code: 'REQUEST_OR_REFERENCE_REQUIRED',
      message:
        'Insurance request ID or transaction reference is required.',
    });
  }

  try {
    // --------------------------------------------------------
    // FIND CUSTOMER PAYMENT
    // --------------------------------------------------------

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
        bp.customer_reference,
        bp.provider_response
      FROM bill_payments bp
      INNER JOIN accounts a
        ON a.id = bp.account_id
      WHERE
        a.user_id = $1
        AND bp.category = 'insurance'
        AND (
          (
            $2 <> ''
            AND bp.provider_request_id = $2
          )
          OR
          (
            $3 <> ''
            AND bp.reference = $3
          )
        )
      LIMIT 1
      `,
      [
        userId,
        suppliedRequestId,
        suppliedReference,
      ]
    );

    if (paymentResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        code: 'INSURANCE_PAYMENT_NOT_FOUND',
        message:
          'Insurance payment could not be found.',
      });
    }

    const payment = paymentResult.rows[0];

    const serviceID =
      getInsuranceServiceIdFromPayment(payment);

    if (!serviceID) {
      return res.status(400).json({
        success: false,
        code: 'INSURANCE_SERVICE_NOT_RECOGNIZED',
        message:
          'Unable to identify the insurance service for this payment. Please contact support.',
      });
    }

    const storedProviderRequestId = cleanString(
      payment.provider_request_id
    );

    const requestId =
      storedProviderRequestId ||
      suppliedRequestId ||
      null;

    if (!requestId) {
      return res.status(500).json({
        success: false,
        code: 'INSURANCE_REQUEST_ID_MISSING',
        message:
          'The VTpass request ID for this insurance payment is missing.',
      });
    }

    // --------------------------------------------------------
    // ALREADY COMPLETED
    // --------------------------------------------------------

    if (payment.status === 'completed') {
      let storedProviderResponse =
        payment.provider_response;

      if (
        typeof storedProviderResponse === 'string'
      ) {
        try {
          storedProviderResponse =
            JSON.parse(storedProviderResponse);
        } catch {
          storedProviderResponse = null;
        }
      }

      const storedCertificateUrl =
        storedProviderResponse?.certUrl ||
        storedProviderResponse?.certificateUrl ||
        storedProviderResponse?.certificate_url ||
        storedProviderResponse?.content?.certUrl ||
        storedProviderResponse?.content?.certificateUrl ||
        storedProviderResponse?.content?.certificate_url ||
        storedProviderResponse?.content?.transactions?.certUrl ||
        storedProviderResponse?.content?.transactions?.certificateUrl ||
        storedProviderResponse?.content?.transactions?.certificate_url ||
        null;

      return res.status(200).json({
        success: true,
        status: 'completed',
        requestId,
        reference: payment.reference,
        providerReference:
          payment.provider_reference || requestId,
        certificate_url: storedCertificateUrl,
        data: {
          certificate_url: storedCertificateUrl,
        },
        message:
          storedCertificateUrl
            ? 'Insurance payment completed and certificate available.'
            : 'This insurance payment has already been completed.',
      });
    }

    // --------------------------------------------------------
    // ALREADY FAILED
    // --------------------------------------------------------

    if (payment.status === 'failed') {
      return res.status(200).json({
        success: true,
        status: 'failed',
        requestId,
        reference: payment.reference,
        providerReference:
          payment.provider_reference || requestId,
        message:
          'This insurance payment has already been finalized as failed.',
      });
    }

    // --------------------------------------------------------
    // REQUERY LOG
    // --------------------------------------------------------

    console.log(
      'ZENIMONIES INSURANCE REQUERY:',
      {
        reference: payment.reference,
        requestId,
        serviceID,
      }
    );

    // --------------------------------------------------------
    // REQUERY WITH THE ORIGINAL SERVICE AUTHENTICATION
    // --------------------------------------------------------

    const providerResult =
      await requeryInsurance(
        requestId,
        serviceID
      );

    const providerReference =
      providerResult?.transactionId ||
      providerResult?.requestId ||
      requestId;

    const providerMessage =
      getProviderMessage(providerResult);

    const purchasedCode =
      extractPurchasedCode(providerResult);

    const certificateUrl =
      extractCertificateUrl(providerResult);

    const providerResponseToStore =
      getProviderResponseToStore(providerResult);

    // --------------------------------------------------------
    // STILL PENDING
    // --------------------------------------------------------

    if (providerResult?.status === 'pending') {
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
          requestId,
          providerReference,
          providerResponseToStore,
          payment.id,
        ]
      );

      return res.status(200).json({
        success: true,
        status: 'pending',
        requestId,
        reference: payment.reference,
        providerReference,
        message:
          'The insurance payment is still being processed by the provider.',
      });
    }

    // --------------------------------------------------------
    // SUCCESSFUL
    // --------------------------------------------------------

    if (providerResult?.status === 'successful') {
      const completion =
        await completeInsurancePayment({
          paymentId: payment.id,
          reference: payment.reference,
          providerRequestId: requestId,
          providerReference,
          providerResponse:
            providerResponseToStore,
        });

      return res.status(200).json({
        success: true,
        status: completion.status,
        requestId,
        reference: payment.reference,
        providerReference,
        purchased_code: purchasedCode,
        certificate_url: certificateUrl,
        message:
          completion.alreadyFinalized
            ? 'This insurance payment has already been finalized.'
            : 'Insurance payment completed successfully.',
      });
    }

    // --------------------------------------------------------
    // CONFIRMED FAILURE
    // --------------------------------------------------------

    const refundResult =
      await refundInsurancePayment({
        paymentId: payment.id,
        providerRequestId: requestId,
        providerReference,
        providerResponse:
          providerResponseToStore,
        failureReason:
          providerMessage ||
          'VTpass rejected the insurance payment.',
      });

    if (refundResult.alreadyFinalized) {
      return res.status(200).json({
        success: true,
        status: refundResult.status,
        requestId,
        reference: payment.reference,
        message:
          'This insurance payment has already been finalized.',
      });
    }

    return res.status(200).json({
      success: true,
      status: 'failed',
      refunded: true,
      requestId,
      reference: payment.reference,
      providerReference,
      refundAmount: refundResult.refundAmount,
      message:
        providerMessage ||
        'Insurance payment failed and your wallet has been refunded.',
    });
  } catch (error) {
    console.error(
      'Insurance requery error:',
      error?.message || 'Unknown error'
    );

    return res.status(502).json({
      success: false,
      code: 'INSURANCE_REQUERY_FAILED',
      message:
        'Unable to check the insurance payment status right now. Please try again.',
    });
  }
};

// ============================================================
// EXPORTS
// ============================================================

module.exports = {
  getPlans,
  getMotorOptions,
  getMotorLgas,
  getMotorModels,
  purchase,
  requery,
};

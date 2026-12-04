
const crypto = require('crypto');
const pool = require('../config/database');

const {
  normalizeInternetProvider,
  generateInternetRequestId,
  verifySmileEmail,
  getInternetPlans,
  purchaseInternet,
} = require('../services/internetService');

const MIN_INTERNET_AMOUNT = 1;
const MAX_INTERNET_AMOUNT = 1000000;

const FINAL_FAILURE_CODES = new Set([
  '010', '011', '012', '013', '016', '017', '018',
  '021', '022', '023', '024', '027', '028', '030',
  '034', '035', '040', '091',
]);

// ============================================================
// HELPERS
// ============================================================

const firstValue = (...values) => {
  for (const value of values) {
    if (
      value !== undefined &&
      value !== null &&
      String(value).trim() !== ''
    ) {
      return value;
    }
  }

  return null;
};

const safeJson = (value) => {
  try {
    return JSON.stringify(value ?? {});
  } catch (_) {
    return JSON.stringify({
      message: 'Provider response could not be serialized.',
    });
  }
};

const getProviderStatus = (result) => {
  const code = String(result?.code || '').trim();
  const status = String(result?.status || '')
    .trim()
    .toLowerCase();

  if (code === '000' && status === 'delivered') {
    return 'completed';
  }

  if (FINAL_FAILURE_CODES.has(code)) {
    return 'failed';
  }

  return 'processing';
};

const getProviderMessage = (result) =>
  firstValue(
    result?.responseDescription,
    result?.message,
    result?.rawResponse?.response_description,
    result?.rawResponse?.content?.transactions?.response_description,
    result?.rawResponse?.content?.transactions?.message
  );

const getProviderReference = (result) =>
  firstValue(
    result?.providerTransactionId,
    result?.providerReference,
    result?.rawResponse?.content?.transactions?.transactionId,
    result?.rawResponse?.content?.transactions?.transaction_id
  );

const getUserId = (req) =>
  req.user?.id || req.user?.user_id || null;

// ============================================================
// VERIFY SMILE EMAIL
// POST /api/internet/smile/verify
// ============================================================

const verifySmileCustomer = async (req, res) => {
  const email = String(req.body?.email || '')
    .trim()
    .toLowerCase();

  if (!getUserId(req)) {
    return res.status(401).json({
      success: false,
      message: 'Authentication required.',
    });
  }

  if (!email) {
    return res.status(400).json({
      success: false,
      message: 'Smile account email is required.',
    });
  }

  try {
    const result = await verifySmileEmail({ email });

    return res.status(200).json({
      success: true,
      provider: 'SMILE',
      customer_name: result.customerName,
      email: result.email,
      accounts: result.accounts,
      message: result.accounts.length > 0
        ? 'Smile account verified successfully.'
        : 'Smile email verified, but no subscription accounts were returned.',
    });
  } catch (error) {
    console.error(
      'Smile customer verification error:',
      error.message
    );

    return res.status(502).json({
      success: false,
      message:
        error.message ||
        'Unable to verify Smile customer at the moment.',
    });
  }
};

// ============================================================
// GET INTERNET PLANS
// GET /api/internet/plans/:provider
// ============================================================

const getInternetSubscriptionPlans = async (req, res) => {
  if (!getUserId(req)) {
    return res.status(401).json({
      success: false,
      message: 'Authentication required.',
    });
  }

  let provider;

  try {
    provider = normalizeInternetProvider(
      req.params?.provider
    );
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }

  try {
    const result = await getInternetPlans({ provider });

    return res.status(200).json({
      success: true,
      provider,
      plans: result.plans,
    });
  } catch (error) {
    console.error(
      'Internet plan lookup error:',
      error.message
    );

    return res.status(502).json({
      success: false,
      message:
        'Unable to retrieve Internet subscription plans. Please try again.',
    });
  }
};

// ============================================================
// SAVE PROVIDER RESPONSE
// ============================================================

const saveInternetProviderResponse = async ({
  billId,
  reference,
  result,
  status,
}) => {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const updateBill = await client.query(
      `
      UPDATE bill_payments
      SET
        status = $1,
        provider_reference =
          COALESCE($2, provider_reference),
        provider_response = $3::jsonb,
        provider_response_message = $4,
        completed_at =
          CASE
            WHEN $5::boolean = TRUE
            THEN CURRENT_TIMESTAMP
            ELSE completed_at
          END
      WHERE id = $6
        AND status = 'processing'
      `,
      [
        status,
        getProviderReference(result),
        safeJson(result?.rawResponse || result),
        getProviderMessage(result),
        status === 'completed',
        billId,
      ]
    );

    if (updateBill.rowCount !== 1) {
      await client.query('ROLLBACK');
      return false;
    }

    const updateTransaction = await client.query(
      `
      UPDATE transactions
      SET status = $1
      WHERE reference = $2
      `,
      [status, reference]
    );

    if (updateTransaction.rowCount !== 1) {
      throw new Error(
        'Internet transaction ledger record was not updated.'
      );
    }

    await client.query('COMMIT');
    return true;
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
// REFUND CONFIRMED FAILED INTERNET PAYMENT
// ============================================================

const refundInternetPayment = async ({
  billId,
  reference,
  providerResult,
}) => {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const billResult = await client.query(
      `
      SELECT
        id,
        account_id,
        amount,
        status
      FROM bill_payments
      WHERE id = $1
      FOR UPDATE
      `,
      [billId]
    );

    if (billResult.rows.length === 0) {
      throw new Error('Internet payment record not found.');
    }

    const bill = billResult.rows[0];

    if (bill.status !== 'processing') {
      await client.query('COMMIT');
      return false;
    }

    const refundReference = `REF-${reference}`;

    const existingRefund = await client.query(
      `
      SELECT id
      FROM transactions
      WHERE reference = $1
        AND type = 'internet_refund'
      LIMIT 1
      `,
      [refundReference]
    );

    if (existingRefund.rows.length > 0) {
      throw new Error(
        'Existing Internet refund found. Manual reconciliation is required.'
      );
    }

    const amount = Number(bill.amount);

    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('Invalid Internet refund amount.');
    }

    const accountUpdate = await client.query(
      `
      UPDATE accounts
      SET
        balance = balance + $1,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $2
      `,
      [amount, bill.account_id]
    );

    if (accountUpdate.rowCount !== 1) {
      throw new Error('Customer account could not be refunded.');
    }

    await client.query(
      `
      INSERT INTO transactions (
        account_id,
        type,
        amount,
        currency,
        reference,
        status,
        description
      )
      VALUES (
        $1,
        'internet_refund',
        $2,
        'NGN',
        $3,
        'completed',
        $4
      )
      `,
      [
        bill.account_id,
        amount,
        refundReference,
        `Internet subscription refund - ${reference}`,
      ]
    );

    const updateBill = await client.query(
      `
      UPDATE bill_payments
      SET
        status = 'failed',
        provider_reference =
          COALESCE($1, provider_reference),
        provider_response = $2::jsonb,
        provider_response_message = $3
      WHERE id = $4
        AND status = 'processing'
      `,
      [
        getProviderReference(providerResult),
        safeJson(providerResult?.rawResponse || providerResult),
        getProviderMessage(providerResult),
        billId,
      ]
    );

    if (updateBill.rowCount !== 1) {
      throw new Error('Internet payment status update failed.');
    }

    const updateTransaction = await client.query(
      `
      UPDATE transactions
      SET status = 'failed'
      WHERE reference = $1
      `,
      [reference]
    );

    if (updateTransaction.rowCount !== 1) {
      throw new Error(
        'Original Internet transaction could not be updated.'
      );
    }

    await client.query('COMMIT');
    return true;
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
// PURCHASE INTERNET SUBSCRIPTION
// POST /api/internet/pay
// Requires authentication and transaction PIN middleware
// ============================================================

const purchaseInternetSubscription = async (req, res) => {
  const userId = getUserId(req);

  const {
    provider,
    customer_id,
    email,
    variation_code,
    amount,
    phone,
  } = req.body || {};

  if (!userId) {
    return res.status(401).json({
      success: false,
      message: 'Authentication required.',
    });
  }

  let normalizedProvider;

  try {
    normalizedProvider = normalizeInternetProvider(provider);
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }

  const customerId = String(customer_id || '').trim();
  const variationCode = String(variation_code || '').trim();
  const numericAmount = Number(amount);

  if (!customerId) {
    return res.status(400).json({
      success: false,
      message: 'Internet customer account ID is required.',
    });
  }

  if (!variationCode) {
    return res.status(400).json({
      success: false,
      message: 'Please select an Internet subscription plan.',
    });
  }

  if (
    !Number.isFinite(numericAmount) ||
    numericAmount < MIN_INTERNET_AMOUNT ||
    numericAmount > MAX_INTERNET_AMOUNT
  ) {
    return res.status(400).json({
      success: false,
      message: 'Invalid Internet subscription amount.',
    });
  }

  // ----------------------------------------------------------
  // STEP 1 — VERIFY THE SELECTED PLAN AND PRICE
  // ----------------------------------------------------------

  let selectedPlan;

  try {
    const plansResult = await getInternetPlans({
      provider: normalizedProvider,
    });

    selectedPlan = plansResult.plans.find(
      (plan) =>
        plan.variationCode === variationCode &&
        Number(plan.amount) === numericAmount
    );

    if (!selectedPlan) {
      return res.status(400).json({
        success: false,
        message:
          'The selected Internet plan or price is no longer valid. Please refresh the plans and try again.',
      });
    }
  } catch (error) {
    console.error(
      'Internet plan validation error:',
      error.message
    );

    return res.status(502).json({
      success: false,
      message:
        'Unable to validate the selected Internet plan. Please try again.',
    });
  }

  // ----------------------------------------------------------
  // STEP 2 — GET CUSTOMER PHONE
  // ----------------------------------------------------------

  let customerPhone;

  try {
    const userResult = await pool.query(
      `
      SELECT phone
      FROM users
      WHERE id = $1
      LIMIT 1
      `,
      [userId]
    );

    customerPhone = String(
      phone || userResult.rows[0]?.phone || ''
    ).replace(/\D/g, '');

    if (!/^0\d{10}$/.test(customerPhone)) {
      return res.status(400).json({
        success: false,
        message:
          'A valid Nigerian phone number is required for this Internet payment.',
      });
    }
  } catch (error) {
    console.error(
      'Internet customer phone lookup failed:',
      error.message
    );

    return res.status(500).json({
      success: false,
      message: 'Unable to retrieve customer details.',
    });
  }

  // ----------------------------------------------------------
  // STEP 3 — CREATE LOCAL TRANSACTION AND DEBIT WALLET
  // ----------------------------------------------------------

  const client = await pool.connect();

  let billId;
  let transactionReference;
  let providerRequestId;

  try {
    await client.query('BEGIN');

    const accountResult = await client.query(
      `
      SELECT
        id,
        balance,
        currency,
        status
      FROM accounts
      WHERE
        user_id = $1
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
        message: 'Active NGN account not found.',
      });
    }

    const account = accountResult.rows[0];
    const balance = Number(account.balance);

    if (
      !Number.isFinite(balance) ||
      balance < numericAmount
    ) {
      await client.query('ROLLBACK');

      return res.status(400).json({
        success: false,
        message: 'Insufficient balance.',
      });
    }

    transactionReference =
      `ZIN-${Date.now()}-${crypto
        .randomBytes(5)
        .toString('hex')
        .toUpperCase()}`;

    providerRequestId = generateInternetRequestId();

    const billerResult = await client.query(
      `
      SELECT id
      FROM billers
      WHERE
        category = 'internet'
        AND is_active = TRUE
        AND LOWER(name) LIKE $1
      ORDER BY created_at ASC
      LIMIT 1
      `,
      [`%${normalizedProvider.toLowerCase()}%`]
    );

    const billerId = billerResult.rows[0]?.id || null;

    const planDetails = {
      internet_plan: {
        provider: normalizedProvider,
        customer_id: customerId,
        email: email || null,
        variation_code: selectedPlan.variationCode,
        plan_name: selectedPlan.name,
        plan_amount: numericAmount,
      },
      payment_stage: 'created',
    };

    const billResult = await client.query(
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
        provider_response,
        status,
        verification_status
      )
      VALUES (
        $1, $2, 'internet', $3, $4, NULL,
        $5, 'NGN', $6, $7, $8::jsonb,
        'processing', 'verified'
      )
      RETURNING id
      `,
      [
        account.id,
        billerId,
        normalizedProvider,
        customerId,
        numericAmount,
        transactionReference,
        providerRequestId,
        safeJson(planDetails),
      ]
    );

    billId = billResult.rows[0].id;

    const balanceBefore = balance;
    const balanceAfter = balance - numericAmount;

    const debitResult = await client.query(
      `
      UPDATE accounts
      SET
        balance = balance - $1,
        updated_at = CURRENT_TIMESTAMP
      WHERE
        id = $2
        AND balance >= $1
      `,
      [numericAmount, account.id]
    );

    if (debitResult.rowCount !== 1) {
      throw new Error('Wallet debit failed.');
    }

    await client.query(
      `
      INSERT INTO transactions (
        account_id,
        type,
        amount,
        currency,
        reference,
        status,
        description,
        balance_before,
        balance_after
      )
      VALUES (
        $1,
        'internet_payment',
        $2,
        'NGN',
        $3,
        'processing',
        $4,
        $5,
        $6
      )
      `,
      [
        account.id,
        numericAmount,
        transactionReference,
        `Internet - ${normalizedProvider} - ${selectedPlan.name}`,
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
      'Internet local transaction failed:',
      error.message
    );

    return res.status(500).json({
      success: false,
      message: 'Unable to create Internet payment.',
    });
  } finally {
    client.release();
  }

  // ----------------------------------------------------------
  // STEP 4 — SEND PURCHASE TO VTPASS
  // ----------------------------------------------------------

  let purchaseResult;

  try {
    purchaseResult = await purchaseInternet({
      provider: normalizedProvider,
      customerId,
      email,
      variationCode,
      amount: numericAmount,
      phone: customerPhone,
      requestId: providerRequestId,
    });
  } catch (error) {
    // A timeout or network error is uncertain.
    // Never refund unless VTPass confirms failure.

    console.error(
      'VTPass Internet purchase uncertain:',
      JSON.stringify({
        provider: normalizedProvider,
        requestId: providerRequestId,
        error: error.message,
        code: error.code || null,
        httpStatus: error.httpStatus || null,
      })
    );

    return res.status(202).json({
      success: true,
      processing: true,
      status: 'processing',
      message:
        'Your Internet subscription is being processed. Please do not submit it again.',
      reference: transactionReference,
      provider_request_id: providerRequestId,
    });
  }

  // ----------------------------------------------------------
  // STEP 5 — INTERPRET VTPASS RESPONSE
  // ----------------------------------------------------------

  const providerStatus = getProviderStatus(purchaseResult);

  const providerReference =
    getProviderReference(purchaseResult);

  const providerMessage =
    getProviderMessage(purchaseResult);

  if (providerStatus === 'completed') {
    try {
      const saved = await saveInternetProviderResponse({
        billId,
        reference: transactionReference,
        result: purchaseResult,
        status: 'completed',
      });

      if (!saved) {
        throw new Error(
          'Internet payment local status was not updated.'
        );
      }
    } catch (error) {
      console.error(
        'VTPass completed but local update failed:',
        error.message
      );

      return res.status(202).json({
        success: true,
        processing: true,
        status: 'processing',
        message:
          'Your payment was received and is being confirmed. Please do not submit it again.',
        reference: transactionReference,
        provider_request_id: providerRequestId,
      });
    }

    return res.status(200).json({
      success: true,
      status: 'completed',
      message:
        providerMessage ||
        'Internet subscription successful.',
      reference: transactionReference,
      provider_reference: providerReference,
      provider_request_id: providerRequestId,
      provider: normalizedProvider,
      plan_name: selectedPlan.name,
      amount: numericAmount,
      customer_id: customerId,
    });
  }

  if (providerStatus === 'failed') {
    try {
      await refundInternetPayment({
        billId,
        reference: transactionReference,
        providerResult: purchaseResult,
      });
    } catch (error) {
      console.error(
        'Internet refund reconciliation error:',
        error.message
      );

      return res.status(202).json({
        success: true,
        processing: true,
        status: 'processing',
        message:
          'The provider reported a failed transaction. Your refund is being reconciled.',
        reference: transactionReference,
        provider_request_id: providerRequestId,
      });
    }

    return res.status(200).json({
      success: true,
      status: 'failed',
      refunded: true,
      message:
        providerMessage ||
        'Internet subscription failed. Your wallet has been refunded.',
      reference: transactionReference,
      provider_reference: providerReference,
    });
  }

  // Unknown or pending responses remain processing.
  // Do not automatically refund uncertain transactions.

  try {
    await saveInternetProviderResponse({
      billId,
      reference: transactionReference,
      result: purchaseResult,
      status: 'processing',
    });
  } catch (error) {
    console.error(
      'Unable to save pending Internet response:',
      error.message
    );
  }

  return res.status(202).json({
    success: true,
    processing: true,
    status: 'processing',
    message:
      providerMessage ||
      'Your Internet subscription is still processing. Please do not submit another payment.',
    reference: transactionReference,
    provider_reference: providerReference,
    provider_request_id: providerRequestId,
  });
};

// ============================================================
// EXPORTS
// ============================================================

module.exports = {
  verifySmileCustomer,
  getInternetSubscriptionPlans,
  purchaseInternetSubscription,
};

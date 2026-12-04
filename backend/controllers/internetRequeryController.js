
const pool = require('../config/database');

const {
  requeryInternetTransaction,
} = require('../services/internetService');

// ============================================================
// HELPERS
// ============================================================

const FINAL_STATUSES = [
  'completed',
  'failed',
  'cancelled',
  'refunded',
];

const getUserId = (req) =>
  req.user?.id || req.user?.user_id || null;

const getRawResponse = (result) =>
  result?.response || result?.rawResponse || result || {};

const getProviderCode = (result) =>
  String(
    result?.code ??
    getRawResponse(result)?.code ??
    ''
  ).trim();

const getProviderStatus = (result) =>
  String(
    result?.transactionStatus ??
    getRawResponse(result)?.content?.transactions?.status ??
    getRawResponse(result)?.status ??
    ''
  ).trim().toLowerCase();

const getResolvedStatus = (result) => {
  const code = getProviderCode(result);
  const status = getProviderStatus(result);

  if (code === '000' && status === 'delivered') {
    return 'completed';
  }

  // Only refund when VTPass explicitly reports a final failure.
  // Unknown codes and ambiguous responses remain processing.
  if (
    code &&
    ['failed', 'failure'].includes(status)
  ) {
    return 'failed';
  }

  return 'processing';
};

const getProviderMessage = (result) => {
  const raw = getRawResponse(result);

  return (
    raw?.response_description ||
    raw?.message ||
    raw?.content?.transactions?.response_description ||
    raw?.content?.transactions?.message ||
    null
  );
};

const getProviderReference = (result) => {
  const raw = getRawResponse(result);

  return (
    raw?.content?.transactions?.transactionId ||
    raw?.content?.transactions?.transaction_id ||
    raw?.transactionId ||
    raw?.transaction_id ||
    null
  );
};

const serializeResponse = (result) => {
  try {
    return JSON.stringify(getRawResponse(result));
  } catch (_) {
    return JSON.stringify({
      message: 'Unable to serialize VTPass response.',
    });
  }
};

// ============================================================
// REQUERY INTERNET PAYMENT
// POST /api/internet/requery/:reference
// ============================================================

const requeryInternetPayment = async (req, res) => {
  const userId = getUserId(req);

  const reference = String(
    req.params?.reference || ''
  ).trim();

  if (!userId) {
    return res.status(401).json({
      success: false,
      message: 'Authentication required.',
    });
  }

  if (!reference) {
    return res.status(400).json({
      success: false,
      message: 'Transaction reference is required.',
    });
  }

  // ----------------------------------------------------------
  // STEP 1 — FIND THE CUSTOMER'S INTERNET TRANSACTION
  // ----------------------------------------------------------

  let bill;

  try {
    const result = await pool.query(
      `
      SELECT
        bp.id,
        bp.account_id,
        bp.reference,
        bp.provider_request_id,
        bp.provider_reference,
        bp.amount,
        bp.currency,
        bp.status,
        bp.provider_response,
        bp.provider_response_message,

        EXISTS (
          SELECT 1
          FROM transactions rt
          WHERE
            rt.reference = 'REF-' || bp.reference
            AND rt.type = 'internet_refund'
            AND rt.status = 'completed'
        ) AS refunded

      FROM bill_payments bp

      INNER JOIN accounts a
        ON a.id = bp.account_id

      WHERE
        bp.reference = $1
        AND bp.category = 'internet'
        AND a.user_id = $2

      LIMIT 1
      `,
      [reference, userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Internet transaction not found.',
      });
    }

    bill = result.rows[0];
  } catch (error) {
    console.error(
      'Internet requery lookup error:',
      error.message
    );

    return res.status(500).json({
      success: false,
      message: 'Unable to find Internet transaction.',
    });
  }

  // ----------------------------------------------------------
  // STEP 2 — RETURN ALREADY RESOLVED TRANSACTIONS
  // ----------------------------------------------------------

  const alreadyRefunded =
    bill.refunded === true ||
    bill.refunded === 'true';

  if (
    FINAL_STATUSES.includes(bill.status) ||
    alreadyRefunded
  ) {
    return res.status(200).json({
      success: true,
      status: bill.status,
      processing: false,
      refunded: alreadyRefunded,
      message: alreadyRefunded
        ? 'Your Internet wallet refund has already been recorded.'
        : 'This Internet transaction has already been resolved.',
      reference: bill.reference,
    });
  }

  if (!bill.provider_request_id) {
    return res.status(409).json({
      success: false,
      processing: true,
      status: 'processing',
      message:
        'This transaction has no saved VTPass request ID. Manual reconciliation is required.',
      reference: bill.reference,
    });
  }

  // ----------------------------------------------------------
  // STEP 3 — QUERY THE ORIGINAL VTPASS REQUEST
  // ----------------------------------------------------------

  let providerResult;

  try {
    providerResult = await requeryInternetTransaction(
      bill.provider_request_id
    );
  } catch (error) {
    console.error(
      'VTPass Internet requery error:',
      error.message
    );

    return res.status(202).json({
      success: true,
      processing: true,
      status: bill.status,
      message:
        'Your Internet payment is still being checked. Please do not submit another payment.',
      reference: bill.reference,
    });
  }

  const providerCode = getProviderCode(providerResult);
  const providerStatus = getProviderStatus(providerResult);
  const resolvedStatus = getResolvedStatus(providerResult);

  const providerReference =
    getProviderReference(providerResult);

  const providerMessage =
    getProviderMessage(providerResult);

  const providerResponse =
    serializeResponse(providerResult);

  console.log(
    '[INTERNET REQUERY]',
    JSON.stringify({
      reference: bill.reference,
      providerRequestId: bill.provider_request_id,
      previousStatus: bill.status,
      providerCode,
      providerStatus,
      resolvedStatus,
    })
  );

  // ----------------------------------------------------------
  // STEP 4 — CONFIRMED SUCCESS
  // ----------------------------------------------------------

  if (resolvedStatus === 'completed') {
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      const lockedResult = await client.query(
        `
        SELECT id, account_id, reference, status
        FROM bill_payments
        WHERE id = $1
        FOR UPDATE
        `,
        [bill.id]
      );

      if (lockedResult.rows.length === 0) {
        throw new Error(
          'Internet transaction not found during completion.'
        );
      }

      const currentBill = lockedResult.rows[0];

      if (FINAL_STATUSES.includes(currentBill.status)) {
        await client.query('COMMIT');

        return res.status(200).json({
          success: true,
          status: currentBill.status,
          processing: false,
          message:
            'Internet transaction has already been resolved.',
          reference: currentBill.reference,
        });
      }

      const refundCheck = await client.query(
        `
        SELECT id
        FROM transactions
        WHERE
          reference = $1
          AND type = 'internet_refund'
          AND status = 'completed'
        LIMIT 1
        `,
        [`REF-${currentBill.reference}`]
      );

      if (refundCheck.rows.length > 0) {
        await client.query('COMMIT');

        return res.status(409).json({
          success: false,
          status: 'failed',
          refunded: true,
          message:
            'A refund has already been recorded. Manual reconciliation is required before marking this payment successful.',
          reference: currentBill.reference,
        });
      }

      const updateBill = await client.query(
        `
        UPDATE bill_payments
        SET
          status = 'completed',
          provider_reference =
            COALESCE($1, provider_reference),
          provider_response = $2::jsonb,
          provider_response_message = $3,
          completed_at =
            COALESCE(completed_at, CURRENT_TIMESTAMP)
        WHERE
          id = $4
          AND status IN ('processing', 'pending')
        `,
        [
          providerReference,
          providerResponse,
          providerMessage,
          bill.id,
        ]
      );

      if (updateBill.rowCount !== 1) {
        throw new Error(
          'Internet payment status could not be updated.'
        );
      }

      const updateTransaction = await client.query(
        `
        UPDATE transactions
        SET status = 'completed'
        WHERE
          reference = $1
          AND type = 'internet_payment'
          AND status IN ('processing', 'pending')
        `,
        [currentBill.reference]
      );

      if (updateTransaction.rowCount !== 1) {
        throw new Error(
          'Internet transaction ledger record could not be updated.'
        );
      }

      await client.query('COMMIT');

      return res.status(200).json({
        success: true,
        status: 'completed',
        processing: false,
        message:
          providerMessage ||
          'Internet subscription completed successfully.',
        reference: currentBill.reference,
        provider_reference: providerReference,
      });
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (_) {}

      console.error(
        'Internet completion reconciliation error:',
        error.message
      );

      return res.status(202).json({
        success: true,
        processing: true,
        status: 'processing',
        message:
          'VTPass confirmed the subscription, but local confirmation is still being completed.',
        reference: bill.reference,
      });
    } finally {
      client.release();
    }
  }

  // ----------------------------------------------------------
  // STEP 5 — CONFIRMED FAILURE AND REFUND
  // ----------------------------------------------------------

  if (resolvedStatus === 'failed') {
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      const lockedResult = await client.query(
        `
        SELECT
          id,
          account_id,
          reference,
          amount,
          status
        FROM bill_payments
        WHERE id = $1
        FOR UPDATE
        `,
        [bill.id]
      );

      if (lockedResult.rows.length === 0) {
        throw new Error(
          'Internet transaction not found during refund.'
        );
      }

      const currentBill = lockedResult.rows[0];

      if (FINAL_STATUSES.includes(currentBill.status)) {
        await client.query('COMMIT');

        return res.status(200).json({
          success: true,
          status: currentBill.status,
          processing: false,
          message:
            'Internet transaction has already been resolved.',
          reference: currentBill.reference,
        });
      }

      const refundReference =
        `REF-${currentBill.reference}`;

      const existingRefund = await client.query(
        `
        SELECT id, status
        FROM transactions
        WHERE
          reference = $1
          AND type = 'internet_refund'
        LIMIT 1
        `,
        [refundReference]
      );

      if (existingRefund.rows.length > 0) {
        if (existingRefund.rows[0].status !== 'completed') {
          throw new Error(
            'An existing refund record is not completed. Manual reconciliation is required.'
          );
        }

        // Never credit the wallet a second time.
        const updateBill = await client.query(
          `
          UPDATE bill_payments
          SET
            status = 'failed',
            provider_reference =
              COALESCE($1, provider_reference),
            provider_response = $2::jsonb,
            provider_response_message = $3
          WHERE
            id = $4
            AND status IN ('processing', 'pending')
          `,
          [
            providerReference,
            providerResponse,
            providerMessage,
            bill.id,
          ]
        );

        if (updateBill.rowCount !== 1) {
          throw new Error(
            'Internet payment status update failed.'
          );
        }

        const originalUpdate = await client.query(
          `
          UPDATE transactions
          SET status = 'failed'
          WHERE
            reference = $1
            AND type = 'internet_payment'
            AND status IN ('processing', 'pending')
          `,
          [currentBill.reference]
        );

        if (originalUpdate.rowCount !== 1) {
          throw new Error(
            'Original Internet transaction could not be updated.'
          );
        }

        await client.query('COMMIT');

        return res.status(200).json({
          success: true,
          status: 'failed',
          refunded: true,
          message:
            'Internet payment failed. Your existing wallet refund has been recorded.',
          reference: currentBill.reference,
        });
      }

      const refundAmount = Number(currentBill.amount);

      if (
        !Number.isFinite(refundAmount) ||
        refundAmount <= 0
      ) {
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
        [
          refundAmount,
          currentBill.account_id,
        ]
      );

      if (accountUpdate.rowCount !== 1) {
        throw new Error(
          'Customer Internet refund failed.'
        );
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
          currentBill.account_id,
          refundAmount,
          refundReference,
          `Internet Subscription Refund - ${currentBill.reference}`,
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
        WHERE
          id = $4
          AND status IN ('processing', 'pending')
        `,
        [
          providerReference,
          providerResponse,
          providerMessage,
          bill.id,
        ]
      );

      if (updateBill.rowCount !== 1) {
        throw new Error(
          'Internet payment status update failed.'
        );
      }

      const originalUpdate = await client.query(
        `
        UPDATE transactions
        SET status = 'failed'
        WHERE
          reference = $1
          AND type = 'internet_payment'
          AND status IN ('processing', 'pending')
        `,
        [currentBill.reference]
      );

      if (originalUpdate.rowCount !== 1) {
        throw new Error(
          'Original Internet transaction could not be updated.'
        );
      }

      await client.query('COMMIT');

      return res.status(200).json({
        success: true,
        status: 'failed',
        refunded: true,
        message:
          providerMessage ||
          'Internet subscription failed. Your wallet has been refunded.',
        reference: currentBill.reference,
      });
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (_) {}

      console.error(
        'Internet refund reconciliation error:',
        error.message
      );

      return res.status(202).json({
        success: true,
        processing: true,
        status: 'processing',
        message:
          'The provider reported a failed Internet transaction, but your refund is still being reconciled. Please do not submit another payment.',
        reference: bill.reference,
      });
    } finally {
      client.release();
    }
  }

  // ----------------------------------------------------------
  // STEP 6 — PENDING OR UNKNOWN RESPONSE
  // ----------------------------------------------------------

  try {
    await pool.query(
      `
      UPDATE bill_payments
      SET
        provider_reference =
          COALESCE($1, provider_reference),
        provider_response = $2::jsonb,
        provider_response_message = $3
      WHERE
        id = $4
        AND status IN ('processing', 'pending')
      `,
      [
        providerReference,
        providerResponse,
        providerMessage,
        bill.id,
      ]
    );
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
    reference: bill.reference,
  });
};

// ============================================================
// EXPORTS
// ============================================================

module.exports = {
  requeryInternetPayment,
};

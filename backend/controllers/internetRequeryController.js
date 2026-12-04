
const pool = require('../config/database');

const {
  requeryInternetTransaction,
} = require('../services/internetService');

// ============================================================
// ZENIMONIES — VTPASS INTERNET REQUERY
// ============================================================

const FINAL_FAILURE_CODES = new Set([
  '010', '011', '012', '013', '016', '017', '018',
  '021', '022', '023', '024', '027', '028', '030',
  '034', '035', '040', '091',
]);

const FINAL_STATUSES = [
  'failed',
  'cancelled',
  'refunded',
];

// ============================================================
// PROVIDER RESPONSE HELPERS
// ============================================================

const getTransactionStatus = (result) => {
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
  result?.responseDescription ||
  result?.rawResponse?.response_description ||
  result?.rawResponse?.message ||
  null;

const getProviderReference = (result) =>
  result?.providerTransactionId ||
  result?.rawResponse?.content?.transactions?.transactionId ||
  result?.rawResponse?.content?.transactions?.transaction_id ||
  null;

const serializeResponse = (result) => {
  try {
    return JSON.stringify(
      result?.rawResponse || result || {}
    );
  } catch (_) {
    return JSON.stringify({
      message: 'Unable to serialize VTPass response.',
    });
  }
};

// ============================================================
// REQUERY INTERNET PAYMENT
//
// POST /api/internet/requery/:reference
// ============================================================

const requeryInternetPayment = async (req, res) => {
  const userId =
    req.user?.id ||
    req.user?.user_id;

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

  // ==========================================================
  // STEP 1 — FIND CUSTOMER'S INTERNET TRANSACTION
  // ==========================================================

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
          WHERE rt.reference = 'REF-' || bp.reference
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

  // ==========================================================
  // STEP 2 — CHECK FINAL TRANSACTION STATUS
  // ==========================================================

  if (
    FINAL_STATUSES.includes(bill.status) ||
    bill.refunded === true ||
    bill.refunded === 'true'
  ) {
    return res.status(200).json({
      success: true,
      status: bill.status,
      refunded: Boolean(bill.refunded),
      processing: false,
      message: bill.refunded
        ? 'Internet payment failed. Your wallet refund has already been recorded.'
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
        'This Internet transaction does not have a saved VTPass request ID. Manual reconciliation is required.',
      reference: bill.reference,
    });
  }

  // ==========================================================
  // STEP 3 — QUERY ORIGINAL VTPASS TRANSACTION
  // ==========================================================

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
        'Your original Internet payment is being checked. Please do not submit another payment.',
      reference: bill.reference,
    });
  }

  const providerCode = String(
    providerResult?.code || ''
  ).trim();

  const resolvedStatus =
    getTransactionStatus(providerResult);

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
      providerStatus: providerResult?.status || null,
      resolvedStatus,
    })
  );

  // ==========================================================
  // STEP 4 — COMPLETE CONFIRMED PROVIDER DELIVERY
  // ==========================================================

  if (resolvedStatus === 'completed') {
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      const lockedResult = await client.query(
        `
        SELECT
          id,
          account_id,
          reference,
          status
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

      if (
        FINAL_STATUSES.includes(currentBill.status)
      ) {
        await client.query('COMMIT');

        return res.status(200).json({
          success: true,
          status: currentBill.status,
          message:
            'Internet transaction has already been resolved.',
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
        WHERE id = $4
          AND status IN (
            'processing',
            'pending',
            'completed'
          )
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
        WHERE reference = $1
          AND type = 'internet_payment'
        `,
        [bill.reference]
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
          'Internet subscription payment completed successfully.',
        reference: bill.reference,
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
          'VTPass confirmed the Internet payment, but local confirmation is still being completed.',
        reference: bill.reference,
      });
    } finally {
      client.release();
    }
  }

  // ==========================================================
  // STEP 5 — REFUND CONFIRMED FAILURE ONLY
  // ==========================================================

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

      if (
        ['completed', 'failed', 'cancelled', 'refunded']
          .includes(currentBill.status)
      ) {
        await client.query('COMMIT');

        return res.status(200).json({
          success: true,
          status: currentBill.status,
          message:
            'Internet transaction has already been resolved.',
          reference: bill.reference,
        });
      }

      const refundReference =
        `REF-${bill.reference}`;

      // Check for an existing refund before crediting wallet.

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
        // An existing completed refund must not be credited again.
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
            AND status IN (
              'processing',
              'pending'
            )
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
          WHERE reference = $1
            AND type = 'internet_payment'
          `,
          [bill.reference]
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
          reference: bill.reference,
        });
      }

      const refundAmount = Number(currentBill.amount);

      if (
        !Number.isFinite(refundAmount) ||
        refundAmount <= 0
      ) {
        throw new Error('Invalid Internet refund amount.');
      }

      // Credit wallet inside the database transaction.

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
          `Internet Subscription Refund - ${bill.reference}`,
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
          AND status IN (
            'processing',
            'pending'
          )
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
        WHERE reference = $1
          AND type = 'internet_payment'
        `,
        [bill.reference]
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
        reference: bill.reference,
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

  // ==========================================================
  // STEP 6 — PENDING OR UNKNOWN RESPONSE
  // ==========================================================

  try {
    await pool.query(
      `
      UPDATE bill_payments
      SET
        status = 'processing',
        provider_reference =
          COALESCE($1, provider_reference),
        provider_response = $2::jsonb,
        provider_response_message = $3
      WHERE id = $4
        AND status IN (
          'processing',
          'pending'
        )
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
      'Unable to save pending Internet requery response:',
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

module.exports = {
  requeryInternetPayment,
};

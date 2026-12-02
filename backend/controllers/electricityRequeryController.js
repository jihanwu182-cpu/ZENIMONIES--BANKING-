

const pool = require('../config/database');

const {
  requeryElectricityTransaction,
} = require('../services/electricityService');

// ============================================================
// ZENIMONIES — VTPASS ELECTRICITY REQUERY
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

const getTransactionStatus = (result) => {
  const code = String(result?.code || '').trim();
  const status = String(result?.status || '').trim().toLowerCase();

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
  null;

const firstNonEmpty = (values) => {
  for (const value of values) {
    if (value === undefined || value === null) continue;

    const normalized = String(value).trim();

    if (normalized) return normalized;
  }

  return null;
};

const getElectricityToken = (result) => {
  const raw = result?.rawResponse || {};
  const content = raw?.content || {};
  const transactions = content?.transactions || {};
  const extras = transactions?.extras || {};

  return firstNonEmpty([
    result?.token,
    result?.Token,
    result?.purchased_code,
    result?.PurchasedCode,

    raw?.token,
    raw?.Token,
    raw?.purchased_code,
    raw?.PurchasedCode,
    raw?.token_number,
    raw?.tokenNumber,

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
};

const getElectricityUnits = (result) => {
  const raw = result?.rawResponse || {};
  const content = raw?.content || {};
  const transactions = content?.transactions || {};
  const extras = transactions?.extras || {};

  return firstNonEmpty([
    result?.units,
    result?.Units,
    raw?.units,
    raw?.Units,
    content?.units,
    content?.Units,
    transactions?.units,
    transactions?.Units,
    extras?.units,
    extras?.Units,
  ]);
};

const serializeResponse = (result) => {
  try {
    return JSON.stringify(result?.rawResponse || result || {});
  } catch (_) {
    return JSON.stringify({
      message: 'Unable to serialize VTPass response.',
    });
  }
};

// ============================================================
// REQUERY ELECTRICITY PAYMENT
// POST /api/bills/electricity/requery/:reference
// ============================================================

const requeryElectricityPayment = async (req, res) => {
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
  // STEP 1 — FIND CUSTOMER'S TRANSACTION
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
        bp.electricity_token,
        bp.units,
        bp.provider_response,
        EXISTS (
          SELECT 1
          FROM transactions rt
          WHERE rt.reference = 'REF-' || bp.reference
            AND rt.type = 'electricity_refund'
            AND rt.status = 'completed'
        ) AS refunded
      FROM bill_payments bp
      INNER JOIN accounts a
        ON a.id = bp.account_id
      WHERE bp.reference = $1
        AND bp.category = 'electricity'
        AND a.user_id = $2
      LIMIT 1
      `,
      [reference, userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Electricity transaction not found.',
      });
    }

    bill = result.rows[0];
  } catch (error) {
    console.error(
      'Electricity requery lookup error:',
      error.message
    );

    return res.status(500).json({
      success: false,
      message: 'Unable to find electricity transaction.',
    });
  }

  // ==========================================================
  // STEP 2 — CHECK FINAL STATUS AND RECOVERY STOP MARKER
  // ==========================================================

  const completedWithToken =
    bill.status === 'completed' &&
    Boolean(
      bill.electricity_token &&
      String(bill.electricity_token).trim()
    );

  const savedProviderResponse =
    bill.provider_response || {};

  const tokenRecoveryStopped =
    savedProviderResponse?.token_recovery?.stopped === true;

  if (
    FINAL_STATUSES.includes(bill.status) ||
    completedWithToken ||
    tokenRecoveryStopped
  ) {
    return res.status(200).json({
      success: true,
      status: bill.status,
      refunded: Boolean(bill.refunded),
      processing:
        bill.status === 'processing' ||
        bill.status === 'pending',
      token_pending:
        bill.status === 'completed' &&
        !bill.electricity_token,
      token_recovery_stopped: tokenRecoveryStopped,
      provider_code: tokenRecoveryStopped ? '019' : null,
      message: tokenRecoveryStopped
        ? 'VTPass reported a likely duplicate transaction. No new payment or refund was made. Please contact ZENIMONIES support for manual reconciliation.'
        : bill.refunded
          ? 'Electricity payment failed. Your wallet refund has already been recorded.'
          : completedWithToken
            ? 'Electricity payment completed and token recovered.'
            : 'This transaction has already been resolved.',
      reference: bill.reference,
      electricity_token: bill.electricity_token || null,
      token: bill.electricity_token || null,
      units: bill.units || null,
    });
  }

  // ==========================================================
  // STEP 3 — REQUIRE ORIGINAL VTPASS REQUEST ID
  // ==========================================================

  if (!bill.provider_request_id) {
    return res.status(409).json({
      success: false,
      processing: true,
      status: 'processing',
      message:
        'This transaction does not have a saved VTPass request ID. Manual reconciliation is required.',
      reference: bill.reference,
    });
  }

  // ==========================================================
  // STEP 4 — QUERY VTPASS
  // ==========================================================

  let providerResult;

  try {
    providerResult = await requeryElectricityTransaction(
      bill.provider_request_id
    );
  } catch (error) {
    console.error(
      'VTPass Electricity requery error:',
      error.message
    );

    return res.status(202).json({
      success: true,
      processing: true,
      status:
        bill.status === 'completed'
          ? 'completed'
          : 'processing',
      token_pending:
        bill.status === 'completed' &&
        !bill.electricity_token,
      message:
        'Your original electricity transaction is being checked. Please do not submit another payment.',
      reference: bill.reference,
    });
  }

  const providerCode =
    String(providerResult?.code || '').trim();

  const resolvedStatus =
    getTransactionStatus(providerResult);

  const providerReference =
    getProviderReference(providerResult);

  const providerMessage =
    getProviderMessage(providerResult);

  const electricityToken =
    getElectricityToken(providerResult);

  const units =
    getElectricityUnits(providerResult);

  const providerResponse =
    serializeResponse(providerResult);

  console.log(
    '[ELECTRICITY REQUERY TARGET]',
    JSON.stringify({
      reference: bill.reference,
      providerRequestId: bill.provider_request_id,
      paymentStatus: bill.status,
      providerCode,
      providerStatus: providerResult?.status || null,
      resolvedStatus,
      hasSavedToken: Boolean(bill.electricity_token),
      hasReturnedToken: Boolean(electricityToken),
      hasUnits: Boolean(units),
    })
  );

  // ==========================================================
  // STEP 5 — STOP AUTOMATIC RECOVERY ON CODE 019
  // ==========================================================

  if (providerCode === '019') {
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      const lockedResult = await client.query(
        `
        SELECT
          id,
          reference,
          status,
          electricity_token,
          units,
          provider_response
        FROM bill_payments
        WHERE id = $1
        FOR UPDATE
        `,
        [bill.id]
      );

      if (lockedResult.rows.length === 0) {
        throw new Error(
          'Electricity transaction not found during recovery stop.'
        );
      }

      const currentBill = lockedResult.rows[0];

      await client.query(
        `
        UPDATE bill_payments
        SET
          provider_response =
            COALESCE(provider_response, '{}'::jsonb)
            ||
            jsonb_build_object(
              'token_recovery',
              jsonb_build_object(
                'stopped', true,
                'provider_code', '019',
                'response_description', $1::text,
                'response', $2::jsonb,
                'checked_at', CURRENT_TIMESTAMP
              )
            ),
          provider_response_message = $1::text
        WHERE id = $3
        `,
        [
          providerMessage ||
            'VTPass returned duplicate transaction response.',
          providerResponse,
          bill.id,
        ]
      );

      await client.query('COMMIT');

      console.warn(
        '[ELECTRICITY TOKEN RECOVERY STOPPED]',
        JSON.stringify({
          reference: currentBill.reference,
          providerCode: '019',
          paymentStatusPreserved: currentBill.status,
          hasSavedToken: Boolean(
            currentBill.electricity_token
          ),
        })
      );

      return res.status(200).json({
        success: true,
        status: currentBill.status,
        refunded: false,
        processing:
          ['processing', 'pending'].includes(
            currentBill.status
          ),
        token_pending:
          currentBill.status === 'completed' &&
          !currentBill.electricity_token,
        token_recovery_stopped: true,
        provider_code: '019',
        reference: currentBill.reference,
        electricity_token:
          currentBill.electricity_token || null,
        token:
          currentBill.electricity_token || null,
        units:
          currentBill.units || null,
        message:
          'VTPass reported a likely duplicate transaction. No new payment or refund was made. Automatic token recovery has stopped. Please contact ZENIMONIES support for manual reconciliation.',
      });
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (_) {}

      console.error(
        'Electricity code 019 recovery-stop error:',
        error.message
      );

      return res.status(202).json({
        success: true,
        processing: true,
        status: bill.status,
        token_pending:
          bill.status === 'completed' &&
          !bill.electricity_token,
        message:
          'The original payment status has not been changed. The recovery-stop marker could not be saved. Please contact support for manual reconciliation.',
        reference: bill.reference,
      });
    } finally {
      client.release();
    }
  }

  // ==========================================================
  // STEP 6 — COMPLETE CONFIRMED PROVIDER DELIVERY
  //
  // Payment may be confirmed while token is still missing.
  // Keep the transaction eligible for requery until token exists.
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
          status,
          electricity_token,
          units
        FROM bill_payments
        WHERE id = $1
        FOR UPDATE
        `,
        [bill.id]
      );

      if (lockedResult.rows.length === 0) {
        throw new Error(
          'Electricity transaction not found.'
        );
      }

      const currentBill = lockedResult.rows[0];

      if (
        ['failed', 'cancelled', 'refunded'].includes(
          currentBill.status
        )
      ) {
        await client.query('COMMIT');

        return res.status(200).json({
          success: true,
          status: currentBill.status,
          refunded: currentBill.status === 'refunded',
          message:
            'Transaction has already been resolved.',
          reference: currentBill.reference,
        });
      }

      const finalToken =
        electricityToken ||
        currentBill.electricity_token ||
        null;

      const finalUnits =
        units ||
        currentBill.units ||
        null;

      const updateBill = await client.query(
        `
        UPDATE bill_payments
        SET
          status = 'completed',
          provider_reference =
            COALESCE($1, provider_reference),
          provider_response = $2::jsonb,
          provider_response_message = $3,
          electricity_token =
            COALESCE($4, electricity_token),
          units =
            COALESCE($5, units),
          completed_at =
            COALESCE(completed_at, CURRENT_TIMESTAMP)
        WHERE id = $6
          AND status IN (
            'processing',
            'pending',
            'provider_response_unrecognized',
            'completed'
          )
        `,
        [
          providerReference,
          providerResponse,
          providerMessage,
          electricityToken,
          units,
          bill.id,
        ]
      );

      if (updateBill.rowCount !== 1) {
        throw new Error(
          'Electricity payment status could not be updated.'
        );
      }

      const updateTransaction = await client.query(
        `
        UPDATE transactions
        SET status = 'completed'
        WHERE reference = $1
        `,
        [bill.reference]
      );

      if (updateTransaction.rowCount !== 1) {
        throw new Error(
          'Central transaction record could not be updated.'
        );
      }

      await client.query('COMMIT');

      const tokenAvailable = Boolean(finalToken);

      return res.status(200).json({
        success: tokenAvailable,
        payment_confirmed: true,
        token_pending: !tokenAvailable,
        status: 'completed',
        message: tokenAvailable
          ? 'Electricity payment completed and token recovered.'
          : 'Payment is confirmed by VTPass, but the electricity token has not been returned yet. Do not pay again. Token recovery remains available.',
        reference: bill.reference,
        provider_reference: providerReference,
        electricity_token: finalToken,
        token: finalToken,
        units: finalUnits,
      });
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (_) {}

      console.error(
        'Electricity completion reconciliation error:',
        error.message
      );

      return res.status(202).json({
        success: true,
        processing: true,
        status: 'processing',
        message:
          'VTPass confirmed the transaction, but local confirmation is still being completed.',
        reference: bill.reference,
      });
    } finally {
      client.release();
    }
  }

  // ==========================================================
  // STEP 7 — REFUND CONFIRMED FAILURE ONLY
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
          'Electricity transaction not found.'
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
            'Transaction has already been resolved.',
          reference: bill.reference,
        });
      }

      const refundReference =
        `REF-${bill.reference}`;

      const existingRefund = await client.query(
        `
        SELECT id
        FROM transactions
        WHERE reference = $1
          AND type = 'electricity_refund'
        LIMIT 1
        `,
        [refundReference]
      );

      if (existingRefund.rows.length > 0) {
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
              'pending',
              'provider_response_unrecognized'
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
            'Failed to update electricity payment status.'
          );
        }

        await client.query(
          `
          UPDATE transactions
          SET status = 'failed'
          WHERE reference = $1
          `,
          [bill.reference]
        );

        await client.query('COMMIT');

        return res.status(200).json({
          success: true,
          status: 'failed',
          refunded: true,
          message:
            'Electricity payment failed. Your existing wallet refund has been recorded.',
          reference: bill.reference,
        });
      }

      const refundAmount = Number(currentBill.amount);

      if (
        !Number.isFinite(refundAmount) ||
        refundAmount <= 0
      ) {
        throw new Error('Invalid refund amount.');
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
          'Customer wallet refund failed.'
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
          'electricity_refund',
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
          `Electricity Refund - ${bill.reference}`,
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
            'pending',
            'provider_response_unrecognized'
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
          'Failed to update electricity payment status.'
        );
      }

      const updateTransaction = await client.query(
        `
        UPDATE transactions
        SET status = 'failed'
        WHERE reference = $1
        `,
        [bill.reference]
      );

      if (updateTransaction.rowCount !== 1) {
        throw new Error(
          'Original transaction could not be updated.'
        );
      }

      await client.query('COMMIT');

      return res.status(200).json({
        success: true,
        status: 'failed',
        refunded: true,
        message:
          providerMessage ||
          'Electricity payment failed. Your wallet has been refunded.',
        reference: bill.reference,
      });
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (_) {}

      console.error(
        'Electricity refund reconciliation error:',
        error.message
      );

      return res.status(202).json({
        success: true,
        processing: true,
        status: 'processing',
        message:
          'The provider reported a failed transaction, but the refund is still being reconciled. Please do not submit another payment.',
        reference: bill.reference,
      });
    } finally {
      client.release();
    }
  }

  // ==========================================================
  // STEP 8 — PENDING OR UNKNOWN RESPONSE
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
          'pending',
          'provider_response_unrecognized'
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
      'Unable to save pending electricity requery response:',
      error.message
    );
  }

  return res.status(202).json({
    success: true,
    processing: true,
    status: 'processing',
    message:
      providerMessage ||
      'Your electricity payment is still processing. Please do not submit another payment.',
    reference: bill.reference,
  });
};

module.exports = {
  requeryElectricityPayment,
};

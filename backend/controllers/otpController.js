const crypto = require('crypto');
const pool = require('../config/database');

const {
  sendPhoneOtp: sendTermiiOtp,
} = require('../services/termiiService');

// ============================================================
// OTP SETTINGS
// ============================================================

const OTP_LENGTH = 6;
const OTP_EXPIRY_MINUTES = 10;
const MAX_OTP_ATTEMPTS = 5;
const RESEND_COOLDOWN_SECONDS = 60;

// ============================================================
// HELPERS
// ============================================================

const generateOtp = () => {
  return crypto
    .randomInt(0, 1000000)
    .toString()
    .padStart(OTP_LENGTH, '0');
};

const hashOtp = (otp) => {
  return crypto
    .createHash('sha256')
    .update(otp)
    .digest('hex');
};

const isValidStoredHash = (storedHash) => {
  return (
    typeof storedHash === 'string' &&
    /^[a-f0-9]{64}$/i.test(storedHash)
  );
};

// Ensures Nigerian numbers are formatted as 234XXXXXXXXXX for Termii DND
const normalizeNigerianPhone = (phone) => {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.startsWith('234') && digits.length === 13) return digits;
  if (digits.startsWith('0') && digits.length === 11) {
    return `234${digits.slice(1)}`;
  }
  return digits;
};

const logAuditSafely = async ({
  userId,
  action,
  description,
  ipAddress,
  userAgent,
}) => {
  try {
    await pool.query(
      `
      INSERT INTO audit_logs (
        user_id,
        action,
        description,
        ip_address,
        user_agent
      )
      VALUES ($1, $2, $3, $4, $5)
      `,
      [userId, action, description, ipAddress, userAgent]
    );
  } catch (err) {
    console.error('Audit log error (non-blocking):', err.message);
  }
};

// ============================================================
// SEND PHONE OTP
//
// POST /api/auth/send-phone-otp
// ============================================================

const sendPhoneOtp = async (req, res) => {
  const userId = req.user?.id;

  if (!userId) {
    return res.status(401).json({
      success: false,
      message: 'Authentication required.',
    });
  }

  let savedTokenId = null;

  try {
    const userResult = await pool.query(
      `
      SELECT id, phone, is_verified
      FROM users
      WHERE id = $1
      `,
      [userId]
    );

    if (userResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'User not found.',
      });
    }

    const user = userResult.rows[0];

    if (user.is_verified) {
      return res.status(400).json({
        success: false,
        message: 'Phone number is already verified.',
      });
    }

    const formattedPhone = normalizeNigerianPhone(user.phone);
    if (!formattedPhone || formattedPhone.length < 10) {
      return res.status(400).json({
        success: false,
        message: 'No valid phone number is registered on this account.',
      });
    }

    // Enforce 60-second resend cooldown to protect Termii SMS balance
    const recentResult = await pool.query(
      `
      SELECT EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - created_at)) AS elapsed_seconds
      FROM security_tokens
      WHERE user_id = $1
        AND token_type = 'phone_verification'
      ORDER BY created_at DESC
      LIMIT 1
      `,
      [userId]
    );

    if (recentResult.rows.length > 0) {
      const elapsed = Math.floor(
        Number(recentResult.rows[0].elapsed_seconds || 0)
      );
      if (elapsed < RESEND_COOLDOWN_SECONDS) {
        const waitSeconds = RESEND_COOLDOWN_SECONDS - elapsed;
        return res.status(429).json({
          success: false,
          message: `Please wait ${waitSeconds} seconds before requesting another code.`,
          retry_after_seconds: waitSeconds,
        });
      }
    }

    // Invalidate all previous unused OTPs.
    await pool.query(
      `
      UPDATE security_tokens
      SET used_at = CURRENT_TIMESTAMP
      WHERE user_id = $1
        AND token_type = 'phone_verification'
        AND used_at IS NULL
      `,
      [userId]
    );

    const otp = generateOtp();
    const tokenHash = hashOtp(otp);

    const expiresAt = new Date(
      Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000
    );

    // Save OTP hash before sending SMS.
    const tokenResult = await pool.query(
      `
      INSERT INTO security_tokens (
        user_id,
        token_hash,
        token_type,
        expires_at,
        attempts
      )
      VALUES ($1, $2, 'phone_verification', $3, 0)
      RETURNING id
      `,
      [userId, tokenHash, expiresAt]
    );

    savedTokenId = tokenResult.rows[0].id;

    // Send SMS through the existing Termii service.
    await sendTermiiOtp({
      phone: formattedPhone,
      otp,
    });

    // Non-blocking audit log so DB blips never invalidate a sent SMS.
    await logAuditSafely({
      userId,
      action: 'phone_otp_requested',
      description: 'Phone verification OTP sent through Termii.',
      ipAddress: req.ip || null,
      userAgent: req.get('user-agent') || null,
    });

    return res.status(200).json({
      success: true,
      message:
        'Verification code has been sent to your registered phone number.',
      expires_in_minutes: OTP_EXPIRY_MINUTES,
    });
  } catch (error) {
    console.error('Send phone OTP error:', error.message);

    // Invalidate the OTP if sending fails.
    if (savedTokenId) {
      try {
        await pool.query(
          `
          UPDATE security_tokens
          SET used_at = CURRENT_TIMESTAMP
          WHERE id = $1
            AND used_at IS NULL
          `,
          [savedTokenId]
        );
      } catch (invalidateError) {
        console.error(
          'OTP invalidation error:',
          invalidateError.message
        );
      }
    }

    return res.status(502).json({
      success: false,
      message:
        'Unable to send verification code. Please try again.',
    });
  }
};

// ============================================================
// VERIFY PHONE OTP
//
// POST /api/auth/verify-phone
//
// Body:
// {
//   "otp": "123456"
// }
// ============================================================

const verifyPhoneOtp = async (req, res) => {
  const userId = req.user?.id;

  const otp = String(req.body?.otp || '').trim();

  if (!userId) {
    return res.status(401).json({
      success: false,
      message: 'Authentication required.',
    });
  }

  if (!/^\d{6}$/.test(otp)) {
    return res.status(400).json({
      success: false,
      message: 'OTP must contain exactly 6 digits.',
    });
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Lock user record to prevent concurrent verification.
    const userResult = await client.query(
      `
      SELECT id, phone, is_verified
      FROM users
      WHERE id = $1
      FOR UPDATE
      `,
      [userId]
    );

    if (userResult.rows.length === 0) {
      await client.query('ROLLBACK');

      return res.status(404).json({
        success: false,
        message: 'User not found.',
      });
    }

    const user = userResult.rows[0];

    if (user.is_verified) {
      await client.query('ROLLBACK');

      return res.status(400).json({
        success: false,
        message: 'Phone number is already verified.',
      });
    }

    // Lock latest active OTP.
    const tokenResult = await client.query(
      `
      SELECT
        id,
        token_hash,
        expires_at,
        attempts
      FROM security_tokens
      WHERE user_id = $1
        AND token_type = 'phone_verification'
        AND used_at IS NULL
      ORDER BY created_at DESC
      LIMIT 1
      FOR UPDATE
      `,
      [userId]
    );

    if (tokenResult.rows.length === 0) {
      await client.query('ROLLBACK');

      return res.status(400).json({
        success: false,
        message:
          'No active verification code found. Please request a new code.',
      });
    }

    const token = tokenResult.rows[0];

    // Check expiry.
    if (new Date(token.expires_at).getTime() <= Date.now()) {
      await client.query(
        `
        UPDATE security_tokens
        SET used_at = CURRENT_TIMESTAMP
        WHERE id = $1
        `,
        [token.id]
      );

      await client.query('COMMIT');

      return res.status(400).json({
        success: false,
        message:
          'Verification code has expired. Please request a new code.',
      });
    }

    const currentAttempts = Number(token.attempts || 0);

    // Reject an exhausted token.
    if (
      !Number.isInteger(currentAttempts) ||
      currentAttempts < 0 ||
      currentAttempts >= MAX_OTP_ATTEMPTS
    ) {
      await client.query(
        `
        UPDATE security_tokens
        SET used_at = CURRENT_TIMESTAMP
        WHERE id = $1
        `,
        [token.id]
      );

      await client.query('COMMIT');

      return res.status(429).json({
        success: false,
        message:
          'Too many incorrect attempts. Please request a new verification code.',
        attempts_remaining: 0,
      });
    }

    // Validate stored hash.
    if (!isValidStoredHash(token.token_hash)) {
      await client.query(
        `
        UPDATE security_tokens
        SET used_at = CURRENT_TIMESTAMP
        WHERE id = $1
        `,
        [token.id]
      );

      await client.query('COMMIT');

      return res.status(400).json({
        success: false,
        message:
          'Verification code is invalid. Please request a new code.',
      });
    }

    const suppliedHash = Buffer.from(hashOtp(otp), 'hex');
    const storedHash = Buffer.from(token.token_hash, 'hex');

    const validHash =
      suppliedHash.length === storedHash.length &&
      crypto.timingSafeEqual(suppliedHash, storedHash);

    // Incorrect OTP: increment attempts atomically.
    if (!validHash) {
      const attemptResult = await client.query(
        `
        UPDATE security_tokens
        SET
          attempts = attempts + 1,
          used_at = CASE
            WHEN attempts + 1 >= $2
            THEN CURRENT_TIMESTAMP
            ELSE used_at
          END
        WHERE id = $1
          AND used_at IS NULL
        RETURNING attempts
        `,
        [token.id, MAX_OTP_ATTEMPTS]
      );

      const attempts = Number(
        attemptResult.rows[0]?.attempts || 0
      );

      await client.query('COMMIT');

      if (attempts >= MAX_OTP_ATTEMPTS) {
        return res.status(429).json({
          success: false,
          message:
            'Too many incorrect attempts. Please request a new verification code.',
          attempts_remaining: 0,
        });
      }

      return res.status(400).json({
        success: false,
        message: 'Invalid verification code.',
        attempts_remaining: Math.max(0, MAX_OTP_ATTEMPTS - attempts),
      });
    }

    // Correct OTP: mark token as used.
    await client.query(
      `
      UPDATE security_tokens
      SET used_at = CURRENT_TIMESTAMP
      WHERE id = $1
        AND used_at IS NULL
      `,
      [token.id]
    );

    // Verify customer phone.
    await client.query(
      `
      UPDATE users
      SET
        is_verified = true,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
      `,
      [userId]
    );

    // Audit successful verification.
    await client.query(
      `
      INSERT INTO audit_logs (
        user_id,
        action,
        description,
        ip_address,
        user_agent
      )
      VALUES ($1, 'phone_verified', $2, $3, $4)
      `,
      [
        userId,
        'Phone number successfully verified using OTP.',
        req.ip || null,
        req.get('user-agent') || null,
      ]
    );

    await client.query('COMMIT');

    return res.status(200).json({
      success: true,
      message: 'Phone number verified successfully.',
      verified: true,
    });
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (_) {}

    console.error('Verify phone OTP error:', error.message);

    return res.status(500).json({
      success: false,
      message: 'Unable to verify phone number.',
    });
  } finally {
    client.release();
  }
};

// ============================================================
// EXPORTS
// ============================================================

module.exports = {
  sendPhoneOtp,
  verifyPhoneOtp,
};

import React from 'react';
import { Link } from 'react-router-dom';
import PublicFooter from '../components/PublicFooter.tsx';

const GREEN = '#07803F';
const DARK = '#17251C';
const MUTED = '#68736B';
const BORDER = '#E7ECE8';
const LIGHT = '#F7F9F7';

const TermsOfService: React.FC = () => {
  return (
    <div
      style={{
        minHeight: '100vh',
        background: LIGHT,
        color: DARK,
        fontFamily:
          'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 50,
          background: 'rgba(255,255,255,.97)',
          borderBottom: `1px solid ${BORDER}`,
          backdropFilter: 'blur(12px)',
          padding: '16px 0',
        }}
      >
        <div
          style={{
            width: 'min(920px, calc(100% - 48px))',
            margin: '0 auto',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '20px',
          }}
        >
          <Link
            to="/"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '10px',
              textDecoration: 'none',
              fontWeight: 900,
              fontSize: '20px',
              letterSpacing: '-0.8px',
              color: DARK,
            }}
          >
            <span
              style={{
                width: '37px',
                height: '37px',
                display: 'grid',
                placeItems: 'center',
                borderRadius: '10px',
                background: '#EDF5EF',
                color: GREEN,
                fontSize: '21px',
              }}
            >
              Z
            </span>
            ZENIMONIES
          </Link>

          <nav style={{ display: 'flex', gap: '20px', fontSize: '12px' }}>
            <Link
              to="/"
              style={{ textDecoration: 'none', color: '#4D5950', fontWeight: 700 }}
            >
              Home
            </Link>
            <Link
              to="/about"
              style={{ textDecoration: 'none', color: '#4D5950', fontWeight: 700 }}
            >
              About Us
            </Link>
            <Link
              to="/privacy"
              style={{ textDecoration: 'none', color: '#4D5950', fontWeight: 700 }}
            >
              Privacy
            </Link>
            <Link
              to="/login"
              style={{ textDecoration: 'none', color: GREEN, fontWeight: 700 }}
            >
              Login
            </Link>
          </nav>
        </div>
      </header>

      <main
        style={{
          width: 'min(920px, calc(100% - 48px))',
          margin: '36px auto 56px',
          background: '#ffffff',
          border: `1px solid ${BORDER}`,
          borderRadius: '14px',
          padding: '36px',
          lineHeight: 1.85,
          flex: 1,
        }}
      >
        <div
          style={{
            color: GREEN,
            fontSize: '11px',
            fontWeight: 850,
            letterSpacing: '1.5px',
            textTransform: 'uppercase',
            marginBottom: '10px',
          }}
        >
          Platform Governance
        </div>

        <h1
          style={{
            marginTop: 0,
            marginBottom: '8px',
            color: DARK,
            fontSize: '32px',
            letterSpacing: '-1px',
          }}
        >
          Terms of Service
        </h1>

        <p style={{ color: MUTED, fontSize: '13px', marginTop: 0, marginBottom: '24px' }}>
          Last Updated: December 2026 | ZENIMONIES DIGITAL SERVICES LIMITED (RC: 9974898)
        </p>

        <p style={{ color: MUTED, fontSize: '14px' }}>
          These Terms of Service govern your access to and use of the ZENIMONIES platform
          operated by <strong style={{ color: DARK }}>ZENIMONIES DIGITAL SERVICES LIMITED</strong>{' '}
          (RC: 9974898), registered at{' '}
          <strong style={{ color: DARK }}>
            No. 8, 3Brimoh Bello Street, Benin City, Edo State, Nigeria
          </strong>
          . By accessing our website or creating an account, you agree to these Terms and
          our{' '}
          <Link
            to="/privacy"
            style={{ color: GREEN, fontWeight: 700, textDecoration: 'none' }}
          >
            Privacy Policy
          </Link>
          .
        </p>

        <h2 style={{ color: DARK, fontSize: '18px', marginTop: '28px' }}>
          1. Scope of Services &amp; Regulatory Status
        </h2>
        <p style={{ color: MUTED, fontSize: '14px' }}>
          ZENIMONIES provides digital technology software, personal and business workflow
          tools, and payment initiation interfaces. ZENIMONIES DIGITAL SERVICES LIMITED
          (RC: 9974898) is a financial technology company, not a bank. Regulated payment,
          wallet, virtual account, and card services are provided in partnership with
          licensed financial institutions regulated by the Central Bank of Nigeria (CBN).
        </p>

        <h2 style={{ color: DARK, fontSize: '18px', marginTop: '28px' }}>
          2. Account Eligibility &amp; Compliance
        </h2>
        <p style={{ color: MUTED, fontSize: '14px' }}>
          You must be at least 18 years old to register. Users and corporate entities must
          provide accurate KYC/KYB verification details and comply with applicable Nigerian
          laws, including Anti-Money Laundering (AML) and Counter-Financing of Terrorism
          (CFT) requirements enforced through our licensed financial partners.
        </p>

        <h2 style={{ color: DARK, fontSize: '18px', marginTop: '28px' }}>
          3. Account Security &amp; Acceptable Use
        </h2>
        <p style={{ color: MUTED, fontSize: '14px' }}>
          You are responsible for safeguarding your login credentials, PINs, and security
          tokens. You agree not to use the platform for fraudulent transactions, unauthorized
          automated access, or any unlawful activity.
        </p>

        <h2 style={{ color: DARK, fontSize: '18px', marginTop: '28px' }}>
          4. Governing Law &amp; Contact Information
        </h2>
        <p style={{ color: MUTED, fontSize: '14px' }}>
          These Terms are governed by the laws of the Federal Republic of Nigeria.
        </p>

        <div
          style={{
            marginTop: '14px',
            padding: '20px',
            background: LIGHT,
            border: `1px solid ${BORDER}`,
            borderRadius: '12px',
            fontSize: '13px',
            lineHeight: 1.85,
            color: DARK,
          }}
        >
          <strong>ZENIMONIES DIGITAL SERVICES LIMITED (RC: 9974898)</strong>
          <br />
          General &amp; Legal Inquiries:{' '}
          <a
            href="mailto:info@zenimonies.com"
            style={{ color: GREEN, fontWeight: 700, textDecoration: 'none' }}
          >
            info@zenimonies.com
          </a>
          <br />
          Customer Support:{' '}
          <a
            href="mailto:support@zenimonies.com"
            style={{ color: GREEN, fontWeight: 700, textDecoration: 'none' }}
          >
            support@zenimonies.com
          </a>
          <br />
          Telephone:{' '}
          <a
            href="tel:+2349020258550"
            style={{ color: GREEN, fontWeight: 700, textDecoration: 'none' }}
          >
            +234 902 025 8550
          </a>
          <br />
          Registered Office: No. 8, 3Brimoh Bello Street, Benin City, Edo State, Nigeria.
        </div>
      </main>

      <PublicFooter />
    </div>
  );
};

export default TermsOfService;

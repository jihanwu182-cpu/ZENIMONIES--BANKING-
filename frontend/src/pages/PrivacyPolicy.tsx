import React from 'react';
import { Link } from 'react-router-dom';
import PublicFooter from '../components/PublicFooter.tsx';

const GREEN = '#07803F';
const DARK = '#17251C';
const MUTED = '#68736B';
const BORDER = '#E7ECE8';
const LIGHT = '#F7F9F7';

const PrivacyPolicy: React.FC = () => {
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
              to="/terms"
              style={{ textDecoration: 'none', color: '#4D5950', fontWeight: 700 }}
            >
              Terms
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
          Legal &amp; Data Protection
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
          Privacy Policy
        </h1>

        <p style={{ color: MUTED, fontSize: '13px', marginTop: 0, marginBottom: '24px' }}>
          Last Updated: December 2026 | ZENIMONIES DIGITAL SERVICES LIMITED (RC: 9974898)
        </p>

        <p style={{ color: MUTED, fontSize: '14px' }}>
          <strong style={{ color: DARK }}>ZENIMONIES DIGITAL SERVICES LIMITED</strong>{' '}
          (RC: 9974898) (&ldquo;ZENIMONIES,&rdquo; &ldquo;we,&rdquo; &ldquo;our,&rdquo; or
          &ldquo;us&rdquo;) is committed to protecting your privacy and personal data in
          compliance with the Nigeria Data Protection Act (NDPA) and applicable regulatory
          guidelines.
        </p>

        <h2 style={{ color: DARK, fontSize: '18px', marginTop: '28px' }}>
          1. Information We Collect
        </h2>
        <p style={{ color: MUTED, fontSize: '14px' }}>
          We collect personal and business identification information required for Know Your
          Customer (KYC) and Know Your Business (KYB) verification, account creation, and
          payment processing, including your full name, phone number, email address, Bank
          Verification Number (BVN) or National Identification Number (NIN), corporate CAC
          details, and transaction records.
        </p>

        <h2 style={{ color: DARK, fontSize: '18px', marginTop: '28px' }}>
          2. Banking &amp; Payment Infrastructure
        </h2>
        <p style={{ color: MUTED, fontSize: '14px' }}>
          ZENIMONIES is a financial technology company, not a bank. Payment, wallet,
          virtual account, and card services are provided in partnership with licensed
          financial institutions regulated by the Central Bank of Nigeria (CBN). We share
          verification and transaction data strictly with these regulated partners and
          competent regulatory authorities where required by law.
        </p>

        <h2 style={{ color: DARK, fontSize: '18px', marginTop: '28px' }}>
          3. Data Security &amp; Retention
        </h2>
        <p style={{ color: MUTED, fontSize: '14px' }}>
          We use industry-standard encryption and access controls to safeguard user records
          and retain information only for as long as required to deliver services and
          satisfy statutory compliance obligations in Nigeria.
        </p>

        <h2 style={{ color: DARK, fontSize: '18px', marginTop: '28px' }}>
          4. Your Rights Under the NDPA
        </h2>
        <p style={{ color: MUTED, fontSize: '14px' }}>
          Subject to applicable Nigerian law, you may request access to, correction of, or
          deletion of your personal data held by ZENIMONIES, or object to specific data
          processing activities.
        </p>

        <h2 style={{ color: DARK, fontSize: '18px', marginTop: '28px' }}>
          5. Data Protection Officer (DPO) &amp; Registered Office
        </h2>
        <div
          style={{
            marginTop: '12px',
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
          Data Protection Officer (DPO):{' '}
          <a
            href="mailto:dpo@zenimonies.com"
            style={{ color: GREEN, fontWeight: 700, textDecoration: 'none' }}
          >
            dpo@zenimonies.com
          </a>
          <br />
          General Inquiries:{' '}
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
          Registered Office: No. 8, 3Brimoh Bello Street, Benin City, Edo State, Nigeria.
        </div>
      </main>

      <PublicFooter />
    </div>
  );
};

export default PrivacyPolicy;

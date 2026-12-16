import React from 'react';
import { Link } from 'react-router-dom';
import PublicFooter from '../components/PublicFooter.tsx';

const TermsOfService: React.FC = () => {
  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#f6faf8',
        color: '#172b22',
        fontFamily:
          'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <header
        style={{
          background: '#ffffff',
          borderBottom: '1px solid #e5ebe8',
          padding: '16px 0',
        }}
      >
        <div
          style={{
            width: 'min(900px, 92%)',
            margin: '0 auto',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <Link
            to="/"
            style={{
              textDecoration: 'none',
              fontWeight: 800,
              fontSize: '18px',
              color: '#063b2d',
            }}
          >
            Zenimonies
          </Link>
          <div style={{ display: 'flex', gap: '16px', fontSize: '14px' }}>
            <Link to="/about" style={{ textDecoration: 'none', color: '#087c43', fontWeight: 600 }}>
              About
            </Link>
            <Link to="/privacy" style={{ textDecoration: 'none', color: '#087c43', fontWeight: 600 }}>
              Privacy
            </Link>
            <Link to="/login" style={{ textDecoration: 'none', color: '#087c43', fontWeight: 600 }}>
              Login
            </Link>
          </div>
        </div>
      </header>

      <main
        style={{
          width: 'min(900px, 92%)',
          margin: '32px auto 48px',
          background: '#ffffff',
          border: '1px solid #e5ebe8',
          borderRadius: '16px',
          padding: '32px',
          lineHeight: 1.7,
          flex: 1,
        }}
      >
        <h1 style={{ marginTop: 0, color: '#063b2d' }}>Terms of Service</h1>
        <p style={{ color: '#66756e', fontSize: '14px' }}>
          Last Updated: December 2026
        </p>

        <p>
          These Terms of Service govern your access to and use of the Zenimonies platform operated by{' '}
          <strong>ZENIMONIES DIGITAL SERVICES LIMITED</strong> (RC: 9974898), registered at{' '}
          <strong>[Your Street Address], Benin City, Edo State, Nigeria</strong>.
        </p>

        <h2 style={{ color: '#063b2d', fontSize: '18px' }}>1. Scope of Services</h2>
        <p>
          Zenimonies provides digital financial management software, personal and business
          workflow tools, and payment initiation interfaces. ZENIMONIES DIGITAL SERVICES LIMITED
          (RC: 9974898) is a financial technology company and not a licensed bank; all regulated
          fund custody and payment settlement are executed by Central Bank of Nigeria
          (CBN)-licensed financial partners.
        </p>

        <h2 style={{ color: '#063b2d', fontSize: '18px' }}>2. Account Eligibility &amp; Compliance</h2>
        <p>
          Users must provide accurate KYC documentation and comply with Central Bank of Nigeria
          (CBN) Anti-Money Laundering (AML) and Counter-Financing of Terrorism (CFT) regulations.
        </p>

        <h2 style={{ color: '#063b2d', fontSize: '18px' }}>3. Governing Law</h2>
        <p>
          These Terms are governed by the laws of the Federal Republic of Nigeria. For support or
          legal notices, email <strong>support@zenimonies.com</strong>.
        </p>
      </main>

      <PublicFooter />
    </div>
  );
};

export default TermsOfService;

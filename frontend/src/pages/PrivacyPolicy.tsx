import React from 'react';
import { Link } from 'react-router-dom';

const PrivacyPolicy: React.FC = () => {
  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#f6faf8',
        color: '#172b22',
        fontFamily:
          'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif',
        paddingBottom: '48px',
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
            <Link to="/terms" style={{ textDecoration: 'none', color: '#087c43', fontWeight: 600 }}>
              Terms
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
          margin: '32px auto 0',
          background: '#ffffff',
          border: '1px solid #e5ebe8',
          borderRadius: '16px',
          padding: '32px',
          lineHeight: 1.7,
        }}
      >
        <h1 style={{ marginTop: 0, color: '#063b2d' }}>Privacy Policy</h1>
        <p style={{ color: '#66756e', fontSize: '14px' }}>
          Last Updated: December 2026
        </p>

        <p>
          <strong>ZENIMONIES DIGITAL SERVICES LIMITED</strong> (RC: 9974898) (&ldquo;Zenimonies,&rdquo;
          &ldquo;we,&rdquo; &ldquo;our,&rdquo; or &ldquo;us&rdquo;) is committed to protecting your
          privacy and personal data in compliance with the Nigeria Data Protection Act (NDPA).
        </p>

        <h2 style={{ color: '#063b2d', fontSize: '18px' }}>1. Information We Collect</h2>
        <p>
          We collect personal and business identification information required for Know Your Customer
          (KYC) verification, account creation, and payment processing, including your full name,
          phone number, email address, Bank Verification Number (BVN) or National Identification
          Number (NIN), and transaction records.
        </p>

        <h2 style={{ color: '#063b2d', fontSize: '18px' }}>2. Banking &amp; Payment Partners</h2>
        <p>
          Zenimonies is a financial technology platform operated by ZENIMONIES DIGITAL SERVICES
          LIMITED (RC: 9974898). Regulated banking, wallet infrastructure, and payment settlement
          services are provided in partnership with <strong>[Partner Bank/Payment Provider Name]</strong>,
          a financial institution licensed and regulated by the Central Bank of Nigeria (CBN).
        </p>

        <h2 style={{ color: '#063b2d', fontSize: '18px' }}>3. Contact &amp; Registered Office</h2>
        <p>
          For privacy inquiries or data access requests, contact us at{' '}
          <strong>support@zenimonies.com</strong> or visit our registered office at:{' '}
          <strong>[Your Street Address], Benin City, Edo State, Nigeria</strong>.
        </p>
      </main>
    </div>
  );
};

export default PrivacyPolicy;

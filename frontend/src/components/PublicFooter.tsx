import React from 'react';
import { Link } from 'react-router-dom';

const PublicFooter: React.FC = () => {
  return (
    <footer
      style={{
        background: '#063b2d',
        color: '#e5ebe8',
        padding: '40px 0 28px',
        fontSize: '13px',
        lineHeight: 1.7,
      }}
    >
      <div style={{ width: 'min(1100px, 92%)', margin: '0 auto' }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            gap: '24px',
            paddingBottom: '24px',
            borderBottom: '1px solid rgba(255, 255, 255, 0.14)',
          }}
        >
          <div>
            <div style={{ fontSize: '18px', fontWeight: 800, color: '#ffffff' }}>
              Zenimonies
            </div>
            <p style={{ margin: '8px 0 0', maxWidth: '460px', color: '#c4d6ce' }}>
              ZENIMONIES DIGITAL SERVICES LIMITED (RC: 9974898)
              <br />
              Registered Office: [Your Street Address], Benin City, Edo State, Nigeria
              <br />
              Email: support@zenimonies.com
            </p>
          </div>

          <div style={{ display: 'flex', gap: '20px', alignItems: 'flex-start', flexWrap: 'wrap' }}>
            <Link to="/" style={{ color: '#ffffff', textDecoration: 'none' }}>
              Home
            </Link>
            <Link to="/about" style={{ color: '#ffffff', textDecoration: 'none' }}>
              About
            </Link>
            <Link to="/privacy" style={{ color: '#ffffff', textDecoration: 'none' }}>
              Privacy Policy
            </Link>
            <Link to="/terms" style={{ color: '#ffffff', textDecoration: 'none' }}>
              Terms of Service
            </Link>
          </div>
        </div>

        <p style={{ margin: '20px 0 0', fontSize: '12px', color: '#a8c2b7' }}>
          Zenimonies is a financial technology platform operated by ZENIMONIES DIGITAL SERVICES
          LIMITED (RC: 9974898). Zenimonies is a technology service provider and is not a bank.
          All regulated banking and payment processing services are facilitated through Central
          Bank of Nigeria (CBN)-licensed financial institutions and payment processors.
        </p>

        <p style={{ margin: '10px 0 0', fontSize: '12px', color: '#8ba89c' }}>
          © {new Date().getFullYear()} ZENIMONIES DIGITAL SERVICES LIMITED. All rights reserved.
        </p>
      </div>
    </footer>
  );
};

export default PublicFooter;

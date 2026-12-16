import React from 'react';
import { Link } from 'react-router-dom';

const PublicFooter: React.FC = () => {
  return (
    <footer
      style={{
        background: '#14251B',
        color: '#C1CDC4',
        padding: '40px 0 28px',
        fontSize: '12px',
        lineHeight: 1.8,
        fontFamily:
          'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif',
      }}
    >
      <div style={{ width: 'min(920px, calc(100% - 48px))', margin: '0 auto' }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            gap: '24px',
            paddingBottom: '24px',
            borderBottom: '1px solid #34483A',
          }}
        >
          <div>
            <div
              style={{
                fontSize: '19px',
                fontWeight: 900,
                letterSpacing: '-0.6px',
                color: '#ffffff',
              }}
            >
              ZENI<span style={{ color: '#73D495' }}>MONIES</span>
            </div>
            <p style={{ margin: '10px 0 0', maxWidth: '480px', color: '#C1CDC4' }}>
              <strong style={{ color: '#D5E0D8' }}>
                ZENIMONIES DIGITAL SERVICES LIMITED (RC: 9974898)
              </strong>
              <br />
              CAC Registered Address: No. 8, 3Brimoh Bello Street, Benin City, Edo State,
              Nigeria.
              <br />
              Email: info@zenimonies.com | Support: support@zenimonies.com
            </p>
          </div>

          <div
            style={{
              display: 'flex',
              gap: '20px',
              alignItems: 'flex-start',
              flexWrap: 'wrap',
              fontSize: '11px',
            }}
          >
            <Link to="/" style={{ color: '#C1CDC4', textDecoration: 'none' }}>
              Home
            </Link>
            <Link to="/about" style={{ color: '#C1CDC4', textDecoration: 'none' }}>
              About Us
            </Link>
            <Link to="/privacy" style={{ color: '#C1CDC4', textDecoration: 'none' }}>
              Privacy Policy
            </Link>
            <Link to="/terms" style={{ color: '#C1CDC4', textDecoration: 'none' }}>
              Terms of Service
            </Link>
          </div>
        </div>

        <p style={{ margin: '20px 0 0', fontSize: '11px', color: '#AAB9AE' }}>
          ZENIMONIES is a financial technology company, not a bank. Payment, wallet, and
          card services are provided in partnership with licensed financial institutions
          regulated by the Central Bank of Nigeria (CBN).
        </p>

        <p style={{ margin: '10px 0 0', fontSize: '11px', color: '#AAB9AE' }}>
          © {new Date().getFullYear()} ZENIMONIES DIGITAL SERVICES LIMITED (RC: 9974898).
          All rights reserved.
        </p>
      </div>
    </footer>
  );
};

export default PublicFooter;

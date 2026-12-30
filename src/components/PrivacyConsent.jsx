import React from 'react';

// Update this date whenever the notice text changes. It is saved with each consent.
export const PRIVACY_NOTICE_VERSION = '2026-12-29';

export default function PrivacyConsent({ checked, onChange, disabled = false }) {
  return (
    <div className="privacy-consent">
      <details className="privacy-notice">
        <summary>Read the Privacy Notice</summary>
        <div className="privacy-notice-body">
          <p><strong>What we collect:</strong> your name, email, age, sex, height, weight, activity level, health goals, dietary restrictions, medical conditions, allergies, health logs, meal plans and feedback.</p>
          <p><strong>Why:</strong> to run your account, estimate nutrition targets, check recipes against your restrictions and support this capstone study.</p>
          <p><strong>Where it goes:</strong> your account data is stored with Supabase. When AI features review or explain a meal, your age, sex, measurements, goal, restrictions, conditions and allergies are sent to an AI service without your name or email. This can happen automatically for dashboard recommendations.</p>
          <p><strong>On this device:</strong> some data is saved in your browser for offline use. Sign out on shared devices.</p>
          <p><strong>Your rights:</strong> under the Data Privacy Act of 2012 (RA 10173), you may ask to access, correct or delete your data, or withdraw consent. Edit your details in Profile, or contact the BLANE team through Feedback after signing in.</p>
          <p>BLANE gives planning information only. It does not replace advice from a doctor or dietitian.</p>
        </div>
      </details>
      <label className="privacy-consent-check">
        <input type="checkbox" checked={checked} disabled={disabled} required onChange={event => onChange(event.target.checked)} />
        <span>I am 18 or older, I have read the Privacy Notice, and I agree to the collection and use of my personal and health information.</span>
      </label>
    </div>
  );
}

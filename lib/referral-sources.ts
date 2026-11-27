// How a patient/client heard about the clinic. Must stay byte-identical to the
// backend's REFERRAL_SOURCES (views.py) — /register-patient rejects any value
// not in this list ("Choose how the patient heard about you"). Kept in one
// place so the dropdown and the backend validation never drift apart.
export const REFERRAL_SOURCES = [
  'Word of mouth',
  'Facebook',
  'Instagram',
  'TikTok',
  'Google Ads',
] as const;

export type ReferralSource = (typeof REFERRAL_SOURCES)[number];

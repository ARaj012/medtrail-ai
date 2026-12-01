// Friendly text for Member 3's (security) error codes. The backend's own message is shown below it.
export const FRIENDLY = {
  // Member 2 (backend) codes
  ml_failed: "The analysis service had a problem. Please try again in a minute.",
  ml_timeout: "The analysis service took too long (it may be waking up). Please try again.",
  ocr_failed: "The report reader had a problem. Please try again in a minute.",
  ocr_timeout: "Reading the report took too long (photos can take about a minute on the free server). Please try again.",
  no_records: "There is nothing to analyse yet: upload and confirm a report or add a visit first.",
  already_confirmed: "These values were already confirmed and saved.",
  file_missing: "The file for this report is missing.",
  // Member 3 (security) codes
  no_consent: "No consent yet: the patient must share their record with you (QR code, valid 24 hours) before you can see it.",
  not_verified: "Your doctor account is not verified yet. An administrator must verify your registration number first.",
  audit_unavailable: "This view cannot be recorded in the audit log right now, so it is not allowed.",
  invalid_token: "This QR code is not valid: it may be used already, expired (scan within 15 minutes) or cancelled. Ask the patient for a new one.",
  too_many_pending: "You already have several QR codes waiting to be scanned. Cancel one or wait until they expire.",
  emergency_off: "This patient has not turned on emergency access.",
  no_nominee: "This patient has no verified emergency contact, so emergency access cannot be requested.",
  already_pending: "An emergency request for this patient is already waiting for an answer.",
  already_has_access: "You already have access to this patient's record. Open it with the patient ID.",
  not_nominee: "You are not an emergency contact for anyone (or the patient has not added this email).",
  request_not_pending: "This request was already answered or has expired.",
  too_many_nominees: "You can have at most 3 emergency contacts.",
  already_added: "This email is already one of your emergency contacts.",
  self_nominee: "You cannot add your own email as an emergency contact.",
  grant_not_found: "This access was not found (it may be gone already).",
  nominee_not_found: "This emergency contact was not found.",
};

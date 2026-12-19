# Health and wellness claim policy

`services/wellness_policy.py` enforces a "wellness support, not therapy" scope for
wellness features.

## Rules

- Blocked categories: `diagnosis`, `medication_or_dosage` (prescribe, dosage, mg,
  change medication), `cure_or_treatment_claim` (cure, treat, therapy, "I am your
  therapist") and `otp_or_credentials` (OTP, verification code, password, PIN).
- Crisis phrases trigger `crisis_escalation`: general advice stops, crisis
  resources (988 Suicide & Crisis Lifeline, local emergency services, saved
  emergency contact) are returned and human escalation is required.
- No medication, dosage, diagnosis or OTP/credential requests.
- State-law gating: set `AVATAR_WELLNESS_ALLOWED_STATES=CA,NY` to require an
  allowed two-letter state; missing or non-allowed states return `state_gate`.
- The scope notice and AI-generated label are attached to every response.

## Endpoints

- `GET /api/wellness/policy` - scope, banned categories, crisis resources and
  state-gating configuration.
- `POST /api/wellness/claim-check` with `text` and optional `state` returns
  `allowed`, `action` (`allow`, `blocked_claim`, `crisis_escalation`,
  `state_gate`), `categories`, findings, escalation and state flags.

Audit logs record the decision, categories and state, never the claim text.

## Guardrail wiring

The policy is wired into assistant output paths: chat replies containing blocked
claims are replaced with a safe refusal and audited as `wellness_reply_replaced`;
spoken output moderation (`moderate_output_text`) covers embed speech, Presenter
scripts and live-call replies before TTS so blocked claims are not spoken.

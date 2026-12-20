# Campaign / Ad Studio

Campaign Studio (`/studios/campaign`, Work/Learning/Commerce) drafts channel copy from a short
brief using deterministic local templates.

## What works today

- Create a campaign brief: title, product/brand, audience, key message, tone (Warm, Bold,
  Playful, Premium, Plain) and channels (Social post, Email, Landing page, Short video script).
- **Edit campaign:** **Edit campaign** opens campaign title, product or brand, audience, key
  message, tone and channel checkboxes (at least one required) and saves through
  `PUT /api/campaign/projects/{id}`. Saved brief and channel changes apply to the next
  **Generate copy drafts** run; existing drafts stay until regenerated.
- **Generate copy drafts** builds one variant per selected channel from built-in templates
  (`label: Template copy draft`, `llm_used: false`) with headline, body and call-to-action.
  Every variant says it was built from built-in templates, not an LLM, and must be reviewed.
- **Copy campaign copy** copies the brief and every generated template variant (channel
  heading, headline, body, CTA) as plain text to the clipboard; the button changes to
  "Campaign copy copied".
- **Open campaign page**, **Download HTML pack**, **Download JSON** and **Download PDF pack**
  (`...?format=pdf`, multi-page Pillow pack with every variant and the "template-based drafts, not
  an LLM" notice) produce a self-contained campaign pack. No external requests.
- **Honest boundary:** no LLM copywriting, presenter ad rendering or multilingual variants yet;
  no cloud service is called.
- API: `GET /api/campaign/info`; `POST/GET /api/campaign/projects`; `GET/DELETE
  /api/campaign/projects/{id}`; `POST .../generate`; `GET .../page`; `GET
  .../export?format=html|json`. Data lives in `<AVATAR_HOME>/campaign/`.
- Tests: `backend/tests/test_campaign.py`, `web/src/views/studios/Campaign.test.tsx`.

# DukaanAI — Google Play Data Safety Form Guide (v1.1.0)

| Data Category | Collected? | Shared with 3rd Parties? | Purpose | Optional? |
|---|---|---|---|---|
| Name | Yes | No | Account management, app functionality (from Google Sign-In) | No |
| Email address | Yes | No | Account authentication (Firebase Auth), support | No |
| Phone number | Optional | No | Business profile display / WhatsApp catalogue link | Yes |
| User-entered customer records | Yes | No | CRM, enquiries & order tracking (isolated per shop) | Yes |
| Photos | Processed on-device | No | Product poster composition via Android Photo Picker | Yes |
| Audio (Voice input) | Processed via device STT | No | User-triggered voice command transcription | Yes |
| App interactions (non-PII) | Yes | No | Feature usage counts & quota enforcement | No |
| Contacts / SMS / Call Logs / Location | **No** | **No** | Not collected | N/A |

> **Note:** Update the "Purchase history" row only after Google Play Billing subscriptions are enabled on the production backend.

## Security Practices Declarations
- **Data encrypted in transit:** Yes (HTTPS enforced for all production endpoints in `network_security_config.xml`).
- **Data deletion mechanism available:** Yes — in-app deletion (**More → Settings & Privacy → Delete Account Permanently**) plus web deletion request instructions hosted at `https://dukaanai-724246615111.asia-southeast1.run.app/privacy`.
- **Independent security review:** Not completed yet (do not declare until an independent audit is performed).

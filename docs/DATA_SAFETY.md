# DukaanAI — Google Play Data Safety Form Guide

| Data Category | Collected? | Shared? | Purpose | Optional? |
|---|---|---|---|---|
| Name | Yes | No | App functionality, account management | No |
| Email address | Yes | No | Account authentication, support | No |
| Phone number | Optional | No | Business profile display / WhatsApp share | Yes |
| User-entered customer records | Yes | No | CRM & order tracking (stored for user) | Yes |
| Photos | Yes | No | Product images & posters (Photo Picker) | Yes |
| Audio (Voice input) | Processed on-device / transcript sent | No | Voice command transcription | Yes |
| App interactions (non-PII) | Yes | No | Feature analytics & quota enforcement | No |
| Purchase history (tokens) | Yes | No | Subscription verification via Google Play | Yes |
| Contacts / SMS / Call Logs / Location | **No** | **No** | Not collected | N/A |

## Security Practices Declarations
- **Data encrypted in transit:** Yes (HTTPS enforced by `network_security_config.xml`).
- **Data deletion mechanism available:** Yes — in-app deletion (`Settings & Privacy → Delete Account Permanently`) plus web deletion instructions URL hosted at `/privacy`.
- **Independent security review:** Not yet completed (update only after third-party audit).

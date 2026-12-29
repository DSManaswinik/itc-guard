# ITC Guard

**Checks whether a business can really claim the GST credit on an invoice.**

A genuine GST invoice can still be ineligible for Input Tax Credit (ITC). ITC Guard reads an invoice photo or PDF, runs rule checks in code, asks Gemini to judge Section 17(5) eligibility, and gives two separate answers:

- **IMS action:** Accept, Reject or Pending
- **Credit claimable:** Yes, No, Partial or Ask your CA

Built for the Gemini 4 Sprints, Hyderabad Edition.

![Architecture](docs/architecture.png)

## How it works

1. `POST /api/extract`: Gemini reads the invoice and returns schema-checked JSON.
2. `src/lib/gstRules.ts`: code checks GSTIN format and checksum, tax type against place of supply, invoice arithmetic, the 180-day payment rule and document quality.
3. `POST /api/judge`: Gemini judges each line using the business type and purpose.
4. `src/lib/safetyChecks.ts`: checks for prompt injection, invalid output and unapproved clauses. Uncertain results become "Ask your CA".

Both AI steps use `gemini-helium` through the Google GenAI SDK.

## Run it locally

You need Node.js 22 or later and a Gemini API key from [Google AI Studio](https://aistudio.google.com/).

```bash
npm install
cp .env.example .env
```

Set `GEMINI_API_KEY` in `.env`, then run:

```bash
npm run dev
```

Open http://localhost:3000.

For a production build on macOS or Linux:

```bash
npm run build
npm start
```

| Variable | Required | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | Yes | Server-side Gemini calls |
| `PORT` | No | Defaults to 3000. Cloud Run sets it. |

Never commit `.env`.

## Try it

Tap a DEMO bill on the home screen. All four are fictional.

| Sample | IMS action | Claimable |
|---|---|---|
| Diwali team lunch | Accept | No |
| Cropped renovation bill | Pending | Ask your CA |
| Cancelled supplier GSTIN | Reject | No |
| Clean raw materials | Accept | Yes |

AI wording and confidence can vary slightly between runs.

## Stack

React 19, TypeScript, Tailwind CSS, Vite, Express, Google GenAI SDK, Cloud Run.

## Limitations

- GSTIN status lookup uses demo data, not the live GST portal.
- Accuracy has not been measured on a large set of real invoices.
- Advisory only. ITC Guard never acts on the GST portal. Confirm with your Chartered Accountant.

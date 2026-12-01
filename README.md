# ChatGenius by McOwino — Vercel + Apps Script package

This package separates the public website from protected backend operations:

- **Vercel** hosts the frontend and `/api/*` serverless gateway.
- **Google Apps Script** owns the Google Sheets data layer and OpenAI call.
- **Google Sheets** stores businesses, users, knowledge, tickets, conversations, messages and audit events.
- The browser calls only the same-origin Vercel endpoint (`/api/gateway`). The Apps Script deployment URL and shared gateway secret are not embedded in frontend files.

## Important scope notice

This is a functional MVP foundation, not a production-certified multi-tenant SaaS. The current package includes account registration/login, a workspace dashboard, knowledge entries, AI test chat, a basic website widget and ticket listing/creation backend. It does **not** yet include complete human-agent inbox assignment/reply/push updates, subscription checkout, IntaSend webhook verification, subscription enforcement, email verification/password reset, advanced rate limiting, or a full security audit. Do not accept customer payments until the IntaSend flow and webhook verification are implemented and tested against current IntaSend documentation.

## 1. Create the Google Sheet database

1. Open `script.google.com` and create a new Apps Script project.
2. Replace the default code with `backend/Code.gs`.
3. In **Project Settings → Script Properties**, add:
   - `GATEWAY_SHARED_SECRET` = a long random secret (at least 32 random bytes; keep private).
   - `OPENAI_API_KEY` = your server-side OpenAI API key.
   - `OPENAI_MODEL` = `gpt-4.1-mini` (or a model available to your API account).
4. Run `setup()` once from the Apps Script editor and authorize it. It creates the spreadsheet and stores `SPREADSHEET_ID` automatically.
5. Deploy → New deployment → Web app. Execute as **Me**. Set access to **Anyone** so Vercel can reach the web app. The signed gateway envelope is required by the code. Copy the `/exec` URL.

### Apps Script gateway signing note

The Vercel gateway signs each request with HMAC-SHA256 and includes a timestamp/signature envelope in the JSON body. Apps Script verifies the signature and rejects requests outside the five-minute timestamp window. Do not remove this check or expose the shared secret.

## 2. Configure Vercel

Import this folder/repository into Vercel. Add these Environment Variables under Project → Settings → Environment Variables:

- `APPS_SCRIPT_URL` = your Apps Script `/exec` URL.
- `APPS_SCRIPT_SHARED_SECRET` = exactly the same secret as `GATEWAY_SHARED_SECRET` in Apps Script.

Deploy Vercel. Check `https://YOUR-PROJECT.vercel.app/api/health` and confirm `configured: true`.

## 3. Test the app

1. Open your Vercel URL.
2. Create a business workspace using a password of at least 10 characters.
3. Add a knowledge article.
4. Open AI Assistant and test a question.
5. Install the widget using the code shown in the Website Widget page.
6. The widget sends messages to the Vercel gateway; Apps Script writes conversation/message records to Sheets.

## 4. Embed the widget

```html
<script src="https://YOUR-PROJECT.vercel.app/widget.js"
        data-business="YOUR_BUSINESS_ID"
        data-api="https://YOUR-PROJECT.vercel.app/api/gateway"></script>
```

Use the actual business ID returned after registration. The widget is served from Vercel and does not expose your Apps Script URL or any secret.

## 5. Security checklist before production

- Use unique, randomly generated secrets; never commit them to GitHub.
- Restrict Vercel environment variables to Production/Preview as appropriate.
- Rotate the gateway secret if it is exposed.
- Add rate limiting and abuse controls to the Vercel API before public launch.
- Implement stronger password hashing (e.g. Argon2id/bcrypt in a dedicated auth service); the current Apps Script SHA-256 example is an MVP only.
- Move sessions from Apps Script cache to a durable, revocable session store and add logout/session revocation.
- Add email verification, password reset, CSRF/origin protections for browser-authenticated operations, and audit monitoring.
- Validate widget origins against each business's registered domain.
- Add pagination and locking/transaction controls; Google Sheets is not a high-concurrency production database.
- Implement human-agent assignment and real-time message polling/websocket delivery.
- Implement IntaSend checkout creation server-side, verify callbacks/webhooks using the current official IntaSend signature/authentication method, make webhook processing idempotent, and only then activate paid subscriptions.

## API actions included

`auth.register`, `auth.login`, `dashboard.get`, `knowledge.list`, `knowledge.add`, `tickets.list`, `tickets.create`, `assistant.chat`, `widget.chat`.

The API gateway accepts POST requests only. Do not call Apps Script directly from browser code.

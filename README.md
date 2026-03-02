# Bitespeed Identity Reconciliation Service

A backend web service that identifies and keeps track of a customer's identity across multiple purchases.

## Live Endpoint

```
https://<your-render-app>.onrender.com/identify
```

> Replace with your actual Render URL after deployment.

## Problem Statement

FluxKart.com uses Bitespeed for personalised customer experiences. Customers like Doc Brown make purchases using different email addresses and phone numbers. This service links all those different contact details back to the same person.

## Tech Stack

- **Runtime:** Node.js (TypeScript)
- **Framework:** Express.js
- **ORM:** Prisma
- **Database:** PostgreSQL
- **Hosting:** Render.com

## API

### `POST /identify`

Identifies and consolidates contact information.

**Request Body:**
```json
{
  "email": "user@example.com",
  "phoneNumber": "1234567890"
}
```
Both fields are optional, but at least one must be provided.

**Response:**
```json
{
  "contact": {
    "primaryContatctId": 1,
    "emails": ["user@example.com"],
    "phoneNumbers": ["1234567890"],
    "secondaryContactIds": []
  }
}
```

### `GET /`

Health check endpoint.

## Identity Reconciliation Logic

1. **No existing contact** → Creates a new `primary` contact.
2. **Matching contact(s) found** → Links all related contacts under the oldest one as `primary`.
3. **Merging two separate clusters** → When a request has info from two different clusters, they are merged: the older primary stays primary, the newer one becomes `secondary`.
4. **New information** → If the request introduces a new email or phone not seen before (but shares one field with an existing contact), a new `secondary` contact is created.

## Local Development

### Prerequisites

- Node.js 18+
- PostgreSQL database

### Setup

1. Clone the repository:
   ```bash
   git clone <repo-url>
   cd bitespeed-identity
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Configure environment variables:
   ```bash
   cp .env.example .env
   # Edit .env with your DATABASE_URL
   ```

4. Push the database schema:
   ```bash
   npx prisma db push
   ```

5. Start the development server:
   ```bash
   npm run dev
   ```

The server will start on `http://localhost:3000`.

## Deployment on Render.com

1. Create a new **Web Service** on [Render](https://render.com).
2. Connect your GitHub repository.
3. Set the following:
   - **Build Command:** `npm install && npx prisma generate && npm run build`
   - **Start Command:** `npx prisma db push && npm start`
4. Add environment variables:
   - `DATABASE_URL` — Your PostgreSQL connection string (use Render's managed PostgreSQL or any provider)
   - `NODE_ENV` — `production`
5. Create a **PostgreSQL** database on Render and link it by copying the Internal Database URL to `DATABASE_URL`.

## Example Requests

### Create a new contact
```bash
curl -X POST https://<your-app>.onrender.com/identify \
  -H "Content-Type: application/json" \
  -d '{"email": "doc@hillvalley.edu", "phoneNumber": "8888880"}'
```

### Link by phone number only
```bash
curl -X POST https://<your-app>.onrender.com/identify \
  -H "Content-Type: application/json" \
  -d '{"phoneNumber": "8888880"}'
```

### Merge two contacts
```bash
curl -X POST https://<your-app>.onrender.com/identify \
  -H "Content-Type: application/json" \
  -d '{"email": "doc@hillvalley.edu", "phoneNumber": "1234567890"}'
```

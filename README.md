# Webhook Gateway Service

## Overview
The Webhook Gateway Service is a dedicated gateway for handling payment webhooks and IPNs (Instant Payment Notifications) from external payment providers. It acts as a secure entry point for payment callbacks, separating these critical notifications from the main API gateway to ensure reliability even when the main API gateway is under heavy load.

## Features
- Dedicated endpoints for Stripe, OnePay, VNPay, and other payment providers
- Secure forwarding of webhook data to the payment service
- Isolated from the main API gateway for improved reliability
- Simple and lightweight design focused on high availability

## Architecture

```
External Payment Provider → Webhook Gateway → Payment Service
```

The webhook gateway receives callbacks from payment providers and forwards them to the internal payment service, which processes the payment status updates.

## Configuration

The service requires the following environment variables:

- `WEBHOOK_PORT`: Port to run the webhook gateway on (default: 3004)
- `PAYMENT_SERVICE_URL`: URL of the payment service (default: http://localhost:3003)

## Endpoints

- `/webhooks/stripe`: Stripe webhook endpoint
- `/webhooks/onepay`: OnePay webhook endpoint
- `/webhooks/vnpay`: VNPay webhook endpoint
- `/webhooks/:gateway`: Generic webhook endpoint for other payment gateways

## Running the service

```bash
# Development
npm run start:dev

# Production
npm run build
npm run start:prod
```

## Security Considerations

In production, it's recommended to:

1. Set up IP whitelisting for payment provider servers
2. Configure proper signature verification for each payment provider
3. Use HTTPS with valid SSL certificates
4. Set up rate limiting to prevent abuse

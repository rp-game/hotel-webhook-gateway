import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface WebhookUrlConfig {
  tenantId: string;
  hotelId: string;
  gateway: 'stripe' | 'vnpay' | 'onepay' | 'momo';
  baseUrl?: string;
}

export interface WebhookUrlResponse {
  webhookUrl: string;
  ipnUrl?: string;
  gatewaySpecificUrls: Record<string, string>;
}

@Injectable()
export class WebhookUrlService {
  private readonly logger = new Logger(WebhookUrlService.name);
  private readonly webhookBaseUrl: string;

  constructor(private readonly configService: ConfigService) {
    this.webhookBaseUrl = this.configService.get<string>(
      'WEBHOOK_BASE_URL', 
      'https://webhooks.sazihotel.com'
    );
  }

  /**
   * Generate webhook URLs for a specific tenant/hotel/gateway combination
   */
  generateWebhookUrls(config: WebhookUrlConfig): WebhookUrlResponse {
    const { tenantId, hotelId, gateway, baseUrl } = config;
    const effectiveBaseUrl = baseUrl || this.webhookBaseUrl;

    // Multi-level webhook URLs
    const webhookUrl = `${effectiveBaseUrl}/webhooks/${gateway}/${tenantId}/${hotelId}`;
    const ipnUrl = `${effectiveBaseUrl}/webhooks/${gateway}/${tenantId}/${hotelId}/ipn`;

    // Legacy URLs for backward compatibility
    const legacyWebhookUrl = `${effectiveBaseUrl}/webhooks/${gateway}?tenantId=${tenantId}&hotelId=${hotelId}`;
    const legacyIpnUrl = `${effectiveBaseUrl}/webhooks/${gateway}/ipn?tenantId=${tenantId}&hotelId=${hotelId}`;

    const gatewaySpecificUrls: Record<string, string> = {
      webhook: webhookUrl,
      ipn: ipnUrl,
      legacy_webhook: legacyWebhookUrl,
      legacy_ipn: legacyIpnUrl,
    };

    // Add gateway-specific URL patterns
    switch (gateway) {
      case 'stripe':
        // Stripe uses webhook endpoints for all events
        gatewaySpecificUrls.stripe_webhook = webhookUrl;
        break;

      case 'vnpay':
        // VNPay uses both return URL and IPN URL
        gatewaySpecificUrls.vnpay_return_url = `${effectiveBaseUrl}/return/vnpay/${tenantId}/${hotelId}`;
        gatewaySpecificUrls.vnpay_ipn_url = ipnUrl;
        break;

      case 'onepay':
        // OnePay uses return URL and IPN URL
        gatewaySpecificUrls.onepay_return_url = `${effectiveBaseUrl}/return/onepay/${tenantId}/${hotelId}`;
        gatewaySpecificUrls.onepay_ipn_url = ipnUrl;
        break;

      case 'momo':
        // MoMo uses both return URL and notify URL
        gatewaySpecificUrls.momo_return_url = `${effectiveBaseUrl}/return/momo/${tenantId}/${hotelId}`;
        gatewaySpecificUrls.momo_notify_url = ipnUrl;
        break;
    }

    this.logger.log(`Generated webhook URLs for ${gateway}`, {
      tenantId,
      hotelId,
      webhookUrl,
      ipnUrl
    });

    return {
      webhookUrl,
      ipnUrl,
      gatewaySpecificUrls,
    };
  }

  /**
   * Generate webhook URLs for all supported gateways
   */
  generateAllWebhookUrls(tenantId: string, hotelId: string, baseUrl?: string): Record<string, WebhookUrlResponse> {
    const gateways: Array<WebhookUrlConfig['gateway']> = ['stripe', 'vnpay', 'onepay', 'momo'];
    
    const allUrls: Record<string, WebhookUrlResponse> = {};

    for (const gateway of gateways) {
      allUrls[gateway] = this.generateWebhookUrls({
        tenantId,
        hotelId,
        gateway,
        baseUrl,
      });
    }

    this.logger.log(`Generated webhook URLs for all gateways`, {
      tenantId,
      hotelId,
      gateways: gateways.length
    });

    return allUrls;
  }

  /**
   * Parse webhook URL to extract tenant and hotel IDs
   */
  parseWebhookUrl(webhookUrl: string): { tenantId?: string; hotelId?: string; gateway?: string } | null {
    try {
      const url = new URL(webhookUrl);
      const pathParts = url.pathname.split('/').filter(Boolean);

      // Check for multi-level pattern: /webhooks/{gateway}/{tenantId}/{hotelId}
      if (pathParts.length >= 4 && pathParts[0] === 'webhooks') {
        return {
          gateway: pathParts[1],
          tenantId: pathParts[2],
          hotelId: pathParts[3],
        };
      }

      // Check for legacy pattern with query parameters
      if (pathParts.length >= 2 && pathParts[0] === 'webhooks') {
        const tenantId = url.searchParams.get('tenantId');
        const hotelId = url.searchParams.get('hotelId');
        
        if (tenantId && hotelId) {
          return {
            gateway: pathParts[1],
            tenantId,
            hotelId,
          };
        }
      }

      return null;
    } catch (error) {
      this.logger.error(`Error parsing webhook URL: ${error.message}`, { webhookUrl });
      return null;
    }
  }

  /**
   * Validate webhook URL format
   */
  validateWebhookUrl(webhookUrl: string): { isValid: boolean; reason?: string } {
    try {
      const url = new URL(webhookUrl);
      
      // Check if it's HTTPS (required for production)
      if (url.protocol !== 'https:' && process.env.NODE_ENV === 'production') {
        return {
          isValid: false,
          reason: 'Webhook URL must use HTTPS in production environment'
        };
      }

      // Check if URL can be parsed
      const parsed = this.parseWebhookUrl(webhookUrl);
      if (!parsed) {
        return {
          isValid: false,
          reason: 'Webhook URL does not match expected format'
        };
      }

      // Validate UUID format for tenant and hotel IDs
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      
      if (parsed.tenantId && !uuidRegex.test(parsed.tenantId)) {
        return {
          isValid: false,
          reason: 'Invalid tenantId format in webhook URL'
        };
      }

      if (parsed.hotelId && !uuidRegex.test(parsed.hotelId)) {
        return {
          isValid: false,
          reason: 'Invalid hotelId format in webhook URL'
        };
      }

      return { isValid: true };
    } catch (error) {
      return {
        isValid: false,
        reason: `Invalid URL format: ${error.message}`
      };
    }
  }

  /**
   * Get webhook configuration instructions for payment gateways
   */
  getWebhookConfigInstructions(gateway: string, webhookUrls: WebhookUrlResponse): Record<string, any> {
    const instructions: Record<string, any> = {
      gateway,
      primaryWebhookUrl: webhookUrls.webhookUrl,
      ipnUrl: webhookUrls.ipnUrl,
    };

    switch (gateway) {
      case 'stripe':
        instructions.configuration = {
          webhookEndpoint: webhookUrls.webhookUrl,
          events: [
            'payment_intent.succeeded',
            'payment_intent.payment_failed',
            'charge.refunded',
            'invoice.payment_succeeded',
            'invoice.payment_failed',
          ],
          description: 'Configure this URL in your Stripe dashboard webhook settings'
        };
        break;

      case 'vnpay':
        instructions.configuration = {
          returnUrl: webhookUrls.gatewaySpecificUrls.vnpay_return_url,
          ipnUrl: webhookUrls.gatewaySpecificUrls.vnpay_ipn_url,
          description: 'Use returnUrl for customer redirects and ipnUrl for server notifications'
        };
        break;

      case 'onepay':
        instructions.configuration = {
          returnUrl: webhookUrls.gatewaySpecificUrls.onepay_return_url,
          ipnUrl: webhookUrls.gatewaySpecificUrls.onepay_ipn_url,
          description: 'Configure both return URL and IPN URL in OnePay merchant settings'
        };
        break;

      case 'momo':
        instructions.configuration = {
          returnUrl: webhookUrls.gatewaySpecificUrls.momo_return_url,
          notifyUrl: webhookUrls.gatewaySpecificUrls.momo_notify_url,
          description: 'Use returnUrl for customer redirects and notifyUrl for payment notifications'
        };
        break;

      default:
        instructions.configuration = {
          webhookUrl: webhookUrls.webhookUrl,
          description: 'Generic webhook configuration'
        };
    }

    return instructions;
  }
}
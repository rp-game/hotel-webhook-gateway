import { Body, Controller, Post, Param, Logger, Headers } from '@nestjs/common';
import { WebhookService } from './webhook.service';

@Controller('webhooks')
export class WebhookController {
  private readonly logger = new Logger(WebhookController.name);

  constructor(private readonly webhookService: WebhookService) {}

  @Post('stripe')
  async handleStripeWebhook(
    @Headers('stripe-signature') signature: string,
    @Body() webhookData: any,
  ) {
    this.logger.log('Received Stripe webhook');
    return this.webhookService.forwardWebhook('stripe', webhookData, { signature });
  }

  @Post('onepay')
  async handleOnePayWebhook(
    @Body() webhookData: any,
  ) {
    this.logger.log('Received OnePay webhook');
    return this.webhookService.forwardWebhook('onepay', webhookData);
  }

  @Post('vnpay')
  async handleVNPayWebhook(
    @Body() webhookData: any,
  ) {
    this.logger.log('Received VNPay webhook');
    return this.webhookService.forwardWebhook('vnpay', webhookData);
  }

  @Post(':gateway')
  async handleGenericWebhook(
    @Param('gateway') gateway: string,
    @Body() webhookData: any,
  ) {
    this.logger.log(`Received webhook from ${gateway}`);
    return this.webhookService.forwardWebhook(gateway, webhookData);
  }
}

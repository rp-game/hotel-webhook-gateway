import { Body, Controller, Post, Get, Param, Logger, Headers, Query, HttpStatus, HttpCode, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiParam, ApiQuery, ApiBody } from '@nestjs/swagger';
import { WebhookService } from './webhook.service';
import { WebhookUrlService } from './webhook-url.service';
import { Request } from 'express';

@ApiTags('Payment Webhooks')
@Controller('webhooks')
export class WebhookController {
  private readonly logger = new Logger(WebhookController.name);

  constructor(
    private readonly webhookService: WebhookService,
    private readonly webhookUrlService: WebhookUrlService,
  ) {}

  @Post('stripe/:tenantId/:hotelId')
  @ApiOperation({ summary: 'Handle Stripe webhook/IPN with multi-level tenant/hotel context' })
  @ApiParam({ name: 'tenantId', description: 'Tenant ID for multi-tenancy support' })
  @ApiParam({ name: 'hotelId', description: 'Hotel ID for multi-hotel support' })
  @ApiResponse({ status: 200, description: 'Webhook processed successfully' })
  @ApiResponse({ status: 400, description: 'Invalid webhook data' })
  @ApiResponse({ status: 403, description: 'Webhook signature verification failed' })
  @HttpCode(HttpStatus.OK)
  async handleStripeWebhookMultiLevel(
    @Param('tenantId') tenantId: string,
    @Param('hotelId') hotelId: string,
    @Headers('stripe-signature') signature: string,
    @Body() webhookData: any,
    @Req() req: Request,
  ) {
    this.logger.log('Received Stripe multi-level webhook', { 
      eventType: webhookData?.type,
      eventId: webhookData?.id,
      tenantId,
      hotelId,
      ip: req.ip 
    });
    
    return this.webhookService.processStripeWebhook(webhookData, { signature, tenantId, hotelId });
  }

  @Post('stripe')
  @ApiOperation({ 
    summary: 'Handle Stripe webhook/IPN (legacy endpoint)', 
    deprecated: true,
    description: 'This endpoint is deprecated. Use the multi-level endpoint with tenantId and hotelId parameters instead.'
  })
  @ApiResponse({ status: 200, description: 'Webhook processed successfully' })
  @ApiResponse({ status: 400, description: 'Invalid webhook data' })
  @HttpCode(HttpStatus.OK)
  async handleStripeWebhook(
    @Headers('stripe-signature') signature: string,
    @Body() webhookData: any,
    @Req() req: Request,
  ) {
    this.logger.warn('Received Stripe legacy webhook - consider migrating to multi-level endpoint', { 
      eventType: webhookData?.type,
      eventId: webhookData?.id,
      ip: req.ip 
    });
    
    return this.webhookService.processStripeWebhook(webhookData, { signature });
  }

  @Post('onepay/:tenantId/:hotelId')
  @Post('onepay/:tenantId/:hotelId/ipn')
  @ApiOperation({ summary: 'Handle OnePay webhook/IPN with multi-level tenant/hotel context' })
  @ApiParam({ name: 'tenantId', description: 'Tenant ID for multi-tenancy support' })
  @ApiParam({ name: 'hotelId', description: 'Hotel ID for multi-hotel support' })
  @ApiResponse({ status: 200, description: 'Webhook processed successfully' })
  @ApiResponse({ status: 400, description: 'Invalid webhook data' })
  @ApiResponse({ status: 403, description: 'Invalid webhook signature' })
  @HttpCode(HttpStatus.OK)
  async handleOnePayWebhookMultiLevel(
    @Param('tenantId') tenantId: string,
    @Param('hotelId') hotelId: string,
    @Body() webhookData: any,
    @Req() req: Request,
  ) {
    this.logger.log('Received OnePay multi-level webhook/IPN', { 
      transactionId: webhookData?.vpc_MerchTxnRef,
      responseCode: webhookData?.vpc_TxnResponseCode,
      amount: webhookData?.vpc_Amount,
      tenantId,
      hotelId,
      ip: req.ip
    });
    
    return this.webhookService.processOnePayWebhook(webhookData, tenantId, hotelId);
  }

  @Post('onepay')
  @Post('onepay/ipn')
  @ApiOperation({ 
    summary: 'Handle OnePay webhook/IPN (legacy endpoint)', 
    deprecated: true,
    description: 'This endpoint is deprecated. Use the multi-level endpoint with tenantId and hotelId parameters instead.'
  })
  @ApiQuery({ name: 'tenantId', required: false, description: 'Tenant ID for verification' })
  @ApiQuery({ name: 'hotelId', required: false, description: 'Hotel ID for verification' })
  @ApiResponse({ status: 200, description: 'Webhook processed successfully' })
  @ApiResponse({ status: 400, description: 'Invalid webhook signature' })
  @HttpCode(HttpStatus.OK)
  async handleOnePayWebhook(
    @Body() webhookData: any,
    @Req() req: Request,
    @Query('tenantId') tenantId?: string,
    @Query('hotelId') hotelId?: string,
  ) {
    this.logger.warn('Received OnePay legacy webhook/IPN - consider migrating to multi-level endpoint', { 
      transactionId: webhookData?.vpc_MerchTxnRef,
      responseCode: webhookData?.vpc_TxnResponseCode,
      amount: webhookData?.vpc_Amount,
      ip: req.ip,
      tenantId,
      hotelId 
    });
    
    return this.webhookService.processOnePayWebhook(webhookData, tenantId, hotelId);
  }

  @Post('vnpay/:tenantId/:hotelId')
  @Post('vnpay/:tenantId/:hotelId/ipn')
  @ApiOperation({ summary: 'Handle VNPay webhook/IPN with multi-level tenant/hotel context' })
  @ApiParam({ name: 'tenantId', description: 'Tenant ID for multi-tenancy support' })
  @ApiParam({ name: 'hotelId', description: 'Hotel ID for multi-hotel support' })
  @ApiResponse({ status: 200, description: 'Webhook processed successfully' })
  @ApiResponse({ status: 400, description: 'Invalid webhook data' })
  @ApiResponse({ status: 403, description: 'Invalid webhook signature' })
  @HttpCode(HttpStatus.OK)
  async handleVNPayWebhookMultiLevel(
    @Param('tenantId') tenantId: string,
    @Param('hotelId') hotelId: string,
    @Body() webhookData: any,
    @Req() req: Request,
  ) {
    this.logger.log('Received VNPay multi-level webhook/IPN', { 
      transactionId: webhookData?.vnp_TxnRef,
      responseCode: webhookData?.vnp_ResponseCode,
      amount: webhookData?.vnp_Amount,
      bankCode: webhookData?.vnp_BankCode,
      tenantId,
      hotelId,
      ip: req.ip
    });
    
    return this.webhookService.processVNPayWebhook(webhookData, tenantId, hotelId);
  }

  @Post('vnpay')
  @Post('vnpay/ipn')
  @ApiOperation({ 
    summary: 'Handle VNPay webhook/IPN (legacy endpoint)', 
    deprecated: true,
    description: 'This endpoint is deprecated. Use the multi-level endpoint with tenantId and hotelId parameters instead.'
  })
  @ApiQuery({ name: 'tenantId', required: false, description: 'Tenant ID for verification' })
  @ApiQuery({ name: 'hotelId', required: false, description: 'Hotel ID for verification' })
  @ApiResponse({ status: 200, description: 'Webhook processed successfully' })
  @ApiResponse({ status: 400, description: 'Invalid webhook signature' })
  @HttpCode(HttpStatus.OK)
  async handleVNPayWebhook(
    @Body() webhookData: any,
    @Req() req: Request,
    @Query('tenantId') tenantId?: string,
    @Query('hotelId') hotelId?: string,
  ) {
    this.logger.warn('Received VNPay legacy webhook/IPN - consider migrating to multi-level endpoint', { 
      transactionId: webhookData?.vnp_TxnRef,
      responseCode: webhookData?.vnp_ResponseCode,
      amount: webhookData?.vnp_Amount,
      bankCode: webhookData?.vnp_BankCode,
      ip: req.ip,
      tenantId,
      hotelId 
    });
    
    return this.webhookService.processVNPayWebhook(webhookData, tenantId, hotelId);
  }

  @Post('momo/:tenantId/:hotelId')
  @Post('momo/:tenantId/:hotelId/ipn')
  @ApiOperation({ summary: 'Handle MoMo webhook/IPN with multi-level tenant/hotel context' })
  @ApiParam({ name: 'tenantId', description: 'Tenant ID for multi-tenancy support' })
  @ApiParam({ name: 'hotelId', description: 'Hotel ID for multi-hotel support' })
  @ApiResponse({ status: 200, description: 'Webhook processed successfully' })
  @ApiResponse({ status: 400, description: 'Invalid webhook data' })
  @ApiResponse({ status: 403, description: 'Invalid webhook signature' })
  @HttpCode(HttpStatus.OK)
  async handleMoMoWebhookMultiLevel(
    @Param('tenantId') tenantId: string,
    @Param('hotelId') hotelId: string,
    @Body() webhookData: any,
    @Req() req: Request,
  ) {
    this.logger.log('Received MoMo multi-level webhook/IPN', { 
      transactionId: webhookData?.orderId,
      resultCode: webhookData?.resultCode,
      amount: webhookData?.amount,
      tenantId,
      hotelId,
      ip: req.ip
    });
    
    return this.webhookService.processMoMoWebhook(webhookData, tenantId, hotelId);
  }

  @Post('momo')
  @Post('momo/ipn')
  @ApiOperation({ 
    summary: 'Handle MoMo webhook/IPN (legacy endpoint)', 
    deprecated: true,
    description: 'This endpoint is deprecated. Use the multi-level endpoint with tenantId and hotelId parameters instead.'
  })
  @ApiResponse({ status: 200, description: 'Webhook processed successfully' })
  @HttpCode(HttpStatus.OK)
  async handleMoMoWebhook(
    @Body() webhookData: any,
    @Req() req: Request,
    @Query('tenantId') tenantId?: string,
    @Query('hotelId') hotelId?: string,
  ) {
    this.logger.warn('Received MoMo legacy webhook/IPN - consider migrating to multi-level endpoint', { 
      transactionId: webhookData?.orderId,
      resultCode: webhookData?.resultCode,
      amount: webhookData?.amount,
      ip: req.ip,
      tenantId,
      hotelId 
    });
    
    return this.webhookService.processMoMoWebhook(webhookData, tenantId, hotelId);
  }

  @Post(':gateway')
  @ApiOperation({ summary: 'Handle generic payment gateway webhook' })
  @ApiParam({ name: 'gateway', description: 'Payment gateway identifier' })
  @ApiResponse({ status: 200, description: 'Webhook processed successfully' })
  @HttpCode(HttpStatus.OK)
  async handleGenericWebhook(
    @Param('gateway') gateway: string,
    @Body() webhookData: any,
    @Req() req: Request,
  ) {
    this.logger.log(`Received webhook from ${gateway}`, { 
      gateway,
      dataKeys: Object.keys(webhookData),
      ip: req.ip 
    });
    
    return this.webhookService.forwardWebhook(gateway, webhookData);
  }

  // Webhook URL Management Endpoints

  @Get('urls/:tenantId/:hotelId')
  @ApiOperation({ summary: 'Get webhook URLs for a specific tenant and hotel' })
  @ApiParam({ name: 'tenantId', description: 'Tenant ID' })
  @ApiParam({ name: 'hotelId', description: 'Hotel ID' })
  @ApiQuery({ name: 'gateway', required: false, description: 'Specific gateway (stripe, vnpay, onepay, momo)' })
  @ApiQuery({ name: 'baseUrl', required: false, description: 'Custom base URL for webhook endpoints' })
  @ApiResponse({ status: 200, description: 'Webhook URLs generated successfully' })
  @HttpCode(HttpStatus.OK)
  async getWebhookUrls(
    @Param('tenantId') tenantId: string,
    @Param('hotelId') hotelId: string,
    @Query('gateway') gateway?: string,
    @Query('baseUrl') baseUrl?: string,
  ) {
    if (gateway) {
      // Return URLs for specific gateway
      return this.webhookUrlService.generateWebhookUrls({
        tenantId,
        hotelId,
        gateway: gateway as any,
        baseUrl,
      });
    } else {
      // Return URLs for all gateways
      return this.webhookUrlService.generateAllWebhookUrls(tenantId, hotelId, baseUrl);
    }
  }

  @Get('urls/:tenantId/:hotelId/:gateway/config')
  @ApiOperation({ summary: 'Get webhook configuration instructions for a specific gateway' })
  @ApiParam({ name: 'tenantId', description: 'Tenant ID' })
  @ApiParam({ name: 'hotelId', description: 'Hotel ID' })
  @ApiParam({ name: 'gateway', description: 'Payment gateway (stripe, vnpay, onepay, momo)' })
  @ApiQuery({ name: 'baseUrl', required: false, description: 'Custom base URL for webhook endpoints' })
  @ApiResponse({ status: 200, description: 'Webhook configuration instructions' })
  @HttpCode(HttpStatus.OK)
  async getWebhookConfig(
    @Param('tenantId') tenantId: string,
    @Param('hotelId') hotelId: string,
    @Param('gateway') gateway: string,
    @Query('baseUrl') baseUrl?: string,
  ) {
    const webhookUrls = this.webhookUrlService.generateWebhookUrls({
      tenantId,
      hotelId,
      gateway: gateway as any,
      baseUrl,
    });

    return this.webhookUrlService.getWebhookConfigInstructions(gateway, webhookUrls);
  }

  @Post('urls/validate')
  @ApiOperation({ summary: 'Validate webhook URL format and structure' })
  @ApiBody({ 
    schema: { 
      type: 'object', 
      properties: { 
        webhookUrl: { type: 'string', description: 'Webhook URL to validate' } 
      },
      required: ['webhookUrl']
    } 
  })
  @ApiResponse({ status: 200, description: 'Webhook URL validation result' })
  @HttpCode(HttpStatus.OK)
  async validateWebhookUrl(@Body('webhookUrl') webhookUrl: string) {
    const validation = this.webhookUrlService.validateWebhookUrl(webhookUrl);
    const parsed = this.webhookUrlService.parseWebhookUrl(webhookUrl);

    return {
      ...validation,
      parsed,
      webhookUrl,
    };
  }

  // Health check endpoint for payment gateways
  @Get('health')
  @ApiOperation({ summary: 'Health check endpoint for webhook gateway' })
  @ApiResponse({ status: 200, description: 'Service is healthy' })
  @HttpCode(HttpStatus.OK)
  async healthCheck() {
    return {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      service: 'webhook-gateway',
      version: '1.0.0',
      features: {
        multiLevelWebhooks: true,
        signatureVerification: true,
        natsIntegration: true,
        supportedGateways: ['stripe', 'vnpay', 'onepay', 'momo'],
      },
    };
  }
}

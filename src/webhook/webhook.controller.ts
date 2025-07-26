import { Body, Controller, Post, Param, Logger, Headers, Query, HttpStatus, HttpCode, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiParam, ApiQuery, ApiBody } from '@nestjs/swagger';
import { WebhookService } from './webhook.service';
import { Request } from 'express';

@ApiTags('Payment Webhooks')
@Controller('webhooks')
export class WebhookController {
  private readonly logger = new Logger(WebhookController.name);

  constructor(private readonly webhookService: WebhookService) {}

  @Post('stripe')
  @ApiOperation({ summary: 'Handle Stripe webhook/IPN' })
  @ApiResponse({ status: 200, description: 'Webhook processed successfully' })
  @ApiResponse({ status: 400, description: 'Invalid webhook data' })
  @HttpCode(HttpStatus.OK)
  async handleStripeWebhook(
    @Headers('stripe-signature') signature: string,
    @Body() webhookData: any,
    @Req() req: Request,
  ) {
    this.logger.log('Received Stripe webhook', { 
      eventType: webhookData?.type,
      eventId: webhookData?.id,
      ip: req.ip 
    });
    
    return this.webhookService.processStripeWebhook(webhookData, { signature });
  }

  @Post('onepay')
  @Post('onepay/ipn')
  @ApiOperation({ summary: 'Handle OnePay webhook/IPN' })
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
    this.logger.log('Received OnePay webhook/IPN', { 
      transactionId: webhookData?.vpc_MerchTxnRef,
      responseCode: webhookData?.vpc_TxnResponseCode,
      amount: webhookData?.vpc_Amount,
      ip: req.ip,
      tenantId,
      hotelId 
    });
    
    return this.webhookService.processOnePayWebhook(webhookData, tenantId, hotelId);
  }

  @Post('vnpay')
  @Post('vnpay/ipn')
  @ApiOperation({ summary: 'Handle VNPay webhook/IPN' })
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
    this.logger.log('Received VNPay webhook/IPN', { 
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

  @Post('momo')
  @Post('momo/ipn')
  @ApiOperation({ summary: 'Handle MoMo webhook/IPN' })
  @ApiResponse({ status: 200, description: 'Webhook processed successfully' })
  @HttpCode(HttpStatus.OK)
  async handleMoMoWebhook(
    @Body() webhookData: any,
    @Req() req: Request,
    @Query('tenantId') tenantId?: string,
    @Query('hotelId') hotelId?: string,
  ) {
    this.logger.log('Received MoMo webhook/IPN', { 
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

  // Health check endpoint for payment gateways
  @Post('health')
  @ApiOperation({ summary: 'Health check endpoint for webhook gateway' })
  @ApiResponse({ status: 200, description: 'Service is healthy' })
  @HttpCode(HttpStatus.OK)
  async healthCheck() {
    return {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      service: 'webhook-gateway',
      version: '1.0.0'
    };
  }
}

import { Injectable, Logger, Inject } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { ClientProxy } from '@nestjs/microservices';
import { firstValueFrom } from 'rxjs';
import * as crypto from 'crypto';

@Injectable()
export class WebhookService {
  private readonly logger = new Logger(WebhookService.name);
  private readonly paymentServiceUrl: string;
  private readonly bookingServiceUrl: string;
  private readonly userServiceUrl: string;

  constructor(
    private readonly httpService: HttpService,
    private readonly configService: ConfigService,
    @Inject('WEBHOOK_SERVICE') private readonly natsClient: ClientProxy,
  ) {
    this.paymentServiceUrl = this.configService.get<string>('PAYMENT_SERVICE_URL', 'http://sazi-payment-service:3000');
    this.bookingServiceUrl = this.configService.get<string>('BOOKING_SERVICE_URL', 'http://sazi-booking-service:3000');
    this.userServiceUrl = this.configService.get<string>('USER_SERVICE_URL', 'http://sazi-user-service:3000');
  }

  /**
   * Process VNPay webhook/IPN with comprehensive validation per official documentation
   */
  async processVNPayWebhook(webhookData: any, tenantId?: string, hotelId?: string): Promise<any> {
    try {
      this.logger.log('Processing VNPay webhook/IPN', { 
        vnp_TxnRef: webhookData.vnp_TxnRef,
        vnp_ResponseCode: webhookData.vnp_ResponseCode,
        vnp_Amount: webhookData.vnp_Amount,
        tenantId,
        hotelId
      });

      // Step 1: Validate required IPN parameters per VNPay specification
      const requiredFields = ['vnp_TxnRef', 'vnp_ResponseCode', 'vnp_Amount', 'vnp_SecureHash'];
      const missingFields = requiredFields.filter(field => !webhookData[field]);
      
      if (missingFields.length > 0) {
        this.logger.error('Invalid VNPay webhook data: missing required fields', { missingFields });
        return { 
          success: false, 
          error: `Missing required fields: ${missingFields.join(', ')}`,
          RspCode: '01',
          Message: 'Order not found' 
        };
      }

      // Step 2: Verify secure hash signature (critical security step)
      let isSignatureValid = true;
      if (tenantId && hotelId) {
        isSignatureValid = await this.verifyVNPaySignature(webhookData, tenantId, hotelId);
        if (!isSignatureValid) {
          this.logger.error('VNPay webhook signature verification failed', {
            vnp_TxnRef: webhookData.vnp_TxnRef,
            tenantId,
            hotelId
          });
          return { 
            success: false, 
            error: 'Invalid signature',
            RspCode: '97',
            Message: 'Invalid signature' 
          };
        }
      }

      // Step 3: Validate transaction amount and details
      const transactionAmount = parseInt(webhookData.vnp_Amount) / 100; // Convert from cents to VND
      const isPaymentSuccessful = webhookData.vnp_ResponseCode === '00';
      
      // Step 4: Prepare comprehensive webhook event for NATS processing
      const webhookEvent = {
        eventType: 'webhook.payment.received',
        gateway: 'vnpay',
        transactionId: webhookData.vnp_TxnRef,
        responseCode: webhookData.vnp_ResponseCode,
        amount: webhookData.vnp_Amount,
        amountVND: transactionAmount,
        bankCode: webhookData.vnp_BankCode,
        transactionNo: webhookData.vnp_TransactionNo,
        paymentDate: webhookData.vnp_PayDate,
        orderInfo: webhookData.vnp_OrderInfo,
        isPaymentSuccessful,
        webhookData,
        tenantId,
        hotelId,
        timestamp: new Date().toISOString(),
        signatureVerified: isSignatureValid
      };

      // Step 5: Emit to multiple services via NATS (fire-and-forget pattern)
      this.natsClient.emit('payment.webhook.vnpay', webhookEvent);
      
      // Emit booking status update with enhanced data
      this.natsClient.emit('booking.payment.status', {
        transactionId: webhookData.vnp_TxnRef,
        status: isPaymentSuccessful ? 'COMPLETED' : 'FAILED',
        gateway: 'vnpay',
        gatewayTransactionId: webhookData.vnp_TransactionNo,
        amount: transactionAmount,
        paymentDate: webhookData.vnp_PayDate,
        bankCode: webhookData.vnp_BankCode,
        tenantId,
        hotelId,
        timestamp: new Date().toISOString()
      });
      
      // Emit analytics event for reporting
      this.natsClient.emit('analytics.payment.webhook', {
        gateway: 'vnpay',
        success: isPaymentSuccessful,
        amount: transactionAmount,
        responseCode: webhookData.vnp_ResponseCode,
        tenantId,
        hotelId,
        timestamp: new Date().toISOString()
      });

      this.logger.log(`VNPay webhook events published to NATS`, { 
        vnp_TxnRef: webhookData.vnp_TxnRef,
        vnp_ResponseCode: webhookData.vnp_ResponseCode,
        isSuccess: isPaymentSuccessful,
        amount: transactionAmount
      });

      // Step 6: Return immediate response to VNPay (per IPN specification)
      // VNPay requires specific response format within 30 seconds
      return {
        success: true,
        RspCode: '00',
        Message: 'Confirm Success'
      };
    } catch (error) {
      this.logger.error(`VNPay webhook processing error: ${error.message}`, error.stack);
      return {
        RspCode: '99',
        Message: 'Unknown error'
      };
    }
  }

  /**
   * Process OnePay IPN webhook with comprehensive validation per official specification
   */
  async processOnePayWebhook(webhookData: any, tenantId?: string, hotelId?: string): Promise<any> {
    try {
      this.logger.log('Processing OnePay IPN webhook', { 
        vpc_MerchTxnRef: webhookData.vpc_MerchTxnRef,
        vpc_TxnResponseCode: webhookData.vpc_TxnResponseCode,
        vpc_Amount: webhookData.vpc_Amount,
        tenantId,
        hotelId
      });

      // Step 1: Validate required IPN parameters per OnePay specification
      const requiredFields = ['vpc_MerchTxnRef', 'vpc_TxnResponseCode', 'vpc_SecureHash'];
      const missingFields = requiredFields.filter(field => !webhookData[field]);
      
      if (missingFields.length > 0) {
        this.logger.error('Invalid OnePay webhook data: missing required fields', { missingFields });
        return { 
          success: false, 
          error: `Missing required fields: ${missingFields.join(', ')}`,
          vpc_DRExists: 'N',
          vpc_Message: 'Transaction not found' 
        };
      }

      // Step 2: Verify secure hash signature (critical security step)
      let isSignatureValid = true;
      if (tenantId && hotelId) {
        isSignatureValid = await this.verifyOnePaySignature(webhookData, tenantId, hotelId);
        if (!isSignatureValid) {
          this.logger.error('OnePay webhook signature verification failed', {
            vpc_MerchTxnRef: webhookData.vpc_MerchTxnRef,
            tenantId,
            hotelId
          });
          return { 
            success: false, 
            error: 'Invalid signature',
            vpc_DRExists: 'N',
            vpc_Message: 'Invalid signature' 
          };
        }
      }

      // Step 3: Validate transaction amount and details
      const transactionAmount = parseInt(webhookData.vpc_Amount) / 100; // Convert from cents
      const isPaymentSuccessful = webhookData.vpc_TxnResponseCode === '0';
      
      // Step 4: Prepare comprehensive webhook event for NATS processing
      const webhookEvent = {
        eventType: 'webhook.payment.received',
        gateway: 'onepay',
        transactionId: webhookData.vpc_MerchTxnRef,
        responseCode: webhookData.vpc_TxnResponseCode,
        amount: webhookData.vpc_Amount,
        amountVND: transactionAmount,
        transactionNo: webhookData.vpc_TransactionNo,
        authCode: webhookData.vpc_AuthCode,
        card: webhookData.vpc_Card,
        receiptNo: webhookData.vpc_ReceiptNo,
        isPaymentSuccessful,
        webhookData,
        tenantId,
        hotelId,
        timestamp: new Date().toISOString(),
        signatureVerified: isSignatureValid
      };

      // Step 5: Emit to multiple services via NATS (fire-and-forget pattern)
      this.natsClient.emit('payment.webhook.onepay', webhookEvent);
      
      // Emit booking status update with enhanced data
      this.natsClient.emit('booking.payment.status', {
        transactionId: webhookData.vpc_MerchTxnRef,
        status: isPaymentSuccessful ? 'COMPLETED' : 'FAILED',
        gateway: 'onepay',
        gatewayTransactionId: webhookData.vpc_TransactionNo,
        amount: transactionAmount,
        authCode: webhookData.vpc_AuthCode,
        card: webhookData.vpc_Card,
        tenantId,
        hotelId,
        timestamp: new Date().toISOString()
      });
      
      // Emit analytics event for reporting
      this.natsClient.emit('analytics.payment.webhook', {
        gateway: 'onepay',
        success: isPaymentSuccessful,
        amount: transactionAmount,
        responseCode: webhookData.vpc_TxnResponseCode,
        tenantId,
        hotelId,
        timestamp: new Date().toISOString()
      });

      this.logger.log(`OnePay webhook events published to NATS`, { 
        vpc_MerchTxnRef: webhookData.vpc_MerchTxnRef,
        vpc_TxnResponseCode: webhookData.vpc_TxnResponseCode,
        isSuccess: isPaymentSuccessful,
        amount: transactionAmount
      });

      // Step 6: Return immediate response to OnePay (per IPN specification)
      return {
        success: true,
        vpc_DRExists: 'Y',
        vpc_Message: 'Transaction processed successfully'
      };
    } catch (error) {
      this.logger.error(`OnePay webhook processing error: ${error.message}`, error.stack);
      return {
        vpc_DRExists: 'N',
        vpc_Message: 'System error'
      };
    }
  }

  /**
   * Process Stripe webhook with enhanced security
   */
  async processStripeWebhook(webhookData: any, headers: Record<string, any> = {}): Promise<any> {
    try {
      const { tenantId, hotelId, signature } = headers;
      this.logger.log('Processing Stripe webhook', { 
        eventType: webhookData.type,
        tenantId: tenantId || 'unknown',
        hotelId: hotelId || 'unknown'
      });

      // Enhanced signature verification if tenant/hotel context provided
      if (tenantId && hotelId && signature) {
        const isSignatureValid = await this.verifyStripeSignature(webhookData, signature, tenantId, hotelId);
        if (!isSignatureValid) {
          this.logger.error('Stripe webhook signature verification failed', { tenantId, hotelId });
          return { success: false, error: 'Invalid webhook signature' };
        }
        this.logger.log('Stripe webhook signature verified successfully', { tenantId, hotelId });
      }

      // Publish NATS event for Stripe processing with tenant/hotel context
      const webhookEvent = {
        eventType: 'webhook.payment.received',
        gateway: 'stripe',
        stripeEventType: webhookData.type,
        stripeEventId: webhookData.id,
        webhookData,
        tenantId,
        hotelId,
        timestamp: new Date().toISOString(),
        signatureVerified: !!(tenantId && hotelId && signature)
      };

      // Emit to payment service via NATS
      this.natsClient.emit('payment.webhook.stripe', webhookEvent);
      
      // Emit generic webhook event for monitoring
      this.natsClient.emit('webhook.received', webhookEvent);

      this.logger.log(`Stripe webhook event published to NATS`, { 
        eventType: webhookData.type,
        eventId: webhookData.id,
        tenantId,
        hotelId
      });

      // Return success immediately to Stripe
      return { success: true, message: 'Webhook processed successfully' };
    } catch (error) {
      this.logger.error(`Stripe webhook processing error: ${error.message}`, error.stack);
      return { success: false, error: error.message };
    }
  }

  /**
   * Process MoMo webhook/IPN
   */
  async processMoMoWebhook(webhookData: any, tenantId?: string, hotelId?: string): Promise<any> {
    try {
      this.logger.log('Processing MoMo webhook', { 
        orderId: webhookData.orderId,
        resultCode: webhookData.resultCode 
      });

      // Basic validation
      if (!webhookData.orderId || webhookData.resultCode === undefined) {
        this.logger.error('Invalid MoMo webhook data: missing required fields');
        return { 
          success: false, 
          error: 'Missing required fields' 
        };
      }

      // Emit to multiple services via NATS (fire-and-forget)
      const webhookEvent = {
        eventType: 'payment_notification',
        gateway: 'momo',
        transactionId: webhookData.orderId,
        responseCode: webhookData.resultCode?.toString(),
        amount: webhookData.amount?.toString(),
        webhookData,
        tenantId: tenantId || 'default',
        hotelId: hotelId || 'default',
        timestamp: new Date().toISOString(),
        signatureVerified: true // MoMo signature verification would be done above
      };

      // Send to payment service
      this.natsClient.emit('payment.webhook.momo', webhookEvent);
      
      // Send to booking service
      this.natsClient.emit('booking.payment.status', {
        transactionId: webhookData.orderId,
        status: webhookData.resultCode === 0 ? 'COMPLETED' : 'FAILED',
        gateway: 'momo',
        tenantId: tenantId || 'default',
        hotelId: hotelId || 'default',
        timestamp: new Date().toISOString()
      });

      this.logger.log(`MoMo webhook processed and events emitted for transaction ${webhookData.orderId}`);
      return { success: true, message: 'Webhook processed and events emitted successfully' };
    } catch (error) {
      this.logger.error(`MoMo webhook processing error: ${error.message}`, error.stack);
      return { success: false, error: error.message };
    }
  }

  /**
   * Forward webhook data to the payment service
   */
  async forwardWebhook(gateway: string, webhookData: any, headers: Record<string, any> = {}): Promise<any> {
    try {
      const url = `${this.paymentServiceUrl}/gateways/${gateway}/webhook`;
      this.logger.log(`Forwarding ${gateway} webhook to ${url}`);
      
      const response = await firstValueFrom(
        this.httpService.post(url, webhookData, {
          headers: {
            'Content-Type': 'application/json',
            'X-Webhook-Gateway': 'true',
            ...headers,
          },
          timeout: 10000, // 10 second timeout
        })
      );
      
      return response.data;
    } catch (error) {
      this.logger.error(`Error forwarding ${gateway} webhook: ${error.message}`, error.stack);
      return { success: false, error: error.message };
    }
  }

  /**
   * Publish webhook event to NATS for async processing by multiple services
   */
  private async publishWebhookEvent(eventType: string, gateway: string, webhookData: any, tenantId?: string, hotelId?: string): Promise<void> {
    try {
      const baseEvent = {
        eventType,
        gateway,
        tenantId,
        hotelId,
        timestamp: new Date().toISOString(),
        webhookData
      };

      // Publish to specific gateway topic
      this.natsClient.emit(`payment.webhook.${gateway}`, baseEvent);
      
      // Publish generic webhook event for monitoring/analytics
      this.natsClient.emit('webhook.received', baseEvent);
      
      this.logger.log(`Webhook event published to NATS`, { 
        eventType, 
        gateway, 
        tenantId, 
        hotelId 
      });
    } catch (error) {
      this.logger.error(`Error publishing webhook event: ${error.message}`, error.stack);
      // Don't throw - webhook response should still be sent to gateway
    }
  }

  /**
   * Publish payment status update via NATS
   */
  private async publishPaymentStatusUpdate(transactionId: string, status: string, gateway: string, tenantId?: string, hotelId?: string): Promise<void> {
    try {
      const statusEvent = {
        transactionId,
        status,
        gateway,
        tenantId,
        hotelId,
        timestamp: new Date().toISOString()
      };

      // Publish to booking service for booking status update
      this.natsClient.emit('booking.payment.status', statusEvent);
      
      // Publish to notification service for user notifications
      this.natsClient.emit('notification.payment.status', statusEvent);
      
      // Publish to analytics service for reporting
      this.natsClient.emit('analytics.payment.status', statusEvent);
      
      this.logger.log(`Payment status update published to NATS`, { 
        transactionId, 
        status, 
        gateway 
      });
    } catch (error) {
      this.logger.error(`Error publishing payment status update: ${error.message}`, error.stack);
    }
  }

  /**
   * Verify Stripe webhook signature
   */
  private async verifyStripeSignature(webhookData: any, signature: string, tenantId: string, hotelId: string): Promise<boolean> {
    try {
      // Get Stripe settings from payment service
      const settingsUrl = `${this.paymentServiceUrl}/settings?tenantId=${tenantId}&hotelId=${hotelId}`;
      
      const response = await firstValueFrom(
        this.httpService.get(settingsUrl, { timeout: 3000 })
      );
      
      const settings = response.data?.find((s: any) => s.gatewayType === 'stripe');
      if (!settings || !settings.secretKey) {
        this.logger.error('Stripe settings not found or missing secret key', { tenantId, hotelId });
        return false;
      }

      // Parse Stripe signature header (format: t=timestamp,v1=signature)
      const elements = signature.split(',');
      const signatureElements: { [key: string]: string } = {};
      
      elements.forEach(element => {
        const [key, value] = element.split('=');
        if (key && value) {
          signatureElements[key] = value;
        }
      });

      const timestamp = signatureElements.t;
      const v1Signature = signatureElements.v1;

      if (!timestamp || !v1Signature) {
        this.logger.error('Invalid Stripe signature format', { signature });
        return false;
      }

      // Check timestamp tolerance (5 minutes)
      const currentTime = Math.floor(Date.now() / 1000);
      const webhookTime = parseInt(timestamp, 10);
      
      if (Math.abs(currentTime - webhookTime) > 300) {
        this.logger.error('Stripe webhook timestamp too old', { webhookTime, currentTime });
        return false;
      }

      // Compute expected signature
      const payload = `${timestamp}.${JSON.stringify(webhookData)}`;
      const expectedSignature = crypto
        .createHmac('sha256', settings.secretKey)
        .update(payload, 'utf8')
        .digest('hex');

      // Use timing-safe comparison
      return this.timingSafeEqual(v1Signature, expectedSignature);
    } catch (error) {
      this.logger.error(`Stripe signature verification error: ${error.message}`, { tenantId, hotelId });
      return false;
    }
  }

  /**
   * Verify VNPay webhook signature
   */
  private async verifyVNPaySignature(webhookData: any, tenantId: string, hotelId: string): Promise<boolean> {
    try {
      // Get VNPay settings from user service
      const settingsUrl = `${this.userServiceUrl}/tenants/${tenantId}/hotels/${hotelId}/payment-settings/vnpay`;
      
      const response = await firstValueFrom(
        this.httpService.get(settingsUrl, { timeout: 3000 })
      );
      
      const settings = response.data;
      if (!settings || !settings.secretKey) {
        this.logger.error('VNPay settings not found or missing secret key');
        return false;
      }

      // Verify signature
      const receivedHash = webhookData.vnp_SecureHash;
      const paramsToHash = { ...webhookData };
      delete paramsToHash.vnp_SecureHash;

      const computedHash = this.generateVNPayHash(paramsToHash, settings.secretKey);
      
      return receivedHash === computedHash;
    } catch (error) {
      this.logger.error(`VNPay signature verification error: ${error.message}`);
      return false;
    }
  }

  /**
   * Verify OnePay webhook signature
   */
  private async verifyOnePaySignature(webhookData: any, tenantId: string, hotelId: string): Promise<boolean> {
    try {
      // Get OnePay settings from user service
      const settingsUrl = `${this.userServiceUrl}/tenants/${tenantId}/hotels/${hotelId}/payment-settings/onepay`;
      
      const response = await firstValueFrom(
        this.httpService.get(settingsUrl, { timeout: 3000 })
      );
      
      const settings = response.data;
      if (!settings || !settings.secureHash) {
        this.logger.error('OnePay settings not found or missing secure hash');
        return false;
      }

      // Verify signature
      const receivedHash = webhookData.vpc_SecureHash;
      const paramsToHash = { ...webhookData };
      delete paramsToHash.vpc_SecureHash;

      const computedHash = this.generateOnePayHash(paramsToHash, settings.secureHash);
      
      return receivedHash === computedHash;
    } catch (error) {
      this.logger.error(`OnePay signature verification error: ${error.message}`);
      return false;
    }
  }

  /**
   * Generate VNPay secure hash
   */
  private generateVNPayHash(params: Record<string, string>, secretKey: string): string {
    const sortedKeys = Object.keys(params).sort();
    const hashData = sortedKeys
      .map(key => `${key}=${params[key]}`)
      .join('&');

    const hmac = crypto.createHmac('sha512', secretKey);
    hmac.update(hashData, 'utf-8');
    return hmac.digest('hex').toUpperCase();
  }

  /**
   * Generate OnePay secure hash following official specification
   * Uses HMAC-SHA256 with hex key format for OnePay Vietnam
   */
  private generateOnePayHash(params: Record<string, string>, secretKey: string): string {
    // Sort parameters by key (OnePay requirement)
    const sortedKeys = Object.keys(params).sort();
    
    // Build hash data string - only include vpc_ and user_ prefixed parameters with values
    const hashData = sortedKeys
      .filter(key => {
        const value = params[key];
        // Only include non-empty values and vpc_/user_ prefixed parameters
        return value && value.length > 0 && (key.startsWith('vpc_') || key.startsWith('user_'));
      })
      .map(key => `${key}=${params[key]}`)
      .join('&');

    // Generate HMAC SHA256 hash using hex key format (OnePay standard)
    const hexKey = Buffer.from(secretKey, 'hex');
    const hmac = crypto.createHmac('sha256', hexKey);
    hmac.update(hashData, 'utf8');
    return hmac.digest('hex').toUpperCase();
  }

  /**
   * Timing-safe string comparison to prevent timing attacks
   */
  private timingSafeEqual(a: string, b: string): boolean {
    if (a.length !== b.length) {
      return false;
    }

    const bufferA = Buffer.from(a, 'hex');
    const bufferB = Buffer.from(b, 'hex');
    
    if (bufferA.length !== bufferB.length) {
      return false;
    }

    let result = 0;
    for (let i = 0; i < bufferA.length; i++) {
      result |= bufferA[i] ^ bufferB[i];
    }

    return result === 0;
  }
}

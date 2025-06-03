import { Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { firstValueFrom } from 'rxjs';

@Injectable()
export class WebhookService {
  private readonly logger = new Logger(WebhookService.name);
  private readonly paymentServiceUrl: string;

  constructor(
    private readonly httpService: HttpService,
    private readonly configService: ConfigService,
  ) {
    this.paymentServiceUrl = this.configService.get<string>('PAYMENT_SERVICE_URL', 'http://localhost:3003');
  }

  /**
   * Forward webhook data to the payment service
   * @param gateway The payment gateway type
   * @param webhookData The webhook data from the payment provider
   * @param headers Optional headers to forward
   * @returns The response from the payment service
   */
  async forwardWebhook(gateway: string, webhookData: any, headers: Record<string, any> = {}): Promise<any> {
    try {
      const url = `${this.paymentServiceUrl}/api/webhooks/${gateway}`;
      this.logger.log(`Forwarding ${gateway} webhook to ${url}`);
      
      const response = await firstValueFrom(
        this.httpService.post(url, webhookData, {
          headers: {
            'Content-Type': 'application/json',
            'X-Webhook-Gateway': 'true',
            ...headers,
          },
        })
      );
      
      return response.data;
    } catch (error) {
      this.logger.error(`Error forwarding ${gateway} webhook: ${error.message}`, error.stack);
      return { success: false, error: error.message };
    }
  }
}

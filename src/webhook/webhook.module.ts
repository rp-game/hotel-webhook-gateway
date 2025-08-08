import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { WebhookController } from './webhook.controller';
import { WebhookService } from './webhook.service';
import { WebhookUrlService } from './webhook-url.service';
import { HttpModule } from '@nestjs/axios';

@Module({
  imports: [
    HttpModule,
    ClientsModule.register([
      {
        name: 'WEBHOOK_SERVICE',
        transport: Transport.NATS,
        options: {
          servers: [process.env.NATS_URL || 'nats://sazi-nats:4222'],
          retryAttempts: 5,
          retryDelay: 3000,
        },
      },
    ]),
  ],
  controllers: [WebhookController],
  providers: [WebhookService, WebhookUrlService],
  exports: [WebhookService, WebhookUrlService],
})
export class WebhookModule {}

import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  
  // No global prefix for webhook endpoints to keep URLs simple
  
  // Enable validation pipes globally
  app.useGlobalPipes(new ValidationPipe({
    whitelist: true,
    transform: true,
    forbidNonWhitelisted: true,
  }));
  
  // Enable CORS with specific configuration for payment providers
  app.enableCors({
    origin: '*', // In production, restrict to payment provider IPs
    methods: ['POST'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });
  
  // Swagger documentation setup
  const config = new DocumentBuilder()
    .setTitle('Webhook Gateway API')
    .setDescription('API Gateway for payment service webhooks')
    .setVersion('1.0')
    .build();
    
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document);
  
  // Start the application
  const port = process.env.WEBHOOK_PORT || 3004;
  await app.listen(port);
  console.log(`Webhook gateway is running on port ${port}`);
}

bootstrap();

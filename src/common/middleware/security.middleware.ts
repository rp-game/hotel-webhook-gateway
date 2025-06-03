import { Injectable, NestMiddleware, Logger } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class SecurityMiddleware implements NestMiddleware {
  private readonly logger = new Logger(SecurityMiddleware.name);
  private readonly allowedIPs: string[] = [];
  
  constructor(private readonly configService: ConfigService) {
    // Đọc danh sách IP được phép từ cấu hình
    const allowedIPsString = this.configService.get<string>('ALLOWED_IPS', '');
    if (allowedIPsString) {
      this.allowedIPs = allowedIPsString.split(',').map(ip => ip.trim());
      this.logger.log(`Allowed IPs configured: ${this.allowedIPs.join(', ')}`);
    }
  }

  use(req: Request, res: Response, next: NextFunction) {
    const clientIP = req.ip || req.socket.remoteAddress;
    
    // Kiểm tra IP nếu danh sách IP được cấu hình
    if (this.allowedIPs.length > 0 && !this.allowedIPs.includes(clientIP)) {
      this.logger.warn(`Access denied for IP: ${clientIP}`);
      return res.status(403).json({ 
        success: false, 
        message: 'Access denied' 
      });
    }
    
    // Thêm các header bảo mật
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('X-Frame-Options', 'DENY');
    
    next();
  }
}

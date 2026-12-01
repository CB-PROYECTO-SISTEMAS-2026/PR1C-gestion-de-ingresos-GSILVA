import { BadRequestException, Controller, Param, ParseIntPipe, Post, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { isSupportedImage, receiptOptions } from '../storage/file-options';
import { PaymentReceiptService } from './payment-receipt.service';

@ApiTags('Comprobantes de pago')
@ApiCookieAuth('gi_session')
@UseGuards(JwtAuthGuard)
@Controller('checkout/orders')
export class PaymentReceiptController {
  constructor(private readonly receipts: PaymentReceiptService) {}

  @Post(':orderId/receipt') @ApiConsumes('multipart/form-data') @UseInterceptors(FileInterceptor('file', receiptOptions))
  submit(@CurrentUser() session: any, @Param('orderId', ParseIntPipe) orderId: number, @UploadedFile() file: Express.Multer.File) {
    if (!file || !isSupportedImage(file)) throw new BadRequestException('Selecciona un comprobante de imagen válido.');
    return this.receipts.submit(BigInt(session.user.id), BigInt(orderId), file);
  }
}

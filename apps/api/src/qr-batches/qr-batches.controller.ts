import { Body, Controller, Get, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { CreateQrBatchDto } from './qr-batches.dto';
import { QrBatchesService } from './qr-batches.service';

@ApiTags('Lotes QR físicos') @ApiCookieAuth('gi_session') @UseGuards(JwtAuthGuard) @Controller('management/events/:eventId/qr-batches')
export class QrBatchesController {
  constructor(private readonly batches:QrBatchesService){}
  @Get() list(@CurrentUser() session:any,@Param('eventId',ParseIntPipe) eventId:number){return this.batches.list(session,BigInt(eventId));}
  @Post() create(@CurrentUser() session:any,@Param('eventId',ParseIntPipe) eventId:number,@Body() dto:CreateQrBatchDto){return this.batches.create(session,BigInt(eventId),dto.quantity,dto.reserveQuantity||0);}
}

import { BadRequestException, Body, Controller, Get, Param, ParseIntPipe, Post, Query, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes } from '@nestjs/swagger';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { EventListingService } from './event-listing.service';
import { eventImageOptions, isSupportedImage } from '../storage/file-options';
import type { Express } from 'express';

@ApiTags('Listado administrativo de eventos')
@ApiCookieAuth('gi_session')
@UseGuards(JwtAuthGuard)
@Controller('management/events')
export class EventListingController {
  constructor(private readonly events: EventListingService) {}

  @Get()
  list(@CurrentUser() session: any, @Query('search') search?: string, @Query('status') status?: string) {
    return this.events.list(session, search, status);
  }

  @Get(':eventId')
  detail(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number) {
    return this.events.detail(session, BigInt(eventId));
  }

  @Post(':eventId/bank-qr') @ApiConsumes('multipart/form-data') @UseInterceptors(FileInterceptor('file', eventImageOptions))
  uploadBankQr(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number, @UploadedFile() file: Express.Multer.File, @Body('instructions') instructions?: string) {
    if (!file || !isSupportedImage(file)) throw new BadRequestException('Selecciona una imagen QR válida en formato JPEG, PNG o WEBP.');
    return this.events.uploadBankQr(session, BigInt(eventId), file, instructions);
  }
}

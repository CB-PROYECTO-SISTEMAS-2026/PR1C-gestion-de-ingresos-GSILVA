import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PublicEventsService } from './public-events.service';
@ApiTags('Eventos públicos') @Controller('public/events')
export class PublicEventsController {
  constructor(private readonly events:PublicEventsService){}
  @Get() list(){return this.events.list();}
  @Get(':id') one(@Param('id',ParseIntPipe) id:number){return this.events.one(BigInt(id));}
}

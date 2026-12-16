import { Body, Controller, Get, Patch, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { profilePhotoOptions } from '../storage/file-options';
import { CompleteDocumentDto, UpdateProfileDto } from './users.dto';
import { UsersService } from './users.service';

@ApiTags('Perfil') @ApiCookieAuth('gi_session') @UseGuards(JwtAuthGuard) @Controller('users/me')
export class UsersController {
  constructor(private readonly users: UsersService) {}
  @Get() get(@CurrentUser() session:any){ return this.users.profile(BigInt(session.user.id)); }
  @Patch() update(@CurrentUser() session:any,@Body() dto:UpdateProfileDto){ return this.users.update(BigInt(session.user.id),dto); }
  @Patch('document') document(@CurrentUser() session:any,@Body() dto:CompleteDocumentDto){ return this.users.completeDocument(BigInt(session.user.id),dto.documentNumber); }
  @Get('photo-history') history(@CurrentUser() session:any){ return this.users.photoHistory(BigInt(session.user.id)); }
  @Patch('photo') @ApiConsumes('multipart/form-data') @UseInterceptors(FileInterceptor('photo',profilePhotoOptions))
  photo(@CurrentUser() session:any,@UploadedFile() file?:Express.Multer.File){ return this.users.updatePhoto(BigInt(session.user.id),file); }
}

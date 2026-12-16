import { BadRequestException, Body, Controller, Get, HttpCode, Post, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { AuthService } from './auth.service';
import { ClaimInvitationDto, ForgotPasswordDto, LoginDto, RegisterDto, ResetPasswordDto, SelectContextDto } from './auth.dto';
import { JwtAuthGuard } from './jwt-auth.guard';
import { profilePhotoOptions } from '../storage/file-options';
import { CurrentUser } from '../common/current-user.decorator';
import { AttendeeModulesGuard } from '../common/account-capabilities';

const cookieOptions = () => ({ httpOnly: true, sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 7 * 24 * 60 * 60 * 1000 });

@ApiTags('Autenticación')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}
  @Post('register') @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('photo', profilePhotoOptions)) @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', required: ['firstName','lastName','email','documentNumber','phone','password','confirmPassword','termsAccepted'], properties: { firstName:{type:'string'},lastName:{type:'string'},email:{type:'string'},documentNumber:{type:'string'},phone:{type:'string'},password:{type:'string'},confirmPassword:{type:'string'},termsAccepted:{type:'boolean'},inviteToken:{type:'string'},photo:{type:'string',format:'binary'} } } })
  async register(@Body() dto: RegisterDto, @UploadedFile() file: Express.Multer.File | undefined, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.register(dto, file); res.cookie('gi_session', result.token, cookieOptions()); return result.session;
  }

  @Post('login') @HttpCode(200) @Throttle({ default: { limit: 8, ttl: 60_000 } })
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.login(dto); res.cookie('gi_session', result.token, cookieOptions()); return result.session;
  }
  @Post('logout') @HttpCode(200) logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie('gi_session', { path: '/' }); res.clearCookie('gi_context', { path: '/' }); return { message: 'Sesión cerrada correctamente.' };
  }
  @Get('me') @UseGuards(JwtAuthGuard) @ApiCookieAuth('gi_session') me(@CurrentUser() user: unknown) { return user; }

  @Post('context') @UseGuards(JwtAuthGuard) @HttpCode(200)
  async context(@Body() dto: SelectContextDto, @CurrentUser() session: any, @Res({ passthrough: true }) res: Response) {
    if (!session.assignments.some((a: any) => String(a.id) === dto.assignmentId)) throw new BadRequestException('La asignación no pertenece a tu cuenta.');
    res.cookie('gi_context', dto.assignmentId, cookieOptions()); return this.auth.buildSession(BigInt(session.user.id), dto.assignmentId);
  }
  @Post('forgot-password') @HttpCode(200) @Throttle({ default: { limit: 4, ttl: 60_000 } }) forgot(@Body() dto: ForgotPasswordDto) { return this.auth.forgotPassword(dto); }
  @Post('invitations/claim') @UseGuards(JwtAuthGuard, AttendeeModulesGuard) @HttpCode(200) claim(@Body() dto: ClaimInvitationDto, @CurrentUser() session: any) { return this.auth.claimInvitation(session, dto.token); }
  @Post('reset-password') @HttpCode(200) @Throttle({ default: { limit: 5, ttl: 60_000 } }) reset(@Body() dto: ResetPasswordDto) { return this.auth.resetPassword(dto); }
}

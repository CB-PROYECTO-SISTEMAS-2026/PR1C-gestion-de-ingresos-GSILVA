import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger=new Logger(ApiExceptionFilter.name);
  catch(error:unknown,host:ArgumentsHost){
    const response=host.switchToHttp().getResponse<Response>();
    if(error instanceof HttpException){const status=error.getStatus();const payload=error.getResponse();return response.status(status).json(typeof payload==='string'?{statusCode:status,message:payload}:payload);}
    if(error instanceof Prisma.PrismaClientKnownRequestError){
      if(error.code==='P2002')return response.status(409).json({statusCode:409,message:'Ya existe un registro con esos datos únicos.'});
      if(error.code==='P2025')return response.status(404).json({statusCode:404,message:'El recurso solicitado no existe.'});
    }
    if(error instanceof Prisma.PrismaClientInitializationError){return response.status(HttpStatus.SERVICE_UNAVAILABLE).json({statusCode:503,message:'La base de datos no está disponible temporalmente.'});}
    this.logger.error(error instanceof Error?`${error.name}: ${error.message}`:'Error no identificado');
    return response.status(500).json({statusCode:500,message:'Ocurrió un error interno. Intenta nuevamente.'});
  }
}

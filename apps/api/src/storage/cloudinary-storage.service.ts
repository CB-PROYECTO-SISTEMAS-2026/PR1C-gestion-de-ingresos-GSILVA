import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { v2 as cloudinary } from 'cloudinary';
import { Readable } from 'node:stream';
import { StorageService, StoredAsset } from './storage.service';

@Injectable()
export class CloudinaryStorageService implements StorageService {
  private readonly logger = new Logger(CloudinaryStorageService.name);

  constructor(config: ConfigService) {
    // Sin claves el sistema funciona igual; solo falla, con un aviso claro, la subida de imágenes.
    cloudinary.config({
      cloud_name: config.get<string>('CLOUDINARY_CLOUD_NAME', ''),
      api_key: config.get<string>('CLOUDINARY_API_KEY', ''),
      api_secret: config.get<string>('CLOUDINARY_API_SECRET', ''),
      secure: true,
    });
  }

  async uploadProfile(file: Express.Multer.File): Promise<StoredAsset> {
    try {
      const result = await new Promise<any>((resolve, reject) => {
        const uploadStream = cloudinary.uploader.upload_stream(
          {
  folder: 'gestion-ingresos/profiles',
  resource_type: 'image',
  upload_preset: process.env.CLOUDINARY_UPLOAD_PRESET,
},
          (error, uploaded) => {
            if (error) {
              reject(error);
              return;
            }

            resolve(uploaded);
          },
        );

        Readable.from([file.buffer]).pipe(uploadStream);
      });

      return {
        provider: 'CLOUDINARY',
        publicId: result.public_id,
        secureUrl: result.secure_url,
        mimeType: file.mimetype,
        bytes: result.bytes,
        width: result.width,
        height: result.height,
        originalFilename: file.originalname,
      };
    } catch (error) {
  const detail =
    error &&
    typeof error === 'object' &&
    'message' in error
      ? String(error.message)
      : typeof error === 'string'
        ? error
        : JSON.stringify(error);

  this.logger.error(`Cloudinary no pudo subir la foto: ${detail}`);

  throw new ServiceUnavailableException(
    'No se pudo subir la fotografía. Revisa la configuración de Cloudinary.',
  );
}
  }

  async remove(publicId: string, type: 'upload' | 'authenticated' = 'upload'): Promise<void> {
    await cloudinary.uploader.destroy(publicId, {
      resource_type: 'image',
      type,
    });
  }

  async uploadEventImage(file: Express.Multer.File): Promise<StoredAsset> {
    return this.uploadInFolder(file, 'gestion-ingresos/events', 'upload');
  }

  async uploadReceipt(file: Express.Multer.File): Promise<StoredAsset> {
    return this.uploadInFolder(file, 'gestion-ingresos/receipts', 'authenticated');
  }

  receiptUrl(publicId: string, mimeType: string): string {
    const format = mimeType === 'image/jpeg' ? 'jpg' : mimeType === 'image/png' ? 'png' : 'webp';
    return cloudinary.utils.private_download_url(publicId, format, { resource_type: 'image', type: 'authenticated', expires_at: Math.floor(Date.now() / 1000) + 300 });
  }

  private async uploadInFolder(file: Express.Multer.File, folder: string, type: 'upload' | 'authenticated'): Promise<StoredAsset> {
    try {
      const result = await new Promise<any>((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream({ folder, resource_type: 'image', type }, (error, uploaded) => error ? reject(error) : resolve(uploaded));
        Readable.from([file.buffer]).pipe(stream);
      });
      return { provider: 'CLOUDINARY', publicId: result.public_id, secureUrl: result.secure_url, mimeType: file.mimetype, bytes: result.bytes, width: result.width, height: result.height, originalFilename: file.originalname };
    } catch {
      throw new ServiceUnavailableException('No se pudo guardar el archivo en Cloudinary.');
    }
  }
}

export type StoredAsset = {
  provider: 'CLOUDINARY'; publicId: string; secureUrl: string; mimeType: string;
  bytes: number; width?: number; height?: number; originalFilename: string;
};

export abstract class StorageService {
  abstract uploadProfile(file: Express.Multer.File): Promise<StoredAsset>;
  abstract uploadEventImage(file: Express.Multer.File): Promise<StoredAsset>;
  abstract uploadReceipt(file: Express.Multer.File): Promise<StoredAsset>;
  abstract receiptUrl(publicId: string, mimeType: string): string;
  abstract remove(publicId: string, type?: 'upload' | 'authenticated'): Promise<void>;
}

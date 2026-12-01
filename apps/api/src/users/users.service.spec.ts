import { UsersService } from './users.service';

describe('UsersService profile photo storage', () => {
  it('stores the Cloudinary URL as a media asset reference, not Base64 content', async () => {
    const secureUrl = 'https://res.cloudinary.com/uma/image/upload/profile/photo.jpg';
    const uploaded = {
      provider: 'CLOUDINARY' as const,
      publicId: 'profile/photo',
      secureUrl,
      mimeType: 'image/jpeg',
      bytes: 128,
      originalFilename: 'photo.jpg',
    };
    const tx = {
      media_assets: { create: jest.fn().mockResolvedValue({ id: 42n }) },
      users: { update: jest.fn().mockResolvedValue({}) },
    };
    const prisma = {
      users: {
        findUnique: jest.fn()
          .mockResolvedValueOnce({ id: 7n, media_assets_users_profile_photo_asset_idTomedia_assets: null })
          .mockResolvedValueOnce({
            id: 7n,
            first_name: 'Ana',
            last_name: 'Pérez',
            email: 'ana@example.com',
            document_number: '1234567',
            phone: '70000000',
            status: 'ACTIVE',
            global_role: 'USER',
            media_assets_users_profile_photo_asset_idTomedia_assets: { id: 42n, url: secureUrl, mime_type: 'image/jpeg' },
          }),
      },
      $transaction: jest.fn(async (callback: (client: typeof tx) => unknown) => callback(tx)),
    };
    const storage = {
      uploadProfile: jest.fn().mockResolvedValue(uploaded),
      remove: jest.fn().mockResolvedValue(undefined),
    };
    const service = new UsersService(prisma as never, storage as never);

    const profile = await service.updatePhoto(7n, { buffer: Buffer.from('image'), originalname: 'photo.jpg' } as Express.Multer.File);

    expect(storage.uploadProfile).toHaveBeenCalledTimes(1);
    expect(tx.media_assets.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ provider: 'CLOUDINARY', url: secureUrl, uploaded_by: 7n }),
    });
    expect(tx.media_assets.create.mock.calls[0][0].data).not.toHaveProperty('base64');
    expect(profile.photo?.url).toBe(secureUrl);
  });
});

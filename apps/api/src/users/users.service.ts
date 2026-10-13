import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { UpdateProfileDto } from './users.dto';
import { serialize } from '../common/serialize';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService, private readonly storage: StorageService) {}
  async profile(id: bigint) {
    const user = await this.prisma.users.findUnique({ where:{id}, select:{ id:true,first_name:true,last_name:true,email:true,document_number:true,phone:true,status:true,global_role:true,
      media_assets_users_profile_photo_asset_idTomedia_assets:{select:{id:true,url:true,mime_type:true,original_filename:true}} } });
    if (!user) throw new NotFoundException('Usuario no encontrado.');
    return serialize({ id:user.id, firstName:user.first_name,lastName:user.last_name,email:user.email,documentNumber:user.document_number,phone:user.phone,status:user.status,globalRole:user.global_role,photo:user.media_assets_users_profile_photo_asset_idTomedia_assets });
  }
  async update(id: bigint, dto: UpdateProfileDto) {
    await this.prisma.users.update({ where:{id}, data:{ first_name:dto.firstName?.trim(), last_name:dto.lastName?.trim(), phone:dto.phone?.trim(), updated_at:new Date() } });
    return this.profile(id);
  }
  async updatePhoto(id: bigint, file?: Express.Multer.File) {
    if (!file) throw new NotFoundException('Selecciona una fotografía.');
    const old = await this.prisma.users.findUnique({ where:{id}, include:{media_assets_users_profile_photo_asset_idTomedia_assets:true} });
    if (!old) throw new NotFoundException('Usuario no encontrado.');
    const uploaded = await this.storage.uploadProfile(file);
    try {
      await this.prisma.$transaction(async tx => {
        const asset = await tx.media_assets.create({ data:{ provider:uploaded.provider,public_id:uploaded.publicId,url:uploaded.secureUrl,mime_type:uploaded.mimeType,size_bytes:BigInt(uploaded.bytes),uploaded_by:id,original_filename:uploaded.originalFilename,width:uploaded.width,height:uploaded.height,resource_type:'image' } });
        await tx.users.update({ where:{id}, data:{profile_photo_asset_id:asset.id,updated_at:new Date()} });
      });
    } catch (error) { await this.storage.remove(uploaded.publicId).catch(()=>undefined); throw error; }
    const oldAsset = old.media_assets_users_profile_photo_asset_idTomedia_assets;
    if (oldAsset) await this.storage.remove(oldAsset.public_id).catch(()=>undefined);
    return this.profile(id);
  }
}

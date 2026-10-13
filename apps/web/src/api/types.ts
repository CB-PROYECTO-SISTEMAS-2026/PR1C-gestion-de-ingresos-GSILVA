export type EventAsset={url:string;mime_type:string};
export type PublicEvent={id:string;name:string;description?:string;start_at:string;end_at:string;location?:string;max_capacity:number;access_mode:string;status:string;organizations:{id:string;name:string};media_assets_events_banner_asset_idTomedia_assets?:EventAsset;media_assets_events_logo_asset_idTomedia_assets?:EventAsset};
export type Assignment={id:string;role:string;scope?:string;status:string;start_date:string;end_date?:string;events:{id:string;name:string;start_at:string;end_at:string;location?:string;status:string;access_mode:string}};
export type User={id:string;firstName:string;lastName:string;email:string;documentNumber?:string;phone?:string;status:string;globalRole:string;photo?:{id:string;url:string;mime_type:string}};
export type Session={user:User;assignments:Assignment[];currentAssignment:Assignment|null;requiresEventSelection:boolean;homeRoute:string};
export type Profile=User;

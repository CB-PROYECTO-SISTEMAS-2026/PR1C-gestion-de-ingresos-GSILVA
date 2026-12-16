export type EventAsset={url:string;mime_type:string};
export type PublicEventDay={id:string;day_date:string;name?:string|null;start_at:string;end_at:string};
export type PublicTicketType={id:string;name:string;description?:string|null;price:string;quota?:number|null;day_ids?:string[];full_pass?:boolean};
export type PublicEvent={id:string;name:string;description?:string;start_at:string;end_at:string;location?:string;venue_name?:string;address?:string;latitude?:string|null;longitude?:string|null;primary_color?:string|null;accent_color?:string|null;max_capacity:number;access_mode:string;status:string;on_sale?:boolean;points_expire_at?:string|null;price_from?:string|null;organizations:{id:string;name:string};event_days?:PublicEventDay[];ticket_types?:PublicTicketType[];media_assets_events_banner_asset_idTomedia_assets?:EventAsset;media_assets_events_logo_asset_idTomedia_assets?:EventAsset};
/** Estado operativo de una asignación: ACTIVE en horario, UPCOMING próxima, ENDED terminada, ALWAYS sin ventana (negocio). */
export type OperationState='ACTIVE'|'UPCOMING'|'ENDED'|'ALWAYS';
export type OperationWindow={dayId:string|null;label:string;from:string;until:string};
export type OperationInfo={state:OperationState;message:string|null;currentUntil:string|null;nextFrom:string|null;lastUntil:string|null;windows:OperationWindow[]};
export type Assignment={id:string;role:string;scope?:string;status:string;start_date:string;end_date?:string;can_pay_settlements?:boolean;active_from?:string|null;active_until?:string|null;coverage?:{dayIds:string[];custom:boolean};operation?:OperationInfo;openCash?:boolean;events:{id:string;name:string;start_at:string;end_at:string;location?:string;venue_name?:string|null;status:string;access_mode:string;days?:number;primary_color?:string|null;accent_color?:string|null;media_assets_events_banner_asset_idTomedia_assets?:EventAsset|null;media_assets_events_logo_asset_idTomedia_assets?:EventAsset|null}};
export type User={id:string;firstName:string;lastName:string;email:string;documentNumber?:string;phone?:string;status:string;globalRole:string;photo?:{id:string;url:string;mime_type:string}};
/** Capacidades calculadas por el backend; `attendeeModules` habilita compras, entradas y billetera. */
export type Capabilities={attendeeModules:boolean};
/** Perfil incompleto: cuentas anteriores al CI obligatorio o sin fotografía. */
export type ProfileStatus={documentMissing:boolean;photoMissing:boolean;photoRequired:boolean};
export type Session={user:User;profile?:ProfileStatus;assignments:Assignment[];currentAssignment:Assignment|null;requiresEventSelection:boolean;homeRoute:string;capabilities:Capabilities;serverTime?:string};
export type PhotoPolicy={locked:boolean;reason:string|null;event:{id:string;name:string;start_at:string}|null;exceptionUntil:string|null};
export type Profile=User&{photoPolicy?:PhotoPolicy};

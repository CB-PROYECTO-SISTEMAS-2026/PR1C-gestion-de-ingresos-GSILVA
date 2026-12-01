export class ApiError extends Error { constructor(public status:number,message:string,public details?:unknown){super(message);} }
const API_URL=import.meta.env.VITE_API_URL||'/api';
export async function api<T>(path:string,init:RequestInit={}):Promise<T>{
  const method=(init.method||'GET').toUpperCase();
  const changesState=!['GET','HEAD','OPTIONS'].includes(method);
  if(changesState&&typeof navigator!=='undefined'&&!navigator.onLine)throw new ApiError(0,'Sin conexión: conecta el dispositivo antes de confirmar esta operación.');
  const isForm=init.body instanceof FormData;
  let response:Response;
  try{response=await fetch(`${API_URL}${path}`,{...init,credentials:'include',headers:{...(isForm?{}:{'Content-Type':'application/json'}),...init.headers}});}
  catch(error){if(changesState)throw new ApiError(0,'No se recibió confirmación del servidor. Verifica la conexión antes de volver a intentar.');throw error;}
  const body=await response.json().catch(()=>({message:'Respuesta inválida del servidor.'}));
  if(!response.ok){const message=Array.isArray(body.message)?body.message[0]:body.message||'No se pudo completar la solicitud.';throw new ApiError(response.status,message,body);}
  return body as T;
}

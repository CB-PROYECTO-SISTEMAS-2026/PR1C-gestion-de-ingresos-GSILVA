import { useMutation,useQuery,useQueryClient } from '@tanstack/react-query';
import { api } from './client';
import type {Assignment,Profile,PublicEvent,Session} from './types';
export const keys={me:['auth','me'] as const,events:['public','events'] as const,event:(id:string)=>['public','events',id] as const,profile:['profile'] as const,assignments:['assignments'] as const};
export const useCurrentUser=()=>useQuery({queryKey:keys.me,queryFn:()=>api<Session>('/auth/me'),retry:false});
export const usePublicEvents=()=>useQuery({queryKey:keys.events,queryFn:()=>api<PublicEvent[]>('/public/events')});
export const usePublicEvent=(id:string)=>useQuery({queryKey:keys.event(id),queryFn:()=>api<PublicEvent>(`/public/events/${id}`),enabled:!!id});
export const useProfile=()=>useQuery({queryKey:keys.profile,queryFn:()=>api<Profile>('/users/me')});
export const useAssignments=()=>useQuery({queryKey:keys.assignments,queryFn:()=>api<Assignment[]>('/assignments/me')});
export function useLogin(){const q=useQueryClient();return useMutation({mutationFn:(data:{email:string;password:string})=>api<Session>('/auth/login',{method:'POST',body:JSON.stringify(data)}),onSuccess:s=>q.setQueryData(keys.me,s)});}
export function useRegister(){const q=useQueryClient();return useMutation({mutationFn:(data:FormData)=>api<Session>('/auth/register',{method:'POST',body:data}),onSuccess:s=>q.setQueryData(keys.me,s)});}
export function useLogout(){const q=useQueryClient();return useMutation({mutationFn:()=>api<{message:string}>('/auth/logout',{method:'POST'}),onSuccess:()=>q.clear()});}
export const useForgotPassword=()=>useMutation({mutationFn:(email:string)=>api<{message:string}>('/auth/forgot-password',{method:'POST',body:JSON.stringify({email})})});
export const useResetPassword=()=>useMutation({mutationFn:(data:{token:string;password:string;confirmPassword:string})=>api<{message:string}>('/auth/reset-password',{method:'POST',body:JSON.stringify(data)})});
export function useSelectContext(){const q=useQueryClient();return useMutation({mutationFn:(assignmentId:string)=>api<Session>('/auth/context',{method:'POST',body:JSON.stringify({assignmentId})}),onSuccess:s=>q.setQueryData(keys.me,s)});}
export function useUpdateProfile(){const q=useQueryClient();return useMutation({mutationFn:(data:{firstName?:string;lastName?:string;phone?:string})=>api<Profile>('/users/me',{method:'PATCH',body:JSON.stringify(data)}),onSuccess:p=>{q.setQueryData(keys.profile,p);q.invalidateQueries({queryKey:keys.me});}});}
export function useUpdatePhoto(){const q=useQueryClient();return useMutation({mutationFn:(photo:File)=>{const f=new FormData();f.set('photo',photo);return api<Profile>('/users/me/photo',{method:'PATCH',body:f});},onSuccess:p=>{q.setQueryData(keys.profile,p);q.invalidateQueries({queryKey:keys.me});}});}

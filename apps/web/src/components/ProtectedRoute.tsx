import type {ReactNode} from 'react';
import {Navigate,useLocation} from 'react-router-dom';
import {useCurrentUser} from '../api/queries';
import {State} from './ui';
export function ProtectedRoute({children,allowSelection=true}:{children:ReactNode;allowSelection?:boolean}){const{data,isLoading,isError}=useCurrentUser();const location=useLocation();if(isLoading)return <State/>;if(isError||!data)return <Navigate to={`/login?return=${encodeURIComponent(location.pathname)}`} replace/>;if(allowSelection&&data.user.globalRole!=='ADMIN'&&data.requiresEventSelection&&location.pathname!='/select-event')return <Navigate to="/select-event" replace/>;return children;}
export function RoleGuard({path,children}:{path:string;children:ReactNode}){const{data}=useCurrentUser();if(!data)return null;if(data.homeRoute!==path)return <Navigate to={data.requiresEventSelection?'/select-event':data.homeRoute} replace/>;return children;}

/** Compras, entradas y billetera: solo cuentas de asistente. La API aplica la misma regla con `AttendeeModulesGuard`. */
export function AttendeeRoute({children}:{children:ReactNode}){const{data}=useCurrentUser();if(!data)return null;if(!data.capabilities?.attendeeModules)return <Navigate to={data.requiresEventSelection?'/select-event':data.homeRoute} replace/>;return children;}

export function AssignmentRoute({children,role,scope}:{children:ReactNode;role:string;scope?:string}){const{data}=useCurrentUser();if(!data)return null;const assignment=data.currentAssignment;if(data.user.globalRole==='ADMIN'||assignment?.role!==role||(scope&&assignment?.scope!==scope&&assignment?.scope!=='AMBOS'))return <Navigate to={data.requiresEventSelection?'/select-event':data.homeRoute} replace/>;return children;}

export function AdminRoute({children}:{children:ReactNode}){const{data}=useCurrentUser();if(!data)return null;return data.user.globalRole==='ADMIN'?children:<Navigate to={data.requiresEventSelection?'/select-event':data.homeRoute} replace/>;}

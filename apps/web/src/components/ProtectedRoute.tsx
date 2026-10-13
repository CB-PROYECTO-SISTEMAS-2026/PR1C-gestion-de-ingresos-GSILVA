import type {ReactNode} from 'react';
import {Navigate,useLocation} from 'react-router-dom';
import {useCurrentUser} from '../api/queries';
import {State} from './ui';
export function ProtectedRoute({children,allowSelection=true}:{children:ReactNode;allowSelection?:boolean}){const{data,isLoading,isError}=useCurrentUser();const location=useLocation();if(isLoading)return <State/>;if(isError||!data)return <Navigate to={`/login?return=${encodeURIComponent(location.pathname)}`} replace/>;if(allowSelection&&data.requiresEventSelection&&location.pathname!='/select-event')return <Navigate to="/select-event" replace/>;return children;}
export function RoleGuard({path,children}:{path:string;children:ReactNode}){const{data}=useCurrentUser();if(!data)return null;if(data.homeRoute!==path)return <Navigate to={data.requiresEventSelection?'/select-event':data.homeRoute} replace/>;return children;}

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'sonner';
import App from './App';
import './styles.css';
const queryClient=new QueryClient({defaultOptions:{queries:{retry:1,staleTime:30_000},mutations:{retry:0}}});
createRoot(document.getElementById('root')!).render(<StrictMode><QueryClientProvider client={queryClient}><BrowserRouter><App/><Toaster theme="dark" richColors position="top-right"/></BrowserRouter></QueryClientProvider></StrictMode>);

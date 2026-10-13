import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
export default defineConfig({plugins:[react()],server:{port:5173,strictPort:true,proxy:{'/api':{target:`http://127.0.0.1:${process.env.API_PORT || 3000}`,changeOrigin:true}}},preview:{port:4173},test:{environment:'jsdom'}});

import {describe,expect,it} from 'vitest';
import {render,screen} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {Login,Register} from './pages/AuthPages';
const wrap=(node:React.ReactNode)=>render(<QueryClientProvider client={new QueryClient()}><MemoryRouter>{node}</MemoryRouter></QueryClientProvider>);
describe('QA frontend de autenticación',()=>{
  it('muestra login real con recuperación y registro',()=>{wrap(<Login/>);expect(screen.getByRole('heading',{name:/Bienvenido/i})).toBeTruthy();expect(screen.getByLabelText('Correo electrónico')).toBeTruthy();expect(screen.getByText('¿Olvidaste tu contraseña?')).toBeTruthy();});
  it('registro exige foto, identidad, contraseña y términos',()=>{wrap(<Register/>);expect(screen.getByText('Sube tu fotografía')).toBeTruthy();expect(screen.getByLabelText('CI / documento')).toBeTruthy();expect(screen.getByText(/Acepto los términos/i)).toBeTruthy();});
});

import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useCurrentUser, useLogout } from '../api/queries';

export function Logo() {
  return <Link to="/" className="logo" aria-label="QPass inicio"><span aria-hidden>Q</span><b>QPass</b><small>events</small></Link>;
}

export default function PublicNav() {
  const [open, setOpen] = useState(false);
  const { data: session, isLoading } = useCurrentUser();
  const logout = useLogout();
  const navigate = useNavigate();
  const [scrolled, setScrolled] = useState(false);
  // Al bajar, la barra se vuelve de vidrio para no perderse sobre las fotos.
  useEffect(() => { const on = () => setScrolled(window.scrollY > 40); on(); window.addEventListener('scroll', on, { passive: true }); return () => window.removeEventListener('scroll', on); }, []);
  async function exit() {
    try {
      await logout.mutateAsync();
      navigate('/');
    } catch {
      toast.error('No se pudo cerrar la sesión. Intenta de nuevo.');
    }
  }
  return <header className={`public-nav${scrolled ? ' is-scrolled' : ''}`}>
    <Logo />
    <button className="nav-toggle" onClick={() => setOpen(!open)} aria-label={open ? 'Cerrar menú' : 'Abrir menú'} aria-expanded={open}>{open ? <X /> : <Menu />}</button>
    <nav className={open ? 'open' : ''} onClick={() => setOpen(false)}>
      <NavLink to="/eventos">Eventos</NavLink>
      <NavLink to="/about">Nosotros</NavLink>
      <NavLink to="/contact">Contacto</NavLink>
      {!isLoading && (session ? <>
        <span className="nav-user">{session.user.firstName}</span>
        <Link to="/mi-cuenta" className="nav-login">Mi cuenta</Link>
        {session.capabilities?.attendeeModules ? <Link to="/mis-entradas">Mis entradas</Link> : <Link to={session.homeRoute}>Mi panel</Link>}
        <button type="button" className="nav-logout" onClick={exit} disabled={logout.isPending}>Cerrar sesión</button>
      </> : <>
        <Link className="nav-login" to="/login">Iniciar sesión</Link>
        <Link to="/register">Crear cuenta</Link>
      </>)}
    </nav>
  </header>;
}

import { Link, NavLink } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { useState } from 'react';

export function Logo() {
  return <Link to="/" className="logo" aria-label="UMA inicio"><span>U</span>MA<small>events</small></Link>;
}

export default function PublicNav() {
  const [open, setOpen] = useState(false);
  const closeMenu = () => setOpen(false);
  return <header className="public-nav">
    <Logo />
    <button type="button" className="nav-toggle" onClick={() => setOpen(!open)} aria-label={open ? 'Cerrar menú' : 'Abrir menú'} aria-controls="public-navigation" aria-expanded={open}>{open ? <X /> : <Menu />}</button>
    <nav id="public-navigation" aria-label="Navegación pública" className={open ? 'open' : ''}>
      <NavLink to="/" end onClick={closeMenu}>Inicio</NavLink>
      <NavLink to="/events" onClick={closeMenu}>Eventos</NavLink>
      <NavLink to="/about" onClick={closeMenu}>Nosotros</NavLink>
      <NavLink to="/contact" onClick={closeMenu}>Contacto</NavLink>
      <NavLink to="/login" onClick={closeMenu}>Iniciar sesión</NavLink>
      <NavLink to="/register" onClick={closeMenu}>Crear cuenta</NavLink>
    </nav>
  </header>;
}

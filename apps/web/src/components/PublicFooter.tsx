import { Link } from 'react-router-dom';

export default function PublicFooter() {
  return <footer className="footer">
    <div><span className="footer-logo">UMA</span><p>Experiencias conectadas.<br />Momentos inolvidables.</p></div>
    <div><b>Explora</b><Link to="/">Inicio</Link></div>
    <div><b>Información</b><Link to="/about">Nosotros</Link><Link to="/contact">Contacto</Link></div>
    <div><b>Producto</b><span>Cochabamba · Bolivia</span><span>© 2026 UMA</span></div>
  </footer>;
}

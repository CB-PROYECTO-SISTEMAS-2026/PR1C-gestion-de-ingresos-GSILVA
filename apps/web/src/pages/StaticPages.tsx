import PublicNav from '../components/PublicNav';
import PublicFooter from '../components/PublicFooter';

export function About(){return <><PublicNav/><main className="public-page static-page"><span>NUESTRA IDEA</span><h1>La tecnología desaparece.<br/><em>La experiencia permanece.</em></h1><p>UMA crea una capa operativa para eventos más fluidos, seguros y memorables. En Sprint 1 conectamos identidad, perfiles, personal por evento y una agenda pública real.</p></main><PublicFooter/></>}
export function Contact(){return <><PublicNav/><main className="public-page static-page"><span>CONTACTO</span><h1>Hagamos que<br/><em>todo fluya.</em></h1><p>Escríbenos para recibir información sobre Gestión de Ingresos UMA.</p><a className="button" href="mailto:contacto@uma.bo">contacto@uma.bo</a></main><PublicFooter/></>}

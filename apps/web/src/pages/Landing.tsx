import {useLayoutEffect,useRef} from 'react';
import {Link} from 'react-router-dom';
import gsap from 'gsap';
import {ScrollTrigger} from 'gsap/ScrollTrigger';
import {ArrowDown,ArrowRight,ScanLine,Ticket,DoorOpen,WalletCards,ShoppingBag,Undo2} from 'lucide-react';
import PublicNav from '../components/PublicNav';
import EventCard from '../components/EventCard';
import {usePublicEvents} from '../api/queries';
import {State} from '../components/ui';

gsap.registerPlugin(ScrollTrigger);

const steps=[
  ['01','Descubre tu evento','Encuentra experiencias creadas para quedarse en la memoria.'],
  ['02','Compra tu entrada','Un flujo directo y transparente, sin fricción innecesaria.'],
  ['03','Accede mediante QR','Tu entrada lista para cruzar la puerta en segundos.'],
  ['04','Disfruta sin efectivo','Una experiencia conectada de principio a fin.']
];

const orbit=[
  ['ENTRADA',Ticket],
  ['ACCESO',DoorOpen],
  ['RECARGA',WalletCards],
  ['COMPRA',ShoppingBag],
  ['DEVOLUCIÓN',Undo2]
];

export default function Landing(){
  const root=useRef<HTMLDivElement>(null);
  const{data:events,isLoading,isError}=usePublicEvents();

  useLayoutEffect(()=>{
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    if(reduced)return;
    const compact=matchMedia('(max-width: 900px)').matches;

    const ctx=gsap.context(()=>{
      gsap.timeline({defaults:{ease:'power3.out'}})
        .from('.hero-ambient',{opacity:0,duration:.7})
        .from('.hero-stage',{opacity:0,scale:1.08,duration:1.2},'-.4')
        .from('.hero-kicker,.hero-title span,.hero-sub,.hero-actions',{
          opacity:0,y:36,stagger:.09,duration:.8
        },'-.7')
        .from('.hero-ui-card',{opacity:0,y:35,stagger:.12,duration:.65},'-.55');

      if(compact)return;

      gsap.to('.hero-ambient',{
        yPercent:10,
        scale:1.03,
        force3D:true,
        ease:'none',
        scrollTrigger:{
          trigger:'.hero',
          start:'top top',
          end:'bottom top',
          scrub:.9
        }
      });

      gsap.to('.hero-stage',{
        yPercent:14,
        scale:1.045,
        force3D:true,
        ease:'none',
        scrollTrigger:{
          trigger:'.hero',
          start:'top top',
          end:'bottom top',
          scrub:.7
        }
      });

      gsap.to('.hero-foreground',{
        yPercent:-12,
        scale:1.05,
        force3D:true,
        ease:'none',
        scrollTrigger:{
          trigger:'.hero',
          start:'top top',
          end:'bottom top',
          scrub:.7
        }
      });

      gsap.fromTo('.expansion-frame',
        {scaleX:.84,scaleY:.94,borderRadius:'36px'},
        {
          scaleX:1,
          scaleY:1,
          borderRadius:'0px',
          ease:'none',
          scrollTrigger:{
            trigger:'.expansion',
            start:'top 85%',
            end:'bottom 40%',
            scrub:1.1
          }
        }
      );

      const storySteps=gsap.utils.toArray<HTMLElement>('.story-step');
      const story=gsap.timeline({scrollTrigger:{trigger:'.story',start:'top top',end:'bottom bottom',scrub:.7}});
      storySteps.forEach((el,i)=>{
        if(i)gsap.set(el,{opacity:.28});
        if(i){story.to(storySteps[i-1],{opacity:.28,duration:1},i).to(el,{opacity:1,duration:1},i);}
      });

      gsap.to('.story-visual-core',{
        rotate:8,
        scale:1.12,
        yPercent:-6,
        ease:'none',
        scrollTrigger:{
          trigger:'.story',
          start:'top top',
          end:'bottom bottom',
          scrub:1
        }
      });

      gsap.from('.orbit-item',{
        opacity:0,
        scale:.4,
        y:30,
        stagger:.12,
        scrollTrigger:{
          trigger:'.qr-scene',
          start:'top 60%',
          end:'center center',
          scrub:1
        }
      });

      gsap.fromTo('.qr-device',
        {scale:.7,y:110},
        {
          scale:1,
          y:0,
          ease:'none',
          scrollTrigger:{
            trigger:'.qr-scene',
            start:'top bottom',
            end:'center 45%',
            scrub:1.1
          }
        }
      );

      gsap.utils.toArray<HTMLElement>('.reveal').forEach(el=>
        gsap.from(el,{
          opacity:0,
          y:40,
          duration:.8,
          scrollTrigger:{trigger:el,start:'top 86%'}
        })
      );
    },root);

    return()=>ctx.revert();
  },[]);

  return <div ref={root} className="landing"><PublicNav/><main>
    <section className="hero">
      <div className="hero-ambient"/>
      <div className="hero-stage"/>
      <div className="hero-grid"/>
      <div className="hero-foreground"><i/><i/><i/><i/><i/><i/></div>
      <div className="hero-ui-card hero-ui-ticket" aria-hidden="true"><span>UMA / LIVE PASS</span><strong>NEON PULSE</strong><small>ACCESO · QR ACTIVO</small><Ticket size={24}/></div>
      <div className="hero-ui-card hero-ui-status" aria-hidden="true"><i/><span>EXPERIENCIA CONECTADA</span><strong>01 — 04</strong></div>
      <div className="hero-content">
        <span className="hero-kicker"><i/> EVENTOS QUE SE SIENTEN</span>
        <h1 className="hero-title">
          <span>TU EVENTO.</span>
          <span>UNA EXPERIENCIA</span>
          <span className="gradient-text">SIN EFECTIVO.</span>
        </h1>
        <p className="hero-sub">Entradas, acceso y operación conectados para que lo único que importe sea vivir el momento.</p>
        <div className="hero-actions">
          <Link className="button" to="/eventos">Explorar eventos <ArrowRight size={18}/></Link>
          <a className="text-link" href="#como-funciona">Cómo funciona <ArrowDown size={16}/></a>
        </div>
      </div>
      <div className="scroll-cue"><span>SCROLL TO ENTER</span><i/></div>
    </section>

    <section className="events-showcase">
      <div className="section-head reveal">
        <div><span>PRÓXIMAMENTE</span><h2>Eventos que ya<br/>están llamando.</h2></div>
        <Link to="/eventos">Ver todos <ArrowRight/></Link>
      </div>
      {isLoading?<State/>:isError?<State type="error">No pudimos cargar los eventos en este momento.</State>:events?.length?
        <div className="event-grid">{events.slice(0,3).map(event=><EventCard key={event.id} event={event}/>)}</div>:
        <State type="empty">Los próximos eventos aparecerán aquí en cuanto sean publicados.</State>}
    </section>

    <section id="como-funciona" className="story">
      <div className="story-sticky">
        <div className="section-label">ASÍ FUNCIONA <span>04 PASOS</span></div>
        <div className="story-grid">
          <div className="story-copy">
            {steps.map(([n,title,copy])=><article className="story-step" key={n}>
              <b>{n}</b>
              <div><h3>{title}</h3><p>{copy}</p></div>
            </article>)}
          </div>
          <div className="story-visual">
            <div className="story-orbit one"/>
            <div className="story-orbit two"/>
            <div className="story-visual-core"><ScanLine/><span>UMA PASS</span><strong>READY</strong></div>
          </div>
        </div>
      </div>
    </section>

    <section className="expansion">
      <div className="expansion-frame">
        <img src="/assets/hero-stage.png" alt="Festival nocturno iluminado" width="1672" height="941" loading="lazy"/>
        <div className="expansion-overlay">
          <span>NEON PULSE</span>
          <h2>El evento empieza<br/>antes de la puerta.</h2>
        </div>
      </div>
    </section>

    <section className="qr-scene">
      <div className="qr-glow"/>
      <div className="qr-heading reveal">
        <span>TODO CONECTADO</span>
        <h2>UNA EXPERIENCIA.<br/><em>UN SOLO QR.</em></h2>
      </div>
      <img className="qr-device" src="/assets/qr-device.png" alt="Teléfono y pulsera con pase QR" width="1024" height="1536" loading="lazy"/>
      {orbit.map(([label,Icon],i)=><div key={label as string} className={`orbit-item orbit-${i}`}>
        <Icon size={18}/>{label as string}
      </div>)}
    </section>

    <section className="manifest reveal">
      <p>DISEÑADO PARA CADA MOMENTO.</p>
      <h2>Menos fricción.<br/><em>Más experiencia.</em></h2>
      <div className="manifest-line"/>
      <span>Entradas, acceso y pagos bajo un flujo seguro, con verificación real en cada paso.</span>
    </section>

    <section className="final-cta">
      <div className="cta-rings"/>
      <span>LA SIGUIENTE HISTORIA PUEDE SER TUYA</span>
      <h2>TU PRÓXIMA<br/><em>EXPERIENCIA</em><br/>EMPIEZA AQUÍ.</h2>
      <Link className="button button-large" to="/eventos">EXPLORAR EVENTOS <ArrowRight/></Link>
    </section>
  </main>

  <footer className="footer">
    <div><span className="footer-logo">UMA</span><p>Experiencias conectadas.<br/>Momentos inolvidables.</p></div>
    <div><b>Explora</b><Link to="/events">Eventos</Link><Link to="/about">Nosotros</Link></div>
    <div><b>Cuenta</b><Link to="/login">Ingresar</Link><Link to="/register">Crear cuenta</Link></div>
    <div><b>Producto</b><span>Cochabamba · Bolivia</span><span>© 2026 UMA</span></div>
  </footer>
  </div>
}

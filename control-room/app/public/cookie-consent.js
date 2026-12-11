(() => {
  const KEY="takatak-cookie-consent-v1";
  let consent=null;
  try{consent=JSON.parse(localStorage.getItem(KEY)||"null");}catch{}
  const lang=()=>{try{return localStorage.getItem("takatak-language")||((navigator.language||"fr").slice(0,2));}catch{return "fr";}};
  const words={
    fr:{title:"Préférences de confidentialité",body:"Les cookies essentiels assurent la connexion sécurisée. Aucun outil d’analyse ou de publicité n’est chargé. Vous pouvez accepter ou refuser les traceurs facultatifs.",accept:"Accepter les facultatifs",reject:"Refuser les facultatifs",privacy:"Politique de confidentialité"},
    en:{title:"Privacy preferences",body:"Essential cookies keep your session secure. No analytics or advertising tools are loaded. You can accept or reject optional trackers.",accept:"Accept optional",reject:"Reject optional",privacy:"Privacy policy"},
    es:{title:"Preferencias de privacidad",body:"Las cookies esenciales protegen tu sesión. No se cargan herramientas de análisis ni publicidad. Puedes aceptar o rechazar los rastreadores opcionales.",accept:"Aceptar opcionales",reject:"Rechazar opcionales",privacy:"Política de privacidad"}
  };
  const current=()=>words[lang()]||words.fr;
  window.takatakLoadOptional=(loader)=>{if(consent?.optional===true&&typeof loader==="function")loader();};
  function save(optional){consent={essential:true,optional,updatedAt:new Date().toISOString(),policy:"2026-12-09"};try{localStorage.setItem(KEY,JSON.stringify(consent));}catch{}banner.remove();window.dispatchEvent(new CustomEvent("takatak:cookie-consent",{detail:consent}));}
  const banner=document.createElement("section");banner.id="cookie-consent";banner.setAttribute("aria-live","polite");
  const title=document.createElement("strong"),body=document.createElement("p"),link=document.createElement("a"),actions=document.createElement("div");
  const accept=document.createElement("button"),reject=document.createElement("button");
  link.href="/privacy";accept.type=reject.type="button";
  accept.addEventListener("click",()=>save(true));reject.addEventListener("click",()=>save(false));
  banner.append(title,body,link,actions);actions.append(accept,reject);
  function render(){const w=current();title.textContent=w.title;body.textContent=w.body;link.textContent=w.privacy;accept.textContent=w.accept;reject.textContent=w.reject;}
  render();
  window.addEventListener("takatak:language-change",render);
  if(!consent||consent.essential!==true)document.body.append(banner);
})();

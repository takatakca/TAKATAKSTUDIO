(() => {
  const dictionaries = {
    en: {
      "Salle de contrôle":"Control Room","Accès réservé. Chaque session est enregistrée : écrans et caméra.":"Authorized access only. Every session is recorded: screens and camera.",
      "Compte":"Account","Mot de passe":"Password","Recevoir mon code par texto":"Text me a sign-in code","Code reçu par texto":"Text message code","Entrer":"Sign in","Recommencer":"Start over",
      "Journal":"Activity log","Quitter":"Log out","Caméra…":"Camera…","Prendre":"Take","Libérer":"Release","Forcer":"Force release","Bloquer":"Lock","Notes":"Notes","Ajouter la note":"Add note",
      "Affichage":"View","Onglets":"Tabs","Personnalisé":"Custom","Arranger":"Arrange","Grille égale":"Equal grid","Partager la disposition":"Share layout","Disposition partagée":"Shared layout","Plein écran":"Fullscreen",
      "La caméra est arrêtée. Rechargez la page pour la rallumer : sans caméra, les écrans se libèrent.":"Camera stopped. Reload to turn it back on; screens are released without a camera.",
      "Autorisez la caméra pour travailler : chaque session est enregistrée (écran et caméra).":"Allow camera access to work: each session records the screen and camera.",
      "Confidentialité / Privacy":"Privacy","Retour / Back":"Back","Document provisoire — Draft, pending approval before activation.":"Draft policy — approval required before activation.",
      "Enregistrements":"Recordings","Gardés 30 jours sur le serveur, puis envoyés dans Google Drive et effacés du serveur.":"Kept on the server for 30 days, then archived to Google Drive and removed from the server."
    },
    es: {
      "Salle de contrôle":"Sala de control","Accès réservé. Chaque session est enregistrée : écrans et caméra.":"Acceso reservado. Cada sesión se graba: pantallas y cámara.",
      "Compte":"Cuenta","Mot de passe":"Contraseña","Recevoir mon code par texto":"Enviarme un código por SMS","Code reçu par texto":"Código recibido por SMS","Entrer":"Entrar","Recommencer":"Volver a empezar",
      "Journal":"Registro","Quitter":"Salir","Caméra…":"Cámara…","Prendre":"Tomar","Libérer":"Liberar","Forcer":"Forzar liberación","Bloquer":"Bloquear","Notes":"Notas","Ajouter la note":"Añadir nota",
      "Affichage":"Vista","Onglets":"Pestañas","Personnalisé":"Personalizado","Arranger":"Organizar","Grille égale":"Cuadrícula uniforme","Partager la disposition":"Compartir diseño","Disposition partagée":"Diseño compartido","Plein écran":"Pantalla completa",
      "La caméra est arrêtée. Rechargez la page pour la rallumer : sans caméra, les écrans se libèrent.":"La cámara está detenida. Recarga la página para activarla; sin cámara, se liberan las pantallas.",
      "Autorisez la caméra pour travailler : chaque session est enregistrée (écran et caméra).":"Permite el acceso a la cámara para trabajar: se graban la pantalla y la cámara.",
      "Confidentialité / Privacy":"Privacidad","Retour / Back":"Volver","Document provisoire — Draft, pending approval before activation.":"Política provisional — requiere aprobación antes de activarse.",
      "Enregistrements":"Grabaciones","Gardés 30 jours sur le serveur, puis envoyés dans Google Drive et effacés du serveur.":"Se conservan 30 días en el servidor, luego se archivan en Google Drive y se eliminan del servidor."
    }
  };
  const stored = (()=>{try{return localStorage.getItem("takatak-language");}catch{return null;}})();
  const browser = (navigator.languages?.[0] || navigator.language || "fr").slice(0,2).toLowerCase();
  let language = ["fr","en","es"].includes(stored) ? stored : (["fr","en","es"].includes(browser) ? browser : "fr");
  const original = new WeakMap(), translated = new WeakMap();
  function translateNode(node) {
    if(node.nodeType!==Node.TEXT_NODE)return;
    const current=node.nodeValue;
    if(!current.trim())return;
    const source=translated.has(node)&&translated.get(node)===current?(original.get(node)||current):current;
    original.set(node,source);
    const key=source.trim(),value=dictionaries[language]?.[key];
    if(value){const leading=source.match(/^\s*/)?.[0]||"",trailing=source.match(/\s*$/)?.[0]||"";node.nodeValue=leading+value+trailing;}else node.nodeValue=source;
    translated.set(node,node.nodeValue);
  }
  function apply() {
    document.documentElement.lang=language;
    const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
    while(walker.nextNode())translateNode(walker.currentNode);
    document.querySelectorAll("[title],[aria-label],[placeholder]").forEach(el=>{
      for(const attr of ["title","aria-label","placeholder"]){const v=el.getAttribute(attr);if(v&&dictionaries[language]?.[v])el.setAttribute(attr,dictionaries[language][v]);}
    });
    document.querySelectorAll("section[lang]").forEach(section=>{section.hidden=section.lang!==(language==="fr"?"fr":"en");});
  }
  const wrap=document.createElement("label");wrap.id="language-picker";wrap.setAttribute("aria-label","Language / Langue / Idioma");
  const select=document.createElement("select");select.setAttribute("aria-label","Language / Langue / Idioma");select.innerHTML='<option value="fr">FR</option><option value="en">EN</option><option value="es">ES</option>';select.value=language;wrap.append(select);
  select.addEventListener("change",()=>{language=select.value;try{localStorage.setItem("takatak-language",language);}catch{}apply();});
  const host=document.querySelector(".tools")||document.querySelector(".auth-card")||document.querySelector("main")||document.body;host.append(wrap);
  apply();
  new MutationObserver(records=>records.forEach(record=>{for(const node of record.addedNodes){if(node.nodeType===Node.TEXT_NODE)translateNode(node);else if(node.nodeType===Node.ELEMENT_NODE){const walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);while(walker.nextNode())translateNode(walker.currentNode);}}})).observe(document.body,{childList:true,subtree:true});
})();

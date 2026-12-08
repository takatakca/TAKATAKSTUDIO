const form=document.getElementById("privacy-request-form");
const status=document.getElementById("privacy-request-status");
const list=document.getElementById("my-privacy-requests");
async function loadMine(){
 const response=await fetch("/api/privacy/requests");
 if(response.status===401){status.textContent="Connectez-vous pour exercer vos droits / Sign in to exercise your rights.";return;}
 const data=await response.json().catch(()=>({requests:[]}));
 list.replaceChildren();
 for(const item of data.requests||[]){const li=document.createElement("li");li.textContent="#"+item.id+" — "+item.kind+" — "+item.status+" — "+new Date(Number(item.created_at)).toLocaleString();list.append(li);}
}
form?.addEventListener("submit",async event=>{
 event.preventDefault();status.textContent="Envoi… / Sending…";
 const data=Object.fromEntries(new FormData(form));
 const response=await fetch("/api/privacy/requests",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(data)});
 const result=await response.json().catch(()=>({}));
 status.textContent=response.ok?"Demande enregistrée / Request recorded (#"+result.id+").":"Connexion requise ou demande refusée / Sign in required or request refused.";
 if(response.ok){form.reset();await loadMine();}
});
loadMine();

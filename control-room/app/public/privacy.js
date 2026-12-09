// Rights requests on the policy page (identity = signed-in account + SMS code).
const form = document.getElementById("privacy-request-form");
const status = document.getElementById("privacy-request-status");
const list = document.getElementById("my-privacy-requests");
const KINDS = { access: "Accès", correction: "Rectification", deletion: "Suppression", withdrawal: "Retrait du consentement", objection: "Opposition", portability: "Copie" };
const STATES = { pending: "Reçue", in_review: "En traitement", resolved: "Réglée", rejected: "Refusée" };

async function loadMine() {
  const response = await fetch("/api/privacy/requests").catch(() => null);
  const signedIn = Boolean(response && response.status !== 401);
  form.hidden = !signedIn;
  document.getElementById("rights-mine").hidden = !signedIn;
  document.getElementById("rights-signin").hidden = signedIn;
  document.getElementById("rights-login").hidden = signedIn;
  if (!signedIn) return;
  const data = await response.json().catch(() => ({ requests: [] }));
  list.replaceChildren();
  for (const item of data.requests || []) {
    const li = document.createElement("li");
    const kind = document.createElement("strong");
    kind.textContent = KINDS[item.kind] || item.kind;
    const state = document.createElement("span");
    state.textContent = STATES[item.status] || item.status;
    li.append(`#${item.id} · `, kind, " · ", state, ` · ${new Date(Number(item.created_at)).toLocaleDateString()}`);
    list.append(li);
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  status.textContent = "Envoi…";
  const response = await fetch("/api/privacy/requests", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(Object.fromEntries(new FormData(form))),
  }).catch(() => null);
  if (response?.ok) {
    status.textContent = "Demande enregistrée. Le responsable vous répond dans les 30 jours.";
    form.reset();
    await loadMine();
  } else status.textContent = "La demande n'a pas pu être enregistrée. Vérifiez que vous êtes connecté et réessayez.";
});
loadMine();

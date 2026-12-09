// Supervisor queue for rights requests.
const list = document.getElementById("privacy-admin-list");
const status = document.getElementById("privacy-admin-status");
const KINDS = { access: "Accès", correction: "Rectification", deletion: "Suppression", withdrawal: "Retrait du consentement", objection: "Opposition", portability: "Copie" };
const STATES = { pending: "Reçue", in_review: "En traitement", resolved: "Réglée", rejected: "Refusée" };

async function load() {
  const response = await fetch("/api/admin/privacy/requests").catch(() => null);
  if (!response?.ok) {
    status.textContent = "Accès réservé aux superviseurs.";
    return;
  }
  const data = await response.json();
  list.replaceChildren();
  if (!data.requests.length) status.textContent = "Aucune demande pour l'instant.";
  for (const item of data.requests) {
    const li = document.createElement("li");
    const title = document.createElement("strong");
    title.textContent = `#${item.id} · ${item.username} · ${KINDS[item.kind] || item.kind} · ${new Date(Number(item.created_at)).toLocaleDateString()}`;
    const detail = document.createElement("p");
    detail.textContent = item.detail;
    const exportLink = document.createElement("a");
    exportLink.href = `/api/privacy/export?username=${encodeURIComponent(item.username)}`;
    exportLink.download = "";
    exportLink.textContent = "Télécharger les renseignements de ce compte";
    const select = document.createElement("select");
    select.setAttribute("aria-label", "État");
    for (const [value, label] of Object.entries(STATES)) select.add(new Option(label, value, false, value === item.status));
    const note = document.createElement("textarea");
    note.placeholder = "Note de traitement (obligatoire)";
    note.maxLength = 2000;
    note.value = item.review_note || "";
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Enregistrer";
    button.addEventListener("click", async () => {
      const saved = await fetch(`/api/admin/privacy/requests/${item.id}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: select.value, note: note.value }),
      }).catch(() => null);
      status.textContent = saved?.ok ? "Mise à jour enregistrée." : "Écrivez une note de traitement avant d'enregistrer.";
      if (saved?.ok) load();
    });
    li.append(title, detail, exportLink, select, note, button);
    list.append(li);
  }
}
load();

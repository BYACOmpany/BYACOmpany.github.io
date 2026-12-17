/* Logique partagée de l'écran de réveil Linx (27/09/2026).
   Une seule copie pour toutes les pages — voir reveil.css pour le même
   principe côté style. Chaque page définit `window.LINX_CIBLE` avant de
   charger ce script (voir lab/index.html, med/index.html, etc.) ; la
   page générique (index.html) retombe sur `?cible=` puis sur LAB par
   défaut, pour rester compatible avec les raccourcis déjà distribués. */
(() => {
  const CIBLE_PAR_DEFAUT = "https://linx-lab.onrender.com/";

  const params = new URLSearchParams(location.search);
  // REDIRECTION OUVERTE FERMÉE (audit du 13/10/2026). `?cible=` acceptait
  // n'importe quelle adresse : un lien « byacompany.github.io/?cible=<site piège> »
  // faisait afficher notre écran de réveil de confiance, puis envoyait la
  // personne ailleurs. Seuls les services Linx connus sont acceptés ; toute
  // autre valeur retombe sur le service par défaut. (Une adresse en
  // `*.onrender.com` ne suffit pas : n'importe qui peut en créer une.)
  const SERVICES_AUTORISES = new Set([
    "linx-lab.onrender.com", "linx-med.onrender.com", "linx-bill.onrender.com",
    "linx-sghi.onrender.com", "linx-suite.onrender.com", "linx-superadmin.onrender.com",
    "linx-lab-mutualise.onrender.com", "linx-med-mutualise.onrender.com",
    "linx-bill-mutualise.onrender.com", "linx-sghi-mutualise.onrender.com",
    "linx-lab-la-grace.onrender.com", "linx-med-la-grace.onrender.com",
    "linx-bill-la-grace.onrender.com", "linx-sghi-la-grace.onrender.com",
  ]);
  function cibleAutorisee(valeur) {
    try {
      const u = new URL(valeur);
      return u.protocol === "https:" && !u.username && !u.password && !u.port &&
             SERVICES_AUTORISES.has(u.hostname);
    } catch (e) {
      return false;
    }
  }
  const demandee = params.get("cible");
  const cible = window.LINX_CIBLE ||
    (demandee && cibleAutorisee(demandee) ? demandee : CIBLE_PAR_DEFAUT);

  let base;
  try {
    base = new URL(cible);
  } catch (e) {
    base = new URL(CIBLE_PAR_DEFAUT);
  }
  // RÉVEIL DE TOUTE LA CHAÎNE (12/11/2026). Un service mutualisé (Express, démonstration) ne suffit pas : son lien
  // personnel interroge le Superadmin, qui s'endort lui aussi. `chaine=1` demande au service de ne répondre « prêt »
  // qu'une fois le Superadmin éveillé (les autres services ignorent le paramètre) ; et on réveille le Superadmin EN
  // PARALLÈLE dès l'ouverture de la page, pour que les deux démarrages se chevauchent au lieu de s'additionner.
  const urlSante = new URL("/healthz", base.origin);
  urlSante.searchParams.set("chaine", "1");
  const mutualise = /-(mutualise|la-grace)\.onrender\.com$/.test(base.hostname);
  if (mutualise) {
    // Le service que les Linx mutualisés interrogent est `linx-suite` (LINX_SUPERADMIN_URL du Blueprint mutualisé), et
    // NON `linx-superadmin` : la première version de ce réveil visait le mauvais service (13/11/2026).
    fetch("https://linx-suite.onrender.com/healthz", { mode: "no-cors", cache: "no-store" }).catch(() => {});
  }

  const msg = document.getElementById("linx-loader-msg");
  const bar = document.getElementById("linx-loader-bar");
  const retry = document.getElementById("linx-loader-retry");
  const retryLink = document.getElementById("linx-loader-retry-link");
  const retryDirect = document.getElementById("linx-loader-retry-direct");

  // PAGE D'ATTENTE REFAITE (18/12/2026, demande d'Achille : ne plus parler de « réveil », rendre l'attente agréable). Des
  // étapes qui racontent une préparation, pas une panne ; et de courtes phrases sur ce que fait la suite, qui défilent.
  const ETAPES = [
    [0,  "Préparation de votre espace"],
    [8,  "Chargement de vos données"],
    [25, "Dernières vérifications"],
    [45, "Presque prêt, merci de votre patience"],
  ];
  const ASTUCES = [
    "Un seul dossier patient pour le laboratoire, la caisse et la pharmacie.",
    "Saisissez le patient une fois : tout le reste suit.",
    "Les résultats sont relus et signés avant d'être remis.",
    "Scannez un code avec votre téléphone, il s'ouvre sur le poste.",
    "Vos documents sont aussi dans votre espace patient.",
    "En français, en F CFA, depuis un navigateur.",
  ];
  // Un visiteur qui vient pour la première fois (et les moteurs de recherche) voit la page et un bouton ; ceux qui sont déjà
  // venus, ou qui arrivent avec ?ouvrir=1, sont envoyés tout seuls dès que c'est prêt.
  function dejaVenu() { try { return localStorage.getItem("linx_connu") === "1"; } catch (e) { return false; } }
  function memoriserVenue() { try { localStorage.setItem("linx_connu", "1"); } catch (e) {} }
  const ouverture_auto = dejaVenu() || /[?&]ouvrir=1(&|$)/.test(location.search);
  const PROGRES = [10, 35, 60, 80, 92];

  let annule = false;
  let etapeServeur = null;   // ce que le service dit réveiller en ce moment (statut « reveil »)
  // Au-delà de ce délai passé en « reveil », on redirige quand même : le service mutualisé sait lui-même attendre le
  // Superadmin (30 s) et afficher sa page d'attente ; l'écran ne doit jamais retenir un lien plus longtemps qu'avant
  // (13/11/2026 : une sonde défectueuse côté service restait « reveil » indéfiniment).
  const ATTENTE_CHAINE_MAX = 45;

  function afficherEtape(secondesEcoulees) {
    for (const [seuil, texte] of ETAPES) {
      if (secondesEcoulees >= seuil) msg.textContent = texte;
    }
    const i = Math.min(Math.floor(secondesEcoulees / 4), PROGRES.length - 1);
    bar.style.width = PROGRES[i] + "%";
    if (etapeServeur && !/r[ée]veil/i.test(etapeServeur)) msg.textContent = etapeServeur;
  }

  function redirigerVers(url) {
    location.href = url;
  }

  async function verifierUneFois() {
    // TROUVAILLE DU 27/09/2026 — Render sert bien sa PROPRE page de
    // réveil (HTML, statut 200) sur TOUTES les routes tant que le
    // conteneur démarre, /healthz compris. Un fetch en mode "no-cors" ne
    // pouvant jamais lire ni le statut ni le corps de la réponse (réponse
    // opaque par construction), il se résolvait dès CETTE page Render —
    // pas celle de l'application — et redirigeait trop tôt, droit dessus.
    // /healthz répond désormais avec un en-tête CORS ouvert
    // (Access-Control-Allow-Origin, voir app.py de chaque Linx) : on peut
    // donc lire le VRAI corps JSON, et ne considérer le serveur prêt que
    // lorsque c'est bien LUI qui répond — jamais la page d'attente Render.
    try {
      const rep = await fetch(urlSante.toString(), { cache: "no-store" });
      const donnees = await rep.json();
      if (typeof donnees !== "object" || donnees === null || !("status" in donnees)) return false;
      // « reveil » : le service répond mais attend encore une autre pièce de la chaîne (le Superadmin).
      etapeServeur = donnees.status === "reveil" ? (donnees.etape || "Réveil en cours") : null;
      return donnees.status !== "reveil";
    } catch (e) {
      // Réponse non-JSON (page HTML de Render) ou requête refusée :
      // le serveur applicatif ne répond pas encore.
      return false;
    }
  }

  async function attendreReveil() {
    const debut = Date.now();
    const LIMITE_SECONDES = 150;   // Lab + Superadmin + base : 90 s ne suffisaient pas à une chaîne entièrement endormie

    while (!annule) {
      const secondes = (Date.now() - debut) / 1000;
      afficherEtape(secondes);

      if (secondes > LIMITE_SECONDES) {
        retry.style.display = "block";
        msg.textContent = "Cela prend un peu plus de temps que d'habitude";
        return;
      }

      if (await verifierUneFois() || (etapeServeur && secondes > ATTENTE_CHAINE_MAX)) {
        bar.style.width = "100%";
        msg.textContent = "Votre espace est prêt";
        const ouvrir = document.getElementById("linx-loader-ouvrir");
        if (ouverture_auto || !ouvrir) {
          memoriserVenue();
          setTimeout(() => redirigerVers(cible), 700);
        } else {
          ouvrir.hidden = false;
          ouvrir.addEventListener("click", memoriserVenue);
        }
        return;
      }

      // Sondages espacés (18/12/2026) : un appel toutes les 2,5 s, sans fin, ressemble à un robot et peut déclencher le contrôle
      // « vérifiez que vous êtes humain » de l'hébergeur. 3 s au début, puis de plus en plus lent, jusqu'à 8 s.
      await new Promise(r => setTimeout(r, secondes < 15 ? 3000 : secondes < 45 ? 5000 : 8000));
    }
  }

  retryLink.addEventListener("click", (e) => {
    e.preventDefault();
    retry.style.display = "none";
    annule = false;
    attendreReveil();
  });
  retryDirect.addEventListener("click", (e) => {
    e.preventDefault();
    memoriserVenue();
    redirigerVers(cible);
  });
  // Phrases qui défilent sous la barre : l'attente raconte ce que fait la suite.
  const elAstuce = document.getElementById("linx-loader-tip");
  if (elAstuce) {
    let k = Math.floor(Math.random() * ASTUCES.length);
    const montrer = () => { elAstuce.classList.remove("on"); setTimeout(() => { elAstuce.textContent = ASTUCES[k++ % ASTUCES.length]; elAstuce.classList.add("on"); }, 350); };
    montrer(); setInterval(montrer, 4500);
  }

  // APERÇU (18/12/2026) : `?apercu=1` garde l'écran affiché, sans interroger le serveur ni rediriger. Sert à voir la page de
  // veille alors que le serveur est réveillé (elle ne s'affiche normalement que le temps qu'il se réveille).
  if (/[?&]apercu(=|&|$)/.test(location.search)) { return; }

  attendreReveil();
})();

/* ÉCRAN DE VEILLE VALIDÉ (17/12/2026) : le vrai logo (un par Linx), animé, avec halo, et la date et l'heure.
   Ajouté ICI, sans toucher aux cinq pages : elles gardent leur logique de réveil et de redirection (plus bas). */
(function () {
  var LOGOS = {"suite": "<svg class=\"lx-logo\" viewBox=\"-20 -20 1046 770\" role=\"img\" aria-label=\"Logo Linx\"><g class=\"ag\"><clipPath id=\"lxcg\"><rect x=\"0\" y=\"-10\" width=\"503\" height=\"750\"/></clipPath><g clip-path=\"url(#lxcg)\"><rect x=\"60.95\" y=\"60.95\" width=\"608.1\" height=\"608.1\" rx=\"157\" transform=\"rotate(45 365 365)\" fill=\"#c78233\"/></g></g><g class=\"ad\"><clipPath id=\"lxcd\"><rect x=\"503\" y=\"-10\" width=\"513\" height=\"750\"/></clipPath><g clip-path=\"url(#lxcd)\"><rect x=\"336.95\" y=\"60.95\" width=\"608.1\" height=\"608.1\" rx=\"157\" transform=\"rotate(45 641 365)\" fill=\"#5769dc\"/></g></g><g class=\"go\"><path d=\"M503 70C413 160 274 300 274 430C274 559 376.5 663 503 663C629.5 663 732 559 732 430C732 300 593 160 503 70Z\" fill=\"#342a91\"/><rect x=\"478.0\" y=\"303.0\" width=\"50\" height=\"240\" fill=\"#fff\"/><rect x=\"383.0\" y=\"398.0\" width=\"240\" height=\"50\" fill=\"#fff\"/></g></svg>", "lab": "<svg class=\"lx-logo\" viewBox=\"-20 -20 1046 770\" role=\"img\" aria-label=\"Logo Linx\"><g class=\"ag\"><clipPath id=\"lxcg\"><rect x=\"0\" y=\"-10\" width=\"503\" height=\"750\"/></clipPath><g clip-path=\"url(#lxcg)\"><rect x=\"60.95\" y=\"60.95\" width=\"608.1\" height=\"608.1\" rx=\"157\" transform=\"rotate(45 365 365)\" fill=\"#c78233\"/></g></g><g class=\"ad\"><clipPath id=\"lxcd\"><rect x=\"503\" y=\"-10\" width=\"513\" height=\"750\"/></clipPath><g clip-path=\"url(#lxcd)\"><rect x=\"336.95\" y=\"60.95\" width=\"608.1\" height=\"608.1\" rx=\"157\" transform=\"rotate(45 641 365)\" fill=\"#5769dc\"/></g></g><g class=\"go\"><path d=\"M503 70C413 160 274 300 274 430C274 559 376.5 663 503 663C629.5 663 732 559 732 430C732 300 593 160 503 70Z\" fill=\"#342a91\"/><path transform=\"translate(503 423) scale(19.35) translate(-32 -32)\" d=\"M29.4 26.6h5.2v4.4l4 6.6q1 2-1.2 2H26.6q-2.2 0-1.2-2l4-6.6z\" fill=\"#fff\"/></g></svg>", "bill": "<svg class=\"lx-logo\" viewBox=\"-20 -20 1046 770\" role=\"img\" aria-label=\"Logo Linx\"><g class=\"ag\"><clipPath id=\"lxcg\"><rect x=\"0\" y=\"-10\" width=\"503\" height=\"750\"/></clipPath><g clip-path=\"url(#lxcg)\"><rect x=\"60.95\" y=\"60.95\" width=\"608.1\" height=\"608.1\" rx=\"157\" transform=\"rotate(45 365 365)\" fill=\"#c78233\"/></g></g><g class=\"ad\"><clipPath id=\"lxcd\"><rect x=\"503\" y=\"-10\" width=\"513\" height=\"750\"/></clipPath><g clip-path=\"url(#lxcd)\"><rect x=\"336.95\" y=\"60.95\" width=\"608.1\" height=\"608.1\" rx=\"157\" transform=\"rotate(45 641 365)\" fill=\"#5769dc\"/></g></g><g class=\"go\"><path d=\"M503 70C413 160 274 300 274 430C274 559 376.5 663 503 663C629.5 663 732 559 732 430C732 300 593 160 503 70Z\" fill=\"#342a91\"/><g transform=\"translate(503 423) scale(19.35) translate(-32 -32)\"><rect x=\"26\" y=\"27.6\" width=\"12\" height=\"9.6\" rx=\"1.6\" fill=\"#fff\"/><circle cx=\"32\" cy=\"32.4\" r=\"2.5\" fill=\"#342a91\"/></g></g></svg>", "med": "<svg class=\"lx-logo\" viewBox=\"-20 -20 1046 770\" role=\"img\" aria-label=\"Logo Linx\"><g class=\"ag\"><clipPath id=\"lxcg\"><rect x=\"0\" y=\"-10\" width=\"503\" height=\"750\"/></clipPath><g clip-path=\"url(#lxcg)\"><rect x=\"60.95\" y=\"60.95\" width=\"608.1\" height=\"608.1\" rx=\"157\" transform=\"rotate(45 365 365)\" fill=\"#c78233\"/></g></g><g class=\"ad\"><clipPath id=\"lxcd\"><rect x=\"503\" y=\"-10\" width=\"513\" height=\"750\"/></clipPath><g clip-path=\"url(#lxcd)\"><rect x=\"336.95\" y=\"60.95\" width=\"608.1\" height=\"608.1\" rx=\"157\" transform=\"rotate(45 641 365)\" fill=\"#5769dc\"/></g></g><g class=\"go\"><path d=\"M503 70C413 160 274 300 274 430C274 559 376.5 663 503 663C629.5 663 732 559 732 430C732 300 593 160 503 70Z\" fill=\"#342a91\"/><rect x=\"478.0\" y=\"303.0\" width=\"50\" height=\"240\" fill=\"#fff\"/><rect x=\"383.0\" y=\"398.0\" width=\"240\" height=\"50\" fill=\"#fff\"/></g></svg>", "sghi": "<svg class=\"lx-logo\" viewBox=\"-20 -20 1046 770\" role=\"img\" aria-label=\"Logo Linx\"><g class=\"ag\"><clipPath id=\"lxcg\"><rect x=\"0\" y=\"-10\" width=\"503\" height=\"750\"/></clipPath><g clip-path=\"url(#lxcg)\"><rect x=\"60.95\" y=\"60.95\" width=\"608.1\" height=\"608.1\" rx=\"157\" transform=\"rotate(45 365 365)\" fill=\"#c78233\"/></g></g><g class=\"ad\"><clipPath id=\"lxcd\"><rect x=\"503\" y=\"-10\" width=\"513\" height=\"750\"/></clipPath><g clip-path=\"url(#lxcd)\"><rect x=\"336.95\" y=\"60.95\" width=\"608.1\" height=\"608.1\" rx=\"157\" transform=\"rotate(45 641 365)\" fill=\"#5769dc\"/></g></g><g class=\"go\"><path d=\"M503 70C413 160 274 300 274 430C274 559 376.5 663 503 663C629.5 663 732 559 732 430C732 300 593 160 503 70Z\" fill=\"#342a91\"/><g transform=\"translate(503 423) scale(19.35) translate(-32 -32)\"><g transform=\"rotate(-45 32 32)\"><rect x=\"25.2\" y=\"29\" width=\"13.6\" height=\"6.4\" rx=\"3.2\" fill=\"#fff\"/><line x1=\"32\" y1=\"29\" x2=\"32\" y2=\"35.4\" stroke=\"#342a91\" stroke-width=\"1.3\"/></g></g></g></svg>"};
  var seg = (location.pathname.match(/\/(lab|bill|med|sghi)\//) || [])[1] || 'suite';
  function monter() {
    var vieux = document.querySelector('#linx-loader .mark'), statut = document.querySelector('#linx-loader .status');
    if (!vieux || !statut) { return; }
    var halo = document.createElement('div'); halo.className = 'lx-halo'; halo.innerHTML = LOGOS[seg] || LOGOS.suite;
    vieux.parentNode.replaceChild(halo, vieux);
    var h = document.createElement('div'); h.className = 'lx-horloge'; h.setAttribute('aria-hidden', 'true');
    h.innerHTML = '<div class="lx-h"><span id="lx-h">--:--</span><small id="lx-s">00</small></div><div class="lx-d"><b id="lx-j"></b><span id="lx-date"></span></div>';
    statut.parentNode.insertBefore(h, statut.nextSibling);
    function tic() {
      var n = new Date(), g = function (i, v) { document.getElementById(i).textContent = v; };
      g('lx-h', n.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })); g('lx-s', String(n.getSeconds()).padStart(2, '0'));
      g('lx-j', n.toLocaleDateString('fr-FR', { weekday: 'long' })); g('lx-date', n.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }));
    }
    tic(); setInterval(tic, 1000);
  }
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', monter); } else { monter(); }
})();

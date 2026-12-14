// ============================================================================
// Demandes des clubs, pour la direction : voir, ouvrir la fiche, « C'est fait ».
// Données : fonctions Supabase kleo_demandes_* et demandes_push_*, qui vérifient
// le code. Le code reste sur l'appareil ; il n'est jamais dans ce dépôt public.
// ============================================================================
(() => {
    'use strict';
    const API = 'https://hfylasnioaiopogoefzy.supabase.co';
    const CLE = 'sb_publishable_mvazV5FACWHVv5Qw0eZIbA_0GF_3MiL';
    const KLEO = 'https://kleo2.keepcoolpro.fr/?id=30&uid_adherent=';
    const MOI = 'DIRECTION';
    const CLE_CODE = 'kcmd_code', CLE_PRENOM = 'kcmd_prenom';
    const $ = (id) => document.getElementById(id);

    let demandes = [], chargees = false, pauseJusqua = 0, installation = null;
    let notif = { etat: 'attente', erreur: '' };
    const code = () => localStorage.getItem(CLE_CODE) || '';
    const prenom = () => localStorage.getItem(CLE_PRENOM) || '';

    const ERREURS = { code: "Code d'accès refusé.", essais: 'Trop de codes faux : réessayez dans 10 minutes.' };

    async function appeler(fonction, parametres, codeEssaye) {
        if (Date.now() < pauseJusqua) return { ok: false, erreur: ERREURS.essais };
        try {
            const r = await fetch(`${API}/rest/v1/rpc/${fonction}`, {
                method: 'POST',
                headers: { apikey: CLE, 'Content-Type': 'application/json' },
                body: JSON.stringify(Object.assign({ p_code: codeEssaye || code() }, parametres)),
                signal: AbortSignal.timeout(15000)
            });
            if (!r.ok) return { ok: false, erreur: `Le serveur a répondu ${r.status}.` };
            const d = await r.json();
            if (d && d.ok) return d;
            const e = (d && d.erreur) || '';
            if (e === 'essais') pauseJusqua = Date.now() + 10 * 60 * 1000;
            // Code changé : on le redemande, plutôt que de réessayer en boucle.
            if (e === 'code' && !codeEssaye) { localStorage.removeItem(CLE_CODE); montrer(ERREURS.code); }
            return { ok: false, erreur: ERREURS[e] || e || 'Réponse inattendue.' };
        } catch (e) {
            return { ok: false, erreur: 'Pas de connexion.' };
        }
    }

    function el(balise, options, ...enfants) {
        const e = Object.assign(document.createElement(balise), options || {});
        e.append(...enfants.filter(Boolean));
        return e;
    }
    function bouton(texte, classe, action) {
        const b = el('button', { type: 'button', textContent: texte, className: classe });
        b.addEventListener('click', async () => { b.disabled = true; try { await action(b); } finally { b.disabled = false; } });
        return b;
    }

    function quand(iso) {
        const d = new Date(iso), jours = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 864e5);
        const heure = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
        return jours === 0 ? `aujourd'hui ${heure}` : jours === 1 ? `hier ${heure}`
            : `${d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })} ${heure}`;
    }

    // ------------------------------------------------------------- demandes
    // Copie du lien de la fiche (pour l'ouvrir dans un autre navigateur, ou l'envoyer).
    async function copierTexte(t) {
        try { await navigator.clipboard.writeText(t); return true; } catch (e) { /* ancienne méthode */ }
        const zone = el('textarea', { value: t, readOnly: true });
        zone.style.cssText = 'position:fixed;opacity:0';
        document.body.append(zone);
        zone.select();
        const ok = document.execCommand('copy');
        zone.remove();
        return ok;
    }
    function copierLien(lien) {
        return bouton('Copier le lien', '', async (b) => {
            b.textContent = await copierTexte(lien) ? 'Lien copié ✓' : 'Copie impossible';
            await new Promise((r) => setTimeout(r, 2000));
            b.textContent = 'Copier le lien';
        });
    }

    // Tout le monde peut supprimer une demande, quel qu'en soit l'auteur.
    function supprimer(d) {
        return bouton('Supprimer', 'supprimer', async () => {
            if (!confirm(`Supprimer la demande pour ${d.nom_adherent} ? Elle disparaîtra pour tout le monde, dans Kléo aussi.`)) return;
            const r = await appeler('kleo_demande_maj', { p_id: d.id, p_action: 'annuler', p_par: prenom() });
            await actualiser();
            if (!r.ok) $('etat').textContent = `Non supprimée. ${r.erreur}`;
        });
    }

    // Traitées : repliées, seul « Prévenir sur WhatsApp » reste visible ; on les déplie pour le reste.
    const ouvertes = new Set();
    function carteFaite(d, tete, actions) {
        const t = `✅ C'est fait : ${d.nom_adherent} (${d.message})`;
        const wa = d.pour === MOI && d.de !== 'EVER'
            ? el('a', { className: 'bouton whatsapp', href: `https://wa.me/?text=${encodeURIComponent(t)}`, target: '_blank', rel: 'noopener noreferrer', textContent: 'Prévenir sur WhatsApp' })
            : null;
        const plis = el('details', { open: ouvertes.has(d.id) },
            el('summary', {}, tete, el('div', { className: 'adherent', textContent: d.nom_adherent })),
            el('div', { className: 'message', textContent: d.message }),
            d.fait_par ? el('p', { className: 'aide', textContent: `Fait par ${d.fait_par}` }) : null,
            actions);
        plis.addEventListener('toggle', () => { if (plis.open) ouvertes.add(d.id); else ouvertes.delete(d.id); });
        return el('article', { className: 'carte faite' }, plis, wa);
    }

    function carte(d, type) {
        const actions = el('div', { className: 'actions' });
        const tete = el('div', { className: 'ligne' }, el('span', { className: 'club', textContent: d.pour === MOI ? d.de : `Pour ${d.pour}` }), el('span', { textContent: quand(d.fait_le || d.cree_le) }));
        const lien = KLEO + encodeURIComponent(d.uid_adherent);
        actions.append(el('a', { className: 'bouton', href: lien, target: '_blank', rel: 'noopener noreferrer', textContent: 'Ouvrir la fiche' }), copierLien(lien));
        if (type === 'traiter') {
            // Pas de retour en arrière possible : deux appuis.
            actions.append(bouton("C'est fait", 'principal', async (b) => {
                if (!b.dataset.sur) {
                    b.dataset.sur = '1'; b.textContent = 'Confirmer ?';
                    setTimeout(() => { delete b.dataset.sur; b.textContent = "C'est fait"; }, 4000);
                    return;
                }
                const r = await appeler('kleo_demande_maj', { p_id: d.id, p_action: 'fait', p_par: prenom() });
                await actualiser();
                if (!r.ok) $('etat').textContent = `Non enregistré. ${r.erreur}`;
            }));
        }
        actions.append(supprimer(d));
        if (type === 'fait') return carteFaite(d, tete, actions);
        return el('article', { className: 'carte' },
            tete,
            el('div', { className: 'adherent', textContent: d.nom_adherent }),
            el('div', { className: 'message', textContent: d.message }),
            actions);
    }

    function dessiner() {
        const traiter = demandes.filter((d) => d.pour === MOI && !d.fait_le);
        const attente = demandes.filter((d) => d.de === MOI && !d.fait_le);
        const faites = demandes.filter((d) => d.fait_le && (d.pour === MOI || d.de === MOI));
        const blocs = [el('h2', { textContent: `À traiter (${traiter.length})` }),
            ...(traiter.length ? traiter.map((d) => carte(d, 'traiter')) : [el('p', { className: 'vide', textContent: 'Aucune demande à traiter.' })])];
        if (attente.length) blocs.push(el('h2', { textContent: `En attente dans les clubs (${attente.length})` }), ...attente.map((d) => carte(d, 'attente')));
        if (faites.length) blocs.push(el('h2', { textContent: 'Traitées récemment' }), ...faites.map((d) => carte(d, 'fait')));
        $('listes').replaceChildren(...(chargees ? blocs : [el('p', { className: 'vide', textContent: 'Chargement…' })]));
        if (chargees && navigator.setAppBadge) (traiter.length ? navigator.setAppBadge(traiter.length) : navigator.clearAppBadge()).catch(() => {});
    }

    let dernier = '';
    async function actualiser() {
        if (!code()) return;
        const r = await appeler('kleo_demandes_lire', {});
        if (!code()) return;
        if (!r.ok) { $('etat').textContent = r.erreur; return; }
        $('etat').textContent = '';
        demandes = r.lignes;
        // Redessiner seulement si quelque chose change : un bouton en cours d'appui reste en place.
        const empreinte = JSON.stringify(demandes);
        if (chargees && empreinte === dernier) return;
        dernier = empreinte; chargees = true;
        dessiner();
    }

    // -------------------------------------------------------- notifications
    const possible = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

    // Aussi refait à chaque ouverture : répare un abonnement perdu.
    async function abonner() {
        const sw = await navigator.serviceWorker.ready;
        let a = await sw.pushManager.getSubscription();
        if (!a) {
            const r = await appeler('demandes_push_cle', {});
            if (!r.ok || !r.cle) throw new Error(r.erreur || 'Clé absente.');
            a = await sw.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: r.cle });
        }
        const j = a.toJSON();
        const r = await appeler('demandes_push_abonner', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_nom: prenom() });
        if (!r.ok) throw new Error(r.erreur);
        return a;
    }

    async function activer() {
        try {
            if (await Notification.requestPermission() === 'granted') await abonner();
            notif = { etat: Notification.permission, erreur: '' };
        } catch (e) { notif = { etat: 'erreur', erreur: String(e && e.message || e) }; }
        dessinerNotifications();
    }

    function dessinerNotifications() {
        const z = $('notifications'), blocs = [];
        if (installation) blocs.push(el('div', { className: 'carte' }, el('p', { textContent: 'Installez l’app pour l’avoir sur votre écran d’accueil.' }),
            bouton("Installer l'app", 'principal', async () => { const i = installation; installation = null; i.prompt(); await i.userChoice; dessinerNotifications(); })));
        if (!possible) blocs.push(el('div', { className: 'carte' }, 'Notifications impossibles ici. Sur Android, ouvrez cette page avec Chrome. Sur iPhone, ajoutez-la d’abord à l’écran d’accueil.'));
        else if (notif.etat === 'denied') blocs.push(el('div', { className: 'carte' }, 'Les notifications sont bloquées. Autorisez-les dans les réglages du téléphone, pour cette app.'));
        else if (notif.etat !== 'granted') blocs.push(el('div', { className: 'carte' },
            el('p', { textContent: 'Soyez prévenu dès qu’un club fait une demande, même app fermée.' }),
            notif.erreur ? el('p', { className: 'erreur', textContent: `Activation impossible : ${notif.erreur}` }) : null,
            bouton('Activer les notifications', 'principal', activer)));
        z.replaceChildren(...blocs);
        $('essai').hidden = notif.etat !== 'granted';
    }

    async function verifierNotifications() {
        if (possible) {
            notif = { etat: Notification.permission, erreur: '' };
            if (notif.etat === 'granted') {
                try { await abonner(); } catch (e) { notif = { etat: 'erreur', erreur: String(e && e.message || e) }; }
            }
        }
        dessinerNotifications();
    }

    window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installation = e; dessinerNotifications(); });
    window.addEventListener('appinstalled', () => { installation = null; dessinerNotifications(); });

    $('essai').addEventListener('click', async () => {
        const b = $('essai');
        b.disabled = true;
        try {
            const a = await abonner();
            const r = await appeler('demandes_push_tester', { p_endpoint: a.endpoint });
            b.textContent = r.ok ? 'Envoyée, elle arrive…' : r.erreur;
        } catch (e) { b.textContent = String(e && e.message || e); }
        setTimeout(() => { b.disabled = false; b.textContent = 'Tester la notification'; }, 6000);
    });

    // --------------------------------------------------------------- écrans
    function montrer(erreur) {
        const ouvert = !!code();
        $('verrou').hidden = ouvert; $('app').hidden = !ouvert; $('actualiser').hidden = !ouvert;
        $('erreur-code').textContent = erreur || '';
        if (!ouvert) { $('prenom').value = prenom(); $('code').value = ''; demandes = []; chargees = false; $('listes').replaceChildren(); return; }
        dessiner();
        actualiser();
        verifierNotifications();
    }

    $('formulaire').addEventListener('submit', async (e) => {
        e.preventDefault();
        const b = e.target.querySelector('button'), essai = $('code').value.trim();
        b.disabled = true;
        const r = await appeler('kleo_demandes_lire', {}, essai);
        b.disabled = false;
        if (!r.ok) { $('erreur-code').textContent = r.erreur; return; }
        localStorage.setItem(CLE_CODE, essai);
        localStorage.setItem(CLE_PRENOM, $('prenom').value.trim());
        montrer();
    });

    $('sortir').addEventListener('click', async () => {
        $('sortir').disabled = true;
        try {
            // Sans cela, cet appareil continuerait à recevoir les notifications.
            const sw = possible && await navigator.serviceWorker.getRegistration();
            const a = sw && await sw.pushManager.getSubscription();
            if (a) { await appeler('demandes_push_desabonner', { p_endpoint: a.endpoint }); await a.unsubscribe(); }
        } catch (e) { /* on se déconnecte quand même */ }
        $('sortir').disabled = false;
        if (navigator.clearAppBadge) navigator.clearAppBadge().catch(() => {});
        localStorage.removeItem(CLE_CODE);
        montrer();
    });

    $('actualiser').addEventListener('click', async () => { $('actualiser').disabled = true; await actualiser(); $('actualiser').disabled = false; });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) actualiser(); });
    setInterval(() => { if (!document.hidden) actualiser(); }, 30000);
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('sw.js').catch(() => {});
        navigator.serviceWorker.addEventListener('message', (e) => { if (e.data === 'actualiser') actualiser(); });
    }
    montrer();
})();

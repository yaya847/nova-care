// Langue courante côté processus principal (fr | en). L('texte FR', 'English text').
let lang = 'fr';
const setLang = l => { lang = l === 'en' ? 'en' : 'fr'; };
const getLang = () => lang;
const L = (fr, en) => (lang === 'en' ? en : fr);
const locale = () => (lang === 'en' ? 'en-GB' : 'fr-FR');
module.exports = { L, setLang, getLang, locale };

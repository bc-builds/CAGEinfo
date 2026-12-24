// Fighters of the catalogue who have died, each checked against its source (docs/DATOS.md). Their UFC.com profile keeps
// an age that goes on growing: the site shows the years of their life instead and never counts them as active. Written
// by hand, so no automatic update changes it. No cause is given. «born» is left out when the sources disagree or do not
// say, and «died» is only a month when they disagree on the day.
export const memorials = {
  'ufc-gilbert-aldana': { born: 1977, died: '2007-03-11', source: 'https://sherdog.com/fighter/Gilbert-Aldana-10334' },
  'ufc-evan-tanner': { born: 1971, died: '2008-09-05', source: 'https://en.wikipedia.org/wiki/Evan_Tanner' },
  'ufc-justin-levens': { born: 1980, died: '2008-12-17', source: 'https://en.wikipedia.org/wiki/Justin_Levens' },
  'ufc-justin-eilers': { born: 1978, died: '2008-12-25', source: 'https://en.wikipedia.org/wiki/Justin_Eilers' },
  'ufc-sherman-pendergarst': { born: 1967, died: '2012-07-20', source: 'https://sherdog.com/fighter/sherman-pendergarst-12854' },
  'ufc-shane-del-rosario': { born: 1983, died: '2013-12-09', source: 'https://en.wikipedia.org/wiki/Shane_del_Rosario' },
  'ufc-corey-hill': { born: 1978, died: '2015-05-15', source: 'https://en.wikipedia.org/wiki/Corey_Hill' },
  'ufc-kevin-randleman': { born: 1971, died: '2016-02-11', source: 'https://en.wikipedia.org/wiki/Kevin_Randleman' },
  'ufc-kimbo-slice': { born: 1974, died: '2016-06-06', source: 'https://en.wikipedia.org/wiki/Kimbo_Slice' },
  'ufc-ryan-jimmo': { born: 1981, died: '2016-06-26', source: 'https://en.wikipedia.org/wiki/Ryan_Jimmo' },
  'ufc-josh-samman': { born: 1988, died: '2016-10-05', source: 'https://en.wikipedia.org/wiki/Josh_Samman' },
  'ufc-tim-hague': { born: 1983, died: '2017-06-18', source: 'https://en.wikipedia.org/wiki/Tim_Hague' },
  'ufc-norifumi-yamamoto': { born: 1977, died: '2018-09-18', source: 'https://en.wikipedia.org/wiki/Norifumi_Yamamoto' },
  'ufc-lodune-sincaid': { born: 1973, died: '2019-04-07', source: 'https://en.wikipedia.org/wiki/Lodune_Sincaid' },
  'ufc-rodrigo-de-lima': { died: '2019-04-21', source: 'https://www.espn.com/mma/story/_/id/26579989/ufc-fighter-de-lima-killed-rideshare-dispute' },
  'ufc-brian-gassaway': { born: 1972, died: '2021-10-16', source: 'https://en.wikipedia.org/wiki/Brian_Gassaway' },
  'ufc-maiquel-falcao': { born: 1981, died: '2022-01-23', source: 'https://en.wikipedia.org/wiki/Maiquel_Falc%C3%A3o' },
  'ufc-elias-theodorou': { born: 1988, died: '2022-09-11', source: 'https://en.wikipedia.org/wiki/Elias_Theodorou' },
  'ufc-anthony-johnson': { born: 1984, died: '2022-11-13', source: 'https://en.wikipedia.org/wiki/Anthony_Johnson_(fighter)' },
  'ufc-stephan-bonnar': { born: 1977, died: '2022-12-22', source: 'https://www.ufc.com/news/stephan-bonnar-1977-2022' },
  'ufc-abdul-kerim-edilov': { born: 1991, died: '2022-12-29', source: 'https://en.wikipedia.org/wiki/Abdul-Kerim_Edilov' },
  'ufc-felipe-colares': { born: 1994, died: '2023-05-01', source: 'https://en.wikipedia.org/wiki/Felipe_Colares' },
  'ufc-geane-herrera': { born: 1990, died: '2024-05-18', source: 'https://en.wikipedia.org/wiki/Geane_Herrera' },
  'ufc-guilherme-vasconcelos': { died: '2024-10', source: 'https://www.sherdog.com/news/news/Former-Bellator-UFC-Competitor-Guilherme-Bomba-Dead-at-38-195226' },
  'ufc-suman-mokhtarian': { born: 1992, died: '2025-10-08', source: 'https://en.wikipedia.org/wiki/Suman_Mokhtarian' },
  'ufc-godofredo-pepey': { born: 1987, died: '2025-11', source: 'https://en.wikipedia.org/wiki/Godofredo_Pepey' },
  'ufc-jay-silva': { born: 1981, died: '2026-05-31', source: 'https://en.wikipedia.org/wiki/Jay_Silva' },
  'ufc-allan-nascimento': { born: 1991, died: '2026-08-03', source: 'https://www.ufc.com/news/remembering-allan-nascimento-1991-2026' },
};
const memorial = fighter => (fighter?.id && Object.hasOwn(memorials, fighter.id) ? memorials[fighter.id] : null);
export const isDeceased = fighter => Boolean(memorial(fighter));
// «1971-2008», or «2019» alone without a sure year of birth; null for everybody else.
export function lifeYears(fighter) {
  const entry = memorial(fighter);
  return entry && [entry.born, entry.died.slice(0, 4)].filter(Boolean).join('-');
}
// The label of those years: «Años de vida», or «Año de fallecimiento» when only that one is known.
export const lifeYearsLabel = fighter => (memorial(fighter)?.born ? 'Años de vida' : 'Año de fallecimiento');

// Prüft lineups.json vor dem Hochladen: NODE_USE_ENV_PROXY=1 node check.js
// Ohne Argument: Aufbau der Datei und ob sie zum nächsten Spieltag bei OpenLigaDB passt.
// Mit "naechster": zeigt nur den nächsten Spieltag mit Vereins-IDs.
const check = d => {
  const bad = [], text = (x, n) => typeof x === 'string' && x.length > 0 && x.length <= n;
  if (!d || !/^bl1\/\d{4}$/.test(d.key) || !Number.isInteger(d.day) || d.day < 1 || d.day > 34 || !(Date.parse(d.asOf) <= Date.now() + 3e5) || !d.teams || typeof d.teams !== 'object') return ['Kopfdaten ungültig'];
  if (Object.keys(d.teams).length !== 18) bad.push('nicht genau 18 Vereine');
  for (const [id, t] of Object.entries(d.teams)) {
    if (!/^\d+$/.test(id) || !Array.isArray(t?.xi) || !t.xi.every(r => text(r, 200)) || !Array.isArray(t.info)) { bad.push(id + ': Aufbau'); continue; }
    const n = t.xi.map(r => r.split(',').length);
    if (n[0] !== 1 || n.reduce((a, b) => a + b, 0) !== 11 || n.slice(1).join('-') !== t.f) bad.push(id + ': Elf passt nicht zur Formation');
    if (!t.info.every(x => Array.isArray(x) && x.length === 4 && /^[svfrg]$/.test(x[0]) && text(x[1], 60) && text(x[2], 200) && text(x[3], 80))) bad.push(id + ': Meldungen');
    else {
      const out = t.info.filter(x => 'sv'.includes(x[0])).flatMap(x => x[1].split(', '));
      for (const p of t.xi.join().split(',')) if (p[0] !== '?' && p.replace('?', '').split('/').some(x => out.includes(x))) bad.push(`${id}: ${p} steht trotz Ausfall in der Elf`);
    }
  }
  return bad;
};

const season = (d => d.getMonth() >= 6 ? d.getFullYear() : d.getFullYear() - 1)(new Date());
(async () => {
  const r = await fetch('https://api.openligadb.de/getmatchdata/bl1/' + season);
  if (!r.ok) throw new Error('OpenLigaDB antwortet mit ' + r.status);
  const all = await r.json(), now = Date.now(), at = m => Date.parse(m.matchDateTimeUTC);
  // Nächster Spieltag: der früheste, dessen erstes Spiel noch nicht angepfiffen ist. Nachholspiele zählen nicht.
  const days = [...new Set(all.map(m => m.group.groupOrderID))].map(d => ({ d, ms: all.filter(m => m.group.groupOrderID === d).sort((a, b) => at(a) - at(b)) }));
  const next = days.filter(x => at(x.ms[0]) > now).sort((a, b) => at(a.ms[0]) - at(b.ms[0]))[0];
  const live = days.find(x => at(x.ms[0]) <= now && x.ms.filter(m => at(m) > now).length > 0 && at(x.ms[x.ms.length - 1]) - at(x.ms[0]) < 5 * 864e5);
  console.log(live ? `Spieltag ${live.d} läuft gerade` : 'Kein Spieltag läuft gerade');
  if (!next) return console.log('Kein weiterer Spieltag in dieser Saison');
  const hours = Math.round((at(next.ms[0]) - now) / 36e5);
  console.log(`Nächster Spieltag: ${next.d}, Schlüssel bl1/${season}, erster Anstoß ${next.ms[0].matchDateTimeUTC} (in ${hours} Stunden)`);
  if (process.argv[2] === 'naechster') return next.ms.forEach(m => console.log(m.matchDateTimeUTC, m.team1.teamId, m.team1.teamName, '-', m.team2.teamId, m.team2.teamName));
  const d = JSON.parse(require('fs').readFileSync(__dirname + '/lineups.json', 'utf8')), bad = check(d);
  const ids = next.ms.flatMap(m => [m.team1.teamId, m.team2.teamId]);
  if (!bad.length) {
    if (d.key !== 'bl1/' + season || ![next.d, live?.d].includes(d.day)) bad.push(`Datei gilt für ${d.key}, Spieltag ${d.day}`);
    ids.filter(i => !d.teams[i]).forEach(i => bad.push('Verein fehlt: ' + i));
  }
  console.log(bad.length ? bad.join('\n') : 'in Ordnung');
  process.exitCode = bad.length ? 1 : 0;
})().catch(e => { console.error(String(e)); process.exitCode = 2; });

const STOP: Record<string, string> = {
  pt: "a o as os um uma uns umas de do da dos das em no na nos nas por para com sem sobre entre até que quê se não nao sim mas e ou como mais menos muito muita muitos muitas pouco já ainda também só então aí aqui ali lá isso isto aquilo esse essa esses essas este esta estes estas aquele aquela eu tu ele ela nós vocês eles elas me te lhe nos meu minha meus minhas seu sua seus suas teu tua é são foi era ser estar está estão estou tá tô vai vou vamos vem tem têm tinha ter fazer faz fez pra pro né cara gente coisa coisas vez vezes quando onde porque porquê quem qual quais cada todo toda todos todas outro outra outros outras mesmo mesma bem tipo assim dessa desse disso nisso aí então",
  en: "the a an and or but if then so of to in on at by for with about from as is are was were be been being am i you he she it we they me him her us them my your his its our their this that these those there here what which who whom when where why how not no yes do does did done have has had will would can could should may might just very really also than too into out up down over again more most some any all each other such only own same like get got going gonna wanna gotta know think see say said one",
  es: "el la los las un una unos unas de del al en por para con sin sobre entre hasta que se no sí pero y o como más menos muy mucho mucha pocos ya aún también solo entonces aquí allí eso esto aquello ese esa esos esas este esta estos estas aquel yo tú él ella nosotros ellos ellas me te le nos mi tu su es son fue era ser estar está están voy va vamos tiene tienen tenía tener hacer hace hizo cuando donde porque quien cual cada todo toda todos todas otro otra otros mismo bien así",
};
// palavras de "enchimento" que aparecem muito na fala mas não são assunto (números, ordinais, tempo, imperativos comuns)
const FILLER = new Set("primeiro primeira primeiros primeiras segundo segunda segundos terceiro terceira três dois duas quatro cinco seis sete oito nove dez hoje agora depois antes aqui embaixo cima mostrar mostra falar fala comece começar começa use usar usa comente comentar comenta olá pessoal galera gente pessoas vamos vou vai fazer faça faz quero queria precisa precisar first second third three today now here comment watch primero segundo tercero hoy ahora aquí".split(/\s+/));
const sets = Object.fromEntries(Object.entries(STOP).map(([k, v]) => [k, new Set(v.split(/\s+/))]));

export function detectLangFromText(text: string): "pt" | "en" | "es" {
  const words = text.toLowerCase().match(/[\p{L}']+/gu) ?? [];
  const score = (k: string) => words.filter((w) => sets[k].has(w)).length;
  const s = { pt: score("pt"), en: score("en"), es: score("es") };
  return (Object.entries(s).sort((a, b) => b[1] - a[1])[0][0] as "pt" | "en" | "es") || "pt";
}

export type Keyword = { term: string; count: number };

export function extractKeywords(text: string, lang?: string, limit = 12): Keyword[] {
  const l = (lang && sets[lang.slice(0, 2)] ? lang.slice(0, 2) : detectLangFromText(text)) as keyof typeof sets;
  const stop = sets[l] ?? sets.pt;
  const tokens = (text.toLowerCase().match(/[\p{L}\p{N}]+(?:['-][\p{L}\p{N}]+)*/gu) ?? []).filter(Boolean);
  const counts = new Map<string, number>();
  const bump = (t: string, n = 1) => counts.set(t, (counts.get(t) ?? 0) + n);
  for (let i = 0; i < tokens.length; i++) {
    const w = tokens[i];
    if (w.length < 4 || stop.has(w) || FILLER.has(w) || /^\d+$/.test(w)) continue;
    bump(w);
    const n = tokens[i + 1];
    if (n && n.length >= 4 && !stop.has(n) && !FILLER.has(n) && !/^\d+$/.test(n)) bump(`${w} ${n}`, 1.5);
  }
  const arr = [...counts.entries()].filter(([t, c]) => (t.includes(" ") ? c >= 3 : c >= 1));
  // favorece termos repetidos e bigramas; remove unigramas contidos em bigramas mais fortes
  arr.sort((a, b) => b[1] - a[1] || b[0].length - a[0].length);
  const out: Keyword[] = [];
  for (const [term, count] of arr) {
    if (out.length >= limit) break;
    if (!term.includes(" ") && out.some((o) => o.term.includes(term) && o.count >= count)) continue;
    out.push({ term, count: Math.round(count) });
  }
  return out;
}

export const toHashtag = (s: string) => {
  const cleaned = s
    .normalize("NFC")
    .replace(/[^\p{L}\p{N}\s_]/gu, " ")
    .split(/\s+/).filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join("");
  return cleaned.length >= 2 && cleaned.length <= 40 ? "#" + cleaned : "";
};

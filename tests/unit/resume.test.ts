import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import others from '../../src/resume/data/requirement-terms.json' with { type: 'json' };
import { COLOURS } from '../../src/resume/look.ts';
import { buildResume, HEADINGS, linksOf, momentIn, textOf, type Resume } from '../../src/resume/resume.ts';
import { checkData, itemsOf, loadData, type Item, type ResumeData } from '../../src/resume/schema.ts';
import { LANGS, PERSON } from '../../src/templates/site.ts';
import { Output } from '../../tools/lib/output.ts';
import { checkBoxes, checkDrawing, checkFiles, checkText, checkWord } from '../../tools/lib/resume/check.ts';
import { wordFile, wordParts } from '../../tools/lib/resume/docx.ts';
import { addResumes, allResumes, caseUrl, evidenceProblems, pageSource, pendingFacts, publicResumes, RELEASED, readManifest, releaseProblems } from '../../tools/lib/resume/files.ts';
import { describe as describePdf, textString } from '../../tools/lib/resume/pdf.ts';
import { arrange, closestVersion, confirmedOnly, emptySections, mentions, readJob, report, SIZES } from '../../tools/lib/resume/tailor.ts';
import { unzip, zip } from '../../tools/lib/resume/zip.ts';

const ROOT = join(import.meta.dirname, '../..');
const data = loadData();
const resumes = allResumes(data);
const every = <T,>(read: (resume: Resume) => T): readonly (readonly [Resume, T])[] => resumes.map((resume) => [resume, read(resume)]);
const [main] = resumes;
assert.ok(main);

/** A copy of the data after a change somebody could make by hand. */
function changed(change: (copy: any) => void): ResumeData {
  const copy = structuredClone(data);
  change(copy);
  return copy;
}
/** The same data as if every question had its answer. */
const allConfirmed = changed((copy) => { for (const item of itemsOf(copy) as unknown as { status: string; question?: string }[]) { item.status = 'confirmed'; delete item.question; } });

/** A skill and a period that the first resume shows, whatever its words are today. */
const [skill = '', period = ''] = [main.sections[1]?.lines[0]?.runs[2]?.text, main.sections[3]?.entries[0]?.period.text];
assert.ok(skill && period);

describe('the data of the resumes', () => {
  const mistakes: readonly (readonly [string, (copy: any) => void, RegExp])[] = [
    ['a missing translation', (copy) => { delete copy.projects[0].text.pt; }, /projects\[[\w-]+\]\.text\.pt: is missing/],
    ['a key with a typing error', (copy) => { copy.languages[0].stauts = 'pending'; }, /stauts: is not expected/],
    ['an id that is there twice', (copy) => { copy.education[1].id = copy.education[0].id; }, /is there twice/],
    ['a pending fact without its question', (copy) => { copy.languages[0].status = 'pending'; delete copy.languages[0].question; }, /is pending and does not say/],
    ['a confirmed fact that still has a question', (copy) => { Object.assign(copy.languages[0], { status: 'confirmed', question: 'Is it?' }); }, /is confirmed and still has/],
    ['another figure in the translation', (copy) => { copy.projects[0].points[0].text.pt += ' 1.092'; copy.projects[0].points[0].text.en += ' 1,094'; }, /the figures are not the same/],
    ['a stack with a skill that does not exist', (copy) => { copy.projects[0].stack.push('kubernetes'); }, /"kubernetes" does not exist/],
    ['a version with a point of another project', (copy) => { const { projects } = copy.config.versions.main; projects[0].points.push(projects[1].points[0]); }, /main\.projects\.[\w-]+: ".+" does not exist/],
    ['a version with a point of another job', (copy) => { const [first, second] = copy.experience; copy.config.versions.main.jobPoints = { [first.id]: [second.points[0].id] }; }, /main\.jobPoints\.[\w-]+: ".+" does not exist/],
    ['a period that ends in a word', (copy) => { copy.projects[0].to = 'now'; }, /\.to: should be a year/],
    ['an old address that leads nowhere', (copy) => { copy.config.formerFiles['old.pdf'] = 'Nobody.pdf'; }, /"Nobody.pdf" does not exist/],
  ];
  test('has no mistakes', () => assert.deepEqual(checkData(data), []));
  for (const [name, change, expected] of mistakes) test(`${name} is found`, () => assert.match(checkData(changed(change)).join('\n'), expected));

  test('each confirmed fact has its evidence in the private map', { skip: process.env['EVIDENCE_MAP'] === undefined }, async () => {
    assert.deepEqual(evidenceProblems(data, JSON.parse(await readFile(process.env['EVIDENCE_MAP'] ?? '', 'utf8')) as Record<string, unknown>), []);
  });
  test('a fact without evidence is found, and evidence without a fact', () => {
    const map = Object.fromEntries(itemsOf(data).slice(1).map(({ id }) => [id, 'x']));
    assert.deepEqual(evidenceProblems(data, { ...map, ghost: 'x' }), ['name is confirmed and the map says nothing that proves it', 'ghost is in the map and not in the data']);
  });
  test('has no words that say nothing', () => {
    for (const { id, text } of itemsOf(data)) for (const words of [text.en, text.pt]) assert.doesNotMatch(words, /passionate|enthusiast|ninja|rockstar|guru|hard-?working|apaixonad|entusiasta|seamless|cutting-?edge|leverag|spearhead|alavanc/i, id);
  });
});

describe('every version', () => {
  test('has the sections of the plan, in its order and with its names', () => {
    assert.deepEqual(Object.values(HEADINGS).map(({ en }) => en), ['Professional Summary', 'Technical Skills', 'Professional Experience', 'Selected Engineering Projects', 'Education', 'Languages']);
    assert.deepEqual(Object.values(HEADINGS).map(({ pt }) => pt), ['Resumo Profissional', 'Competências Técnicas', 'Experiência Profissional', 'Projetos de Engenharia Selecionados', 'Formação Acadêmica', 'Idiomas']);
    for (const [{ file, lang }, sections] of every(({ sections: list }) => list.map(({ heading }) => heading))) assert.deepEqual(sections, Object.values(HEADINGS).map((heading) => heading[lang]), file);
  });
  test('starts with the name, the contacts and the title, and leaves no section empty', () => {
    for (const resume of resumes) {
      const [first, ...rest] = textOf(resume);
      assert.equal(first, PERSON.name);
      assert.match(rest.slice(0, resume.contacts.length).join(' '), /@.*\+55.*github\.com.*linkedin\.com/);
      assert.equal(rest[resume.contacts.length], resume.title.text);
      assert.deepEqual(emptySections(resume), [], resume.file);
    }
  });
  test('is two pages at most, except the master one, and shows two to four points of each project', () => {
    for (const [name, { pages, projects }] of Object.entries(data.config.versions)) {
      assert.equal(pages, name === 'master' ? null : 2, name);
      if (projects !== 'all') for (const { id, points } of projects) assert.ok(points.length >= 2 && points.length <= 4, `${name} ${id}`);
    }
  });
  test('has a summary of 80 to 120 words', () => {
    for (const [{ file }, words] of every(({ sections }) => sections[0]?.lines.flatMap(({ runs }) => runs.flatMap(({ text }) => text.split(' '))).length ?? 0)) assert.ok(words >= 80 && words <= 120, `${file}: ${words}`);
  });
  test('says the present jobs, with their organisations, in the summary, and four to six points of the first job', () => {
    for (const [name, { summary, jobPoints }] of Object.entries(data.config.versions)) {
      const words = data.profile.summaries.filter(({ id }) => summary.includes(id));
      for (const lang of LANGS) for (const { id, text, organisation } of data.experience.filter(({ to }) => to === 'present')) {
        const all = words.map((item) => item.text[lang]).join(' ');
        assert.ok(all.includes(text[lang]) && all.includes(organisation[lang].split(',')[0]!), `${name} ${lang} ${id}`);
      }
      const points = jobPoints?.[data.experience[0]!.id];
      if (name !== 'master') assert.ok(points && points.length >= 4 && points.length <= 6, name);
    }
  });
  test('says nothing twice: no long run of words is both in a job and in a project', () => {
    const LONG = 6;
    // The day of the test runs may be in both.
    const runs = (words: string): string[] => words.toLowerCase().replace(/(\d+ de )?(december|dezembro)( de)?( \d+,)? \d{4}|[.,;:()]/g, '').split(/\s+/).map((_, at, list) => list.slice(at, at + LONG).join(' ')).filter((run) => run.split(' ').length === LONG);
    for (const lang of LANGS) {
      const told = new Set(data.experience.flatMap(({ points }) => points.flatMap(({ text }) => runs(text[lang]))));
      for (const { id, text } of data.projects.flatMap(({ points }) => points)) assert.deepEqual(runs(text[lang]).filter((run) => told.has(run)), [], id);
    }
  });
  test('the master one shows every skill and every project', () => {
    const master = buildResume(data, data.config.versions['master']!, 'en', caseUrl);
    assert.deepEqual([...master?.skills ?? []].sort(), data.skills.skills.map(({ id }) => id).sort());
    assert.equal(master?.sections[3]?.entries.length, data.projects.length);
  });
  test('uses the colours of look.ts and no other', async () => {
    assert.doesNotMatch(await readFile(join(ROOT, 'src/resume/resume.css'), 'utf8'), /#[\da-f]{3,8}\b|rgb|: ?white|transparent|opacity|display: none|visibility/i);
  });
  test('months are written the way each language expects', () => {
    assert.deepEqual([momentIn('en', '2025-08'), momentIn('pt', '2025-08'), momentIn('pt', '2025'), momentIn('en', 'present'), momentIn('pt', 'present')], ['Aug 2025', '08/2025', '2025', 'Present', 'Atual']);
  });
});

describe('a release', () => {
  test('is refused while a fact is pending, and says which, why and where', async () => {
    const one = structuredClone(allConfirmed) as any;
    Object.assign(one.projects.at(-1), { status: 'pending', question: 'Is it so?' });
    const [problem = '', ...rest] = await releaseProblems(ROOT, one);
    assert.deepEqual(rest, []);
    assert.ok(problem.startsWith(`${one.projects.at(-1).id} is not confirmed. Is it so? (in `) && problem.includes(allResumes(one).at(-1)!.file), problem);
    assert.ok((await pageSource(ROOT, allResumes(one).at(-1)!)).includes('RASCUNHO, não enviar'), 'a page with a pending fact calls itself a draft');
  });
  test('of today is either complete, or waiting for named answers', async (context) => {
    const pending = pendingFacts(resumes);
    const problems = await releaseProblems(ROOT, data);
    assert.deepEqual(problems, pending);
    for (const line of pending) context.diagnostic(line);
  });
  test('a change after the printing is noticed', async () => {
    const edited = structuredClone(allConfirmed) as any;
    edited.profile.summaries[0].text.en += ' One more sentence.';
    const problems = await releaseProblems(ROOT, edited);
    for (const kind of ['pdf', 'docx']) assert.ok(problems.some((problem) => problem.startsWith(`${main.file}.${kind} `) && problem.endsWith('run "npm run resume"')), kind);
  });
  test('serves the files of the manifest, byte by byte, and the old addresses with the main resume', async () => {
    const output = new Output();
    const links = await addResumes(ROOT, data, output);
    for (const lang of LANGS) {
      const { en, pt } = data.config.versions['main']!.files;
      assert.equal(links[lang].url, `/resume/${{ en, pt }[lang]}.pdf`);
      assert.ok(output.files.has(links[lang].url.slice(1)));
    }
    for (const [former, current] of [['danilo-de-morais-resume-en.pdf', main.file], ['danilo-de-morais-curriculo-pt.pdf', 'Danilo_de_Morais_Curriculo_PT']]) {
      assert.ok(output.files.get(`resume/${former}`)?.equals(output.files.get(`resume/${current}.pdf`)!), former);
    }
    assert.equal(output.files.size, Object.keys(await readManifest(ROOT)).length + 2);
  });
  test('never has the master one, which is only for its person', async () => {
    const { master, ...open } = data.config.versions;
    assert.equal(master?.private, true);
    assert.deepEqual(publicResumes(data).map(({ file }) => file), Object.values(open).flatMap(({ files }) => LANGS.map((lang) => files[lang])));
    const [released, problems] = [Object.keys(await readManifest(ROOT)), await releaseProblems(ROOT, data)];
    for (const file of Object.values(master?.files ?? {})) assert.ok(![...released, ...problems].some((line) => line.includes(file)), file);
  });
  test('reads back as the data says', { skip: pendingFacts(resumes).length > 0 && 'nothing is released from this data yet' }, async (context) => {
    for (const resume of publicResumes(data)) {
      const files = { pdf: join(ROOT, RELEASED, `${resume.file}.pdf`), docx: join(ROOT, RELEASED, `${resume.file}.docx`) };
      await Promise.all(Object.values(files).map((file) => access(file)));
      const { problems, skipped } = await checkFiles(resume, files, null);
      assert.deepEqual(problems, []);
      for (const check of skipped) context.diagnostic(`not done: ${check}`);
    }
  });
});

describe('the Word file', () => {
  test('passes the checker in every version', () => { for (const [{ file }, problems] of every((resume) => checkWord(resume, unzip(wordFile(resume))))) assert.deepEqual(problems, [], file); });
  test('says its font in every style with a size, because some readers do not look for it anywhere else', () => {
    const sized = (wordParts(main).get('word/styles.xml') ?? '').match(/<w:rPr>(?:(?!<\/w:rPr>).)*<w:sz .*?<\/w:rPr>/g) ?? [];
    assert.ok(sized.length > 8);
    for (const style of sized) assert.match(style, /^<w:rPr><w:rFonts w:ascii="Arial"/);
  });
  test('is the same file every time', () => assert.ok(wordFile(main).equals(wordFile(main))));

  const tampering: readonly (readonly [string, string, (part: string) => string, RegExp])[] = [
    ['a skill taken out', 'word/document.xml', (part) => part.replace(`>${skill}<`, '><'), /the text changes/],
    ['a skill added', 'word/document.xml', (part) => part.replace(`>${skill}<`, `>${skill}, Kafka<`), /the text changes after .* found ".*Kafka/],
    ['white words', 'word/document.xml', (part) => part.replace('<w:t ', '<w:rPr><w:color w:val="FFFFFF"/></w:rPr><w:t '), /<w:color> has no place[\s\S]*FFFFFF/],
    ['hidden words', 'word/document.xml', (part) => part.replace('<w:rPr>', '<w:rPr><w:vanish/>'), /<w:vanish> has no place/],
    ['a table', 'word/document.xml', (part) => part.replace('<w:sectPr>', '<w:tbl></w:tbl><w:sectPr>'), /<w:tbl> has no place/],
    ['a heading that is only bold text', 'word/document.xml', (part) => part.replace('"Heading1"', '"BodyText"'), /the headings: found/],
    ['another address behind a link', 'word/_rels/document.xml.rels', (part) => part.replace('https://github.com/', 'https://example.com/'), /the links: found .*example\.com/],
    ['words for robots in the metadata', 'docProps/core.xml', (part) => part.replace('<dc:title>', '<cp:keywords>Kubernetes</cp:keywords><dc:title>'), /<cp:keywords> is left/],
    ['words too small to see', 'word/styles.xml', (part) => part.replace('<w:sz w:val="19"/>', '<w:sz w:val="2"/>'), /text of 1 points/],
  ];
  for (const [name, path, change, expected] of tampering) {
    test(`${name}: the checker says so`, () => {
      const parts = new Map(wordParts(main));
      const before = parts.get(path) ?? '';
      parts.set(path, change(before));
      assert.notEqual(parts.get(path), before, 'the test changed nothing');
      assert.match(checkWord(main, unzip(zip(parts))).join('\n'), expected);
    });
  }
  test('a damaged ZIP is refused', () => {
    const file = wordFile(main);
    const at = file.indexOf('word/document.xml') + 'word/document.xml'.length + 40;
    file[at] = (file[at] ?? 0) ^ 0xff;
    assert.throws(() => unzip(file));
  });
});

describe('the text that a program takes out', () => {
  const text = textOf(main).join('\n');
  const broken: readonly (readonly [string, string, RegExp])[] = [
    ['sections in another order', text.replace('Technical Skills', '@').replace('Professional Experience', 'Technical Skills').replace('@', 'Professional Experience'), /the sections are/],
    ['a heading stuck to the next line', text.replace('Education\n', 'Education '), /the sections are/],
    ['words stuck together', text.replace('Danilo de Morais', 'DanilodeMorais'), /starts with "DanilodeMorais"/],
    ['a character that broke', text.replace('–', '\ufffd'), /U\+FFFD/],
    ['a ligature', text.replace(/$/, '\ufb01'), /U\+FB01/],
    ['another date', text.replaceAll(period, period.replace('20', '19')), /" cannot be read/],
    ['another phone', text.replace('99220', '99221'), /cannot be read/],
    ['words at the end that are not of the resume', `${text}\nKubernetes Kafka`, /expected "nothing", found "Kubernetes Kafka"/],
  ];
  test('is accepted as it is, with bullets and page numbers around it', () => assert.deepEqual(checkText(main, `${text.replaceAll('\n', '\n• ')}\n\f${PERSON.name}, page 2`), []));
  for (const [name, changedText, expected] of broken) test(`${name}: the checker says so`, () => { assert.notEqual(changedText, text); assert.match(checkText(main, changedText).join('\n'), expected); });

  test('words that cannot be seen are found in a PDF', () => {
    const { ink } = COLOURS;
    const inkInPdf = [1, 3, 5].map((at) => (Number.parseInt(ink.slice(at, at + 2), 16) / 255).toFixed(4)).join(' ');
    assert.deepEqual(checkDrawing(main, `${inkInPdf} rg BT (a) Tj ET`), []);
    assert.match(checkDrawing(main, '1 1 1 rg BT (a) Tj ET').join(), /colour that is not/);
    assert.match(checkDrawing(main, 'q 1 g BT (a) Tj ET').join(), /colour that is not/);
    assert.match(checkDrawing(main, 'BT 3 Tr (a) Tj ET').join(), /invisible text/);
    const box = (y0: number, y1: number): string => `<page width="595" height="842">\n<word xMin="10" yMin="${y0}" xMax="20" yMax="${y1}">word</word>`;
    assert.deepEqual([checkBoxes(box(10, 22)).length, checkBoxes(box(10, 12)).length, checkBoxes(box(840, 852)).length], [0, 1, 1]);
  });
});

describe('a resume for one job', () => {
  /** A small career of its own, so that these rules do not depend on the words of the real one. */
  const invented = changed((copy) => {
    const item = (id: string, tags: readonly string[] = [], text = id): object => ({ id, status: 'confirmed', text: { en: text, pt: text }, tags });
    const ability = (id: string, text: string, synonyms: readonly string[], tags: readonly string[] = []): object => ({ ...item(id, tags, text), area: 'area', synonyms });
    const project = (id: string, stack: readonly string[], points: readonly (readonly string[])[]): object => ({ ...item(id), from: '2020', stack, stage: { en: 'Done.', pt: 'Done.' }, points: points.map((tags, index) => item(`${id}-${index}`, tags)) });
    copy.skills = { areas: [item('area')], skills: [ability('node', 'Node.js', ['NodeJS'], ['backend']), ability('rest', 'REST APIs', ['RESTful APIs', 'REST'], ['backend']), ability('postgres', 'PostgreSQL', ['Postgres']), ability('react', 'React', []), ability('sql', 'SQL', []), ability('llm', 'OpenAI API', ['OpenAI'], ['ai-automation'])] };
    copy.projects = [project('shop', ['node'], [['node'], []]), project('phone', ['react', 'sql'], [[], ['rest'], ['react']]), project('robot', ['llm'], [['llm'], []])];
    copy.experience = [{ ...item('job'), organisation: { en: 'Firm', pt: 'Firm' }, from: '2020', to: 'present', points: [item('sure'), { ...item('doubt'), status: 'pending', question: 'Is it?' }] }];
    for (const version of Object.values(copy.config.versions) as any[]) Object.assign(version, { skills: [{ area: 'area', items: ['node', 'react'] }], projects: [{ id: 'shop', points: ['shop-0'] }], experience: 'all' });
  });
  const base = invented.config.versions['main']!;
  const reading = readJob('Requirements:\n- RESTful APIs with NodeJS and Postgres\n- Kubernetes, Java or Go\n- React Native\n- 5+ years of experience\n- Good humour\nWe go far and rest.', invented, others);

  test('recognises other names, and does not mistake one thing for another', () => {
    assert.deepEqual(reading.matched.map((found) => found.skill.id), ['rest', 'node', 'postgres']);
    assert.deepEqual(reading.gaps.map(({ name }) => name), ['Kubernetes', 'Java', 'Go', 'React Native']);
    assert.deepEqual(reading.personal, ['5+ years of experience']);
    assert.deepEqual(reading.unread, ['Good humour']);
    for (const [line, term] of [['JavaScript', 'Java'], ['we go', 'Go'], ['MySQL', 'SQL'], ['Next.js', 'Next'], ['C++', 'C']] as const) assert.equal(mentions(line, term), null, `${line} is not ${term}`);
  });
  test('puts what the job asks for first, and adds a skill of the data that the version leaves out', () => {
    const version = arrange(invented, base, readJob('- React and SQL', invented, others), [5, 4]);
    assert.deepEqual(version.projects, [{ id: 'phone', points: ['phone-2', 'phone-0', 'phone-1'] }, { id: 'shop', points: ['shop-0', 'shop-1'] }, { id: 'robot', points: ['robot-0', 'robot-1'] }]);
    assert.deepEqual(version.skills, [{ area: 'area', items: ['react', 'sql', 'node'] }]);
    assert.equal(closestVersion(invented, readJob('- OpenAI', invented, others)), 'ai-automation');
    assert.equal(closestVersion(invented, readJob('- Kindness', invented, others)), 'main');
  });
  test('leaves out what nobody confirmed', () => {
    const sure = confirmedOnly(invented);
    assert.deepEqual(itemsOf(sure).filter(({ status }: Item) => status === 'pending'), []);
    assert.deepEqual(sure.experience[0]?.points.map(({ id }) => id), ['sure']);
  });
  test('the report says where each thing is shown, names every gap and promises no score', () => {
    const version = arrange(invented, base, reading, [1, 1]);
    const text = report(reading, version, buildResume(invented, version, 'en', caseUrl)!, invented, 'main');
    assert.match(text, /Node\.js: list of skills; shop\n/);
    assert.match(text, /PostgreSQL: only in the list of skills/);
    // One project shows it, and that project did not go in.
    assert.match(text, /REST APIs: only in the list of skills/);
    for (const { name } of reading.gaps) assert.ok(text.includes(name), name);
    assert.match(text, /It is a simulation[\s\S]*not a score/);
    assert.doesNotMatch(text, /\d\s*%|guarantee/);
  });
  test('the report does not count a point of a job that the version leaves out', () => {
    const [job] = data.experience;
    const [first, ...left] = job!.points;
    const gone = left.find(({ tags }) => tags.includes('docker'))!;
    const known = readJob('- Docker', data, others);
    const told = (points: readonly string[]): string => {
      const version = { ...arrange(data, data.config.versions['main']!, known, [1, 1]), projects: [], jobPoints: { [job!.id]: points } };
      return report(known, version, buildResume(data, version, 'en', caseUrl)!, data, 'main');
    };
    assert.match(told([first!.id]), /Docker: only in the list of skills/);
    assert.match(told([first!.id, gone.id]), new RegExp(`Docker: list of skills; ${job!.text.en}`));
  });
  test('a gap is named even on a line with something known', () => {
    assert.deepEqual(readJob('- AWS (EC2, RDS, S3, CloudFront, ECS Fargate) and java', data, others).gaps.map(({ name }) => name), ['S3', 'CloudFront', 'ECS', 'Java']);
  });
  test('has only facts of the real data, whatever the job asks for', () => {
    const everything = readJob([...Object.keys(others), ...data.skills.skills.map(({ text }) => text.en)].join('\n'), data, others);
    // The master one shows every fact. Only the note over its projects is another one, because it has more projects.
    const facts = new Set([...textOf(buildResume(data, data.config.versions['master']!, 'en', caseUrl)!), ...data.profile.notes.map(({ text }) => text.en)]);
    for (const [name, version] of Object.entries(data.config.versions)) for (const size of SIZES) {
      const resume = buildResume(data, { ...arrange(data, version, everything, size), files: { en: 'Test' } }, 'en', caseUrl)!;
      // The skills are written in another order on purpose, so they are compared one by one.
      const own = [resume.title.text, ...resume.sections[0]!.lines.map(({ runs }) => runs.map((run) => run.text).join(''))];
      assert.deepEqual(textOf({ ...resume, sections: resume.sections.filter(({ id }) => id !== 'skills') }).filter((line) => !facts.has(line) && !own.includes(line)), [], name);
      for (const id of resume.skills) assert.ok(data.skills.skills.some((known) => known.id === id), id);
    }
  });
  test('a term that jobs use is either a skill or a gap, never both', () => {
    const known = new Set(data.skills.skills.flatMap(({ text, synonyms }) => [text.en, text.pt, ...synonyms]).map((term) => term.toLowerCase()));
    for (const [name, synonyms] of Object.entries(others)) for (const term of [name, ...synonyms]) assert.ok(!known.has(term.toLowerCase()), `${term} is a skill now: take it out of requirement-terms.json`);
  });
});

test('the page and the Word file open the same addresses', async () => {
  const addresses = [...(await pageSource(ROOT, main)).matchAll(/ href="([^"]+)"/g)].map(([, url = '']) => url);
  assert.deepEqual([...new Set(addresses)], linksOf(main));
});

test('describing a PDF keeps its table of objects correct', () => {
  const objects = ['<</Creator (a long signature that has to go)>>', '<</Type /Catalog>>', '<</Kept true>>'];
  let file = '%PDF-1.4\n';
  const offsets = objects.map((body, index) => {
    const start = file.length;
    file += `${index + 1} 0 obj\n${body}\nendobj\n`;
    return `${String(start).padStart(10, '0')} 00000 n \n`;
  });
  file += `xref\n0 4\n0000000000 65535 f \n${offsets.join('')}trailer\n<</Size 4\n/Root 2 0 R\n/Info 1 0 R>>\nstartxref\n${file.length}\n%%EOF\n`;

  const text = describePdf(Buffer.from(file, 'latin1'), { title: 'Currículo', author: 'A', subject: 'B' }).toString('latin1');
  const table = Number(/startxref\n(\d+)/.exec(text)?.[1]);
  assert.ok(text.startsWith('xref', table));
  [...text.slice(table).matchAll(/^(\d{10}) 00000 n/gm)].forEach(([, offset], index) => assert.ok(text.startsWith(`${index + 1} 0 obj`, Number(offset))));
  assert.ok(text.includes(textString('Currículo')) && text.includes('/DisplayDocTitle true') && text.includes('<</Kept true>>'));
  assert.ok(!text.includes('signature'));
});

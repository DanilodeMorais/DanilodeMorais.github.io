/**
 * Writes a resume as a Word file. Everything is what Word itself would use: heading styles, a numbering definition for the
 * bullets, relationships for the links, a tab stop for the dates. No tables, no text boxes and no columns, because the programs
 * that read resumes lose their place in them. The only thing outside the body is the number of the second page onwards.
 *
 * The type is Arial: every system has it or a twin of the same widths, so the pages end at the same place everywhere.
 */
import { COLOURS } from '../../../src/resume/look.ts';
import { WORDS, linksOf, type Entry, type Line, type Look, type Resume, type Run } from '../../../src/resume/resume.ts';
import { zip } from './zip.ts';

const FONT = 'Arial';
/** Twentieths of a point, which is what Word measures in. */
const mm = (value: number): number => Math.round((value / 25.4) * 1440);
const pt = (value: number): number => Math.round(value * 20);
const PAPER = { width: 11906, height: 16838 } as const;
const MARGIN = { side: mm(18), top: mm(13), bottom: mm(13) } as const;
const TEXT_WIDTH = PAPER.width - 2 * MARGIN.side;
const BULLET = `<w:ind w:left="${mm(5)}" w:hanging="${mm(3.4)}"/>`;

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const RELATED = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PARTS = 'application/vnd.openxmlformats-officedocument.wordprocessingml';

const xml = (text: string): string => text.replace(/[&<>"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[character] ?? character);
const hex = (colour: string): string => colour.slice(1).toUpperCase();

export const wordFile = (resume: Resume): Buffer => zip(wordParts(resume));

/** The files inside, before they are compressed. */
export function wordParts(resume: Resume): ReadonlyMap<string, string> {
  const draft = resume.pending.length > 0;
  const links = linksOf(resume);
  const related = [['styles', 'styles.xml'], ['numbering', 'numbering.xml'], ['settings', 'settings.xml'], ['fontTable', 'fontTable.xml'], ['footer', 'footer1.xml'], ...(draft ? [['header', 'header1.xml']] : [])];
  return new Map([
    ['[Content_Types].xml', `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${PARTS}.document.main+xml"/>${related.map(([type, file]) => `<Override PartName="/word/${file}" ContentType="${PARTS}.${type}+xml"/>`).join('')}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`],
    ['_rels/.rels', `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${RELATED}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`],
    ['docProps/core.xml', `${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xml(resume.about.title)}</dc:title><dc:subject>${xml(resume.about.subject)}</dc:subject><dc:creator>${xml(resume.about.author)}</dc:creator><dc:language>${resume.locale}</dc:language></cp:coreProperties>`],
    ['word/document.xml', documentPart(resume, links)],
    ['word/_rels/document.xml.rels', `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${related.map(([type, file]) => `<Relationship Id="${type}" Type="${RELATED}/${type}" Target="${file}"/>`).join('')}${links.map((url, index) => `<Relationship Id="link${index + 1}" Type="${RELATED}/hyperlink" Target="${xml(url)}" TargetMode="External"/>`).join('')}</Relationships>`],
    ['word/styles.xml', stylesPart(resume.locale)],
    ['word/numbering.xml', `${HEAD}<w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:pStyle w:val="ListBullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr>${BULLET}</w:pPr><w:rPr><w:rFonts w:ascii="${FONT}" w:hAnsi="${FONT}" w:cs="${FONT}"/></w:rPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`],
    ['word/settings.xml', `${HEAD}<w:settings ${W}><w:zoom w:percent="100"/><w:defaultTabStop w:val="720"/><w:characterSpacingControl w:val="doNotCompress"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat><w:themeFontLang w:val="${resume.locale}"/></w:settings>`],
    ['word/fontTable.xml', `${HEAD}<w:fonts ${W}><w:font w:name="${FONT}"><w:altName w:val="Liberation Sans"/><w:panose1 w:val="020B0604020202020204"/><w:charset w:val="00"/><w:family w:val="swiss"/><w:pitch w:val="variable"/></w:font></w:fonts>`],
    ['word/footer1.xml', `${HEAD}<w:ftr ${W}><w:p><w:pPr><w:pStyle w:val="Footer"/></w:pPr><w:r><w:t xml:space="preserve">${xml(resume.name.text)}, ${WORDS[resume.lang].page} </w:t></w:r><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>2</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`],
    ...(draft ? [['word/header1.xml', `${HEAD}<w:hdr ${W}><w:p><w:pPr><w:pStyle w:val="Header"/></w:pPr><w:r><w:t>${xml(WORDS[resume.lang].draft)}</w:t></w:r></w:p></w:hdr>`] as const] : []),
  ]);
}

const STYLE_OF: Readonly<Record<Look, string>> = { text: 'BodyText', quiet: 'Details', point: 'ListBullet' };

function documentPart({ name, contacts, title, sections, pending }: Resume, links: readonly string[]): string {
  const run = (piece: Run, style = ''): string => {
    const looks = `${style || (piece.url ? '<w:rStyle w:val="Hyperlink"/>' : '')}${piece.strong ? '<w:b/>' : ''}${piece.pending ? `<w:shd w:val="clear" w:color="auto" w:fill="${hex(COLOURS.pending)}"/>` : ''}`;
    const text = `<w:r>${looks && `<w:rPr>${looks}</w:rPr>`}<w:t xml:space="preserve">${xml(piece.text)}</w:t></w:r>`;
    return piece.url ? `<w:hyperlink r:id="link${links.indexOf(piece.url) + 1}" w:history="1">${text}</w:hyperlink>` : text;
  };
  // Lines that belong together stay on one page: each asks to be kept with the next, except the last.
  const paragraph = (style: string, content: string, keep = false): string => `<w:p><w:pPr><w:pStyle w:val="${style}"/>${keep ? '<w:keepNext/>' : ''}</w:pPr>${content}</w:p>`;
  const line = ({ look, runs }: Line, keep = false): string => paragraph(STYLE_OF[look], runs.map((piece) => run(piece)).join(''), keep);
  const entry = ({ name: heading, period, lines }: Entry): string => [
    paragraph('Heading2', `${run(heading)}<w:r><w:tab/></w:r>${run(period, '<w:rStyle w:val="Period"/>')}`),
    ...lines.map((item, index) => line(item, index < lines.length - 1)),
  ].join('');
  const body = [
    paragraph('Title', run(name)),
    ...contacts.map((runs) => line({ look: 'text', runs })),
    paragraph('Subtitle', run(title)),
    ...sections.flatMap(({ heading, lines, entries }) => [paragraph('Heading1', run({ text: heading })), ...lines.map((item) => line(item)), ...entries.map(entry)]),
  ].join('\n');
  return `${HEAD}<w:document ${W}><w:body>
${body}
<w:sectPr>${pending.length ? '<w:headerReference w:type="default" r:id="header"/><w:headerReference w:type="first" r:id="header"/>' : ''}<w:footerReference w:type="default" r:id="footer"/><w:pgSz w:w="${PAPER.width}" w:h="${PAPER.height}"/><w:pgMar w:top="${MARGIN.top}" w:right="${MARGIN.side}" w:bottom="${MARGIN.bottom}" w:left="${MARGIN.side}" w:header="${mm(6)}" w:footer="${mm(6)}" w:gutter="0"/><w:titlePg/></w:sectPr></w:body></w:document>`;
}

const BOLD = '<w:b/>';

function stylesPart(locale: string): string {
  const paragraph = (id: string, name: string, looks: string, type = '', rest = '<w:basedOn w:val="Normal"/>'): string => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/>${rest}<w:qFormat/>${looks && `<w:pPr>${looks}</w:pPr>`}${type && `<w:rPr>${type}</w:rPr>`}</w:style>`;
  const spacing = (before: number, after: number, line = 1.08): string => `<w:spacing w:before="${pt(before)}" w:after="${pt(after)}" w:line="${Math.round(240 * line)}" w:lineRule="auto"/>`;
  // Some readers, macOS Quick Look among them, take the font and the size only from the style itself, not from what it is based on.
  const type = (size: number, colour: string = COLOURS.ink, weight = ''): string => `<w:rFonts w:ascii="${FONT}" w:hAnsi="${FONT}" w:cs="${FONT}"/>${weight}<w:color w:val="${hex(colour)}"/><w:sz w:val="${size * 2}"/><w:szCs w:val="${size * 2}"/>`;
  const next = '<w:basedOn w:val="Normal"/><w:next w:val="BodyText"/>';
  return `${HEAD}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${FONT}" w:hAnsi="${FONT}" w:eastAsia="${FONT}" w:cs="${FONT}"/><w:lang w:val="${locale}" w:eastAsia="${locale}" w:bidi="${locale}"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr>${spacing(0, 0)}</w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:pPr>${spacing(0, 0)}</w:pPr><w:rPr>${type(9.5)}</w:rPr></w:style>
<w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/></w:style>
${[
    paragraph('Title', 'Title', spacing(0, 4, 1), type(24, COLOURS.ink, BOLD), next),
    paragraph('Subtitle', 'Subtitle', `<w:pBdr><w:bottom w:val="single" w:sz="18" w:space="5" w:color="${hex(COLOURS.line)}"/></w:pBdr>${spacing(5, 0, 1)}`, type(10, COLOURS.ink, BOLD), next),
    paragraph('Heading1', 'heading 1', `<w:keepNext/><w:keepLines/>${spacing(10, 3, 1)}<w:outlineLvl w:val="0"/>`, type(12.5, COLOURS.ink, BOLD), next),
    paragraph('Heading2', 'heading 2', `<w:keepNext/><w:keepLines/><w:tabs><w:tab w:val="right" w:pos="${TEXT_WIDTH}"/></w:tabs>${spacing(6, 1, 1)}<w:outlineLvl w:val="1"/>`, type(10, COLOURS.ink, BOLD), next),
    paragraph('BodyText', 'Body Text', spacing(0, 2), type(9.5)),
    paragraph('Details', 'Details', '', type(9.5, COLOURS.quiet)),
    paragraph('ListBullet', 'List Bullet', `<w:keepLines/><w:numPr><w:numId w:val="1"/></w:numPr>${BULLET}`, type(9.5)),
    paragraph('Header', 'header', '<w:jc w:val="right"/>', type(8, COLOURS.line, BOLD)),
    paragraph('Footer', 'footer', '<w:jc w:val="right"/>', type(8, COLOURS.quiet)),
  ].join('\n')}
<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="${hex(COLOURS.ink)}"/><w:u w:val="single" w:color="${hex(COLOURS.quiet)}"/></w:rPr></w:style>
<w:style w:type="character" w:customStyle="1" w:styleId="Period"><w:name w:val="Period"/><w:rPr>${type(9, COLOURS.ink, '<w:b w:val="0"/>')}</w:rPr></w:style></w:styles>`;
}

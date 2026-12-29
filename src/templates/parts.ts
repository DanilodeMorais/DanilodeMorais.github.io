import type { CaseStudy } from '../contracts.ts';
import { html, svg, type Markup } from './html.ts';
import { bend, line } from './line.ts';
import { PERSON, type Context } from './site.ts';

/**
 * The end of the underground part. In a drawing, a zigzag break line says "the rest continues elsewhere":
 * above it is the ground, below it is daylight again, and the line goes through.
 */
export const surface: Markup = html`<div class="surface" aria-hidden="true">${svg`<svg viewBox="0 0 1600 200" preserveAspectRatio="xMidYMin slice" focusable="false">
  <path class="surface-ground" d="M-2 -2H1602V70H1110L1092 34L1062 106L1044 70H-2Z"/>
  <path class="surface-edge" d="M-2 70H1044L1062 106L1092 34L1110 70H1602"/>
  ${line(bend([{ x: 800, y: -8 }, { x: 800, y: 150 }, { x: 1610, y: 150 }], 34))}
</svg>`}</div>`;

const tree = (x: number, size: number): Markup => svg`<path class="tree" d="M${x} ${160 - size}l${size * 0.36} ${size * 0.44}h-${size * 0.16}l${size * 0.24} ${size * 0.4}h-${size * 0.88}l${size * 0.24} -${size * 0.4}h-${size * 0.16}Z"/><path class="trunk" d="M${x} 160v-${size * 0.18}"/>`;

/** Standing at x 1000 to 1110, on ground at y 153. */
export const bus: Markup = svg`<g class="bus"><path d="M1006 142V112a8 8 0 0 1 8 -8H1096a10 10 0 0 1 10 9L1110 126V142Z"/><path class="bus-glass" d="M1016 112H1034V126H1016ZM1040 112H1058V126H1040ZM1064 112H1082V126H1064ZM1088 112H1097L1101 126H1088Z"/><circle cx="1030" cy="144" r="9"/><circle cx="1088" cy="144" r="9"/></g>`;

/** The last drawing answers the first: the bus is at the school, and the ground is closed again. */
export const arrival: Markup = html`<div class="arrival" aria-hidden="true">${svg`<svg viewBox="0 0 1600 176" preserveAspectRatio="xMaxYMax slice" focusable="false">
  ${[[620, 66], [668, 48], [980, 74], [1030, 52], [1520, 82], [1566, 56]].map(([x = 0, size = 0]) => tree(x, size))}
  <path class="school" d="M1230 160V84H1310V52L1345 26L1380 52V84H1460V160Z"/><path class="school-roof" d="M1222 86L1240 64H1306V86ZM1384 86V64H1450L1468 86ZM1300 54L1345 18L1390 54Z"/>
  <path class="school-dark" d="M1331 160V124H1359V160ZM1246 104H1264V126H1246ZM1280 104H1298V126H1280ZM1392 104H1410V126H1392ZM1426 104H1444V126H1426Z"/><circle class="school-dark" cx="1345" cy="74" r="13"/><path class="school-hand" d="M1345 74L1340.5 79M1345 74H1354"/>
  <path class="surface-ground" d="M0 160H1600V178H0Z"/>
  ${line('M-10 160H1222')}
  <g transform="translate(95 0)">${bus}</g>
</svg>`}</div>`;

/** Opens a conversation with the first words already written. */
export const whatsappLink = ({ copy }: Context): string => `${PERSON.whatsapp}?text=${encodeURIComponent(copy.contact.whatsappMessage)}`;

/** What a profile is called: the last part of its address. */
const handle = (profile: string): string => profile.split('/').findLast(Boolean) ?? profile;

/** Every way to reach him, in the order he answers. */
export function contactLinks(context: Context): Markup {
  const { contact } = context.copy;
  return html`<ul class="contact-links">
    <li class="contact-main"><a href="mailto:${PERSON.email}"><span>${contact.email}</span> ${PERSON.email}</a></li>
    <li><a href="${whatsappLink(context)}"><span>${contact.whatsapp}</span> ${PERSON.phone}</a></li>
    <li><a href="${PERSON.linkedin}" rel="me"><span>LinkedIn</span> ${handle(PERSON.linkedin)}</a></li>
    <li><a href="${PERSON.github}" rel="me"><span>GitHub</span> ${handle(PERSON.github)}</a></li>
  </ul>`;
}

/** Numbers the way a section drawing carries them: on a dimension line. */
export const dimensions = (facts: CaseStudy['facts']): Markup => html`<dl class="dimensions">${facts.map(({ value, label }) => html`<div><dt>${label}</dt><dd>${value}</dd></div>`)}</dl>`;

/** Terms with a hyphen stay on one line: "45-second" and "AES-256-GCM" are read as one word. */
export const whole = (text: string): readonly Markup[] => text.split(/(\p{L}*\d*-?[\p{L}\d]+-[\p{L}\d]+)/u).map((part, index) => (index % 2 ? html`<span class="whole">${part}</span>` : html`${part}`));

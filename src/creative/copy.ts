import type { Lang, Localized } from '../contracts.ts';
import type { SceneName } from './media.ts';

/** What the game tells a beginner to do. */
export type Hint = 'hold' | 'release' | 'flip';

interface Titled {
  readonly title: string;
  readonly text: string;
}

export interface CreativeCopy {
  readonly locale: string;
  readonly opening: {
    readonly title: string;
    readonly text: string;
    /** Used when nothing moves: reduced motion, or no WebGL. */
    readonly stillText: string;
    readonly ride: string;
    readonly skip: string;
    /** The same link when there is no ride to skip. */
    readonly toGame: string;
    readonly scene: string;
    readonly plates: (woodenParts: string) => readonly [Titled, Titled, Titled];
  };
  readonly game: {
    readonly title: string;
    /** Each step is an emphasised gesture and what it does. */
    readonly steps: readonly (readonly [gesture: string, effect: string])[];
    readonly play: string;
    readonly preparing: string;
    /** What the one button is, on each kind of device. */
    readonly controls: Readonly<Record<'touch' | 'mouse', string>>;
    readonly carryOn: string;
    /** The button that stops the ride shown behind the menu, and starts it again. */
    readonly stopDemo: string;
    readonly startDemo: string;
    readonly scene: string;
    readonly unavailable: Titled;
    readonly sound: string;
    readonly quit: string;
    readonly points: string;
    readonly again: string;
    readonly toEvolution: string;
    readonly hints: Readonly<Record<Hint, string>>;
    readonly flips: readonly [string, string, string];
    readonly cleanLanding: string;
    readonly crash: Readonly<Record<'gap' | 'landing', string>>;
    readonly summary: (ride: { readonly metres: string; readonly flips: number; readonly speed: string }) => string;
    readonly newRecord: string;
    readonly record: (points: string) => string;
  };
  readonly notes: {
    readonly title: string;
    readonly pace: Titled & { readonly reading: (steps: string, frames: string) => string };
    readonly sharpness: Titled & { readonly reading: (percent: string) => string };
    readonly curve: Titled & { readonly reading: (points: string) => string };
    /** Shown until the game has run once. */
    readonly waiting: string;
  };
  readonly evolution: {
    readonly title: string;
    readonly text: string;
    readonly drag: string;
    readonly first: string;
    readonly final: string;
    readonly slider: string;
    readonly sliderValue: (firstPercent: number) => string;
    readonly scenes: string;
    readonly scene: Readonly<Record<SceneName, { readonly name: string; readonly change: string }>>;
    readonly facts: string;
  };
}

const en: CreativeCopy = {
  locale: 'en',
  opening: {
    title: 'My name is a bike track',
    text: 'Scroll to ride it. One wooden line writes every letter, goes through the “o” and comes out in a canyon, where the bike is yours for 45 seconds.',
    stillText: 'One wooden line writes every letter. In the canyon below, the bike is yours for 45 seconds.',
    ride: 'Start the descent',
    skip: 'Skip to the game',
    toGame: 'Go to the game',
    scene: 'The name Danilo written by a single wooden track above a sea of clouds, with a cyclist about to ride down it',
    plates: (woodenParts) => [
      { title: 'One line', text: 'The six letters are a single curve. The boards, the camera and the wheels all follow it.' },
      { title: `${woodenParts} wooden parts`, text: 'Boards, posts and braces are the same box, repeated by the graphics card in one draw call.' },
      { title: 'Through the “o”', text: 'Mountains, clouds and track are drawn live in your browser. Only the canyon inside the letter is a film.' },
    ],
  },
  game: {
    title: 'Now you ride. It’s one button.',
    steps: [
      ['Hold', 'on the way down to pick up speed'],
      ['Let go', 'on the way up to fly'],
      ['Hold in the air', 'to flip'],
    ],
    play: 'Play for 45 seconds',
    preparing: 'Building the canyon…',
    controls: { touch: 'The button is the whole screen.', mouse: 'The button is the mouse or the space bar. Esc quits.' },
    carryOn: 'Continue without playing',
    stopDemo: 'Stop the animation',
    startDemo: 'Start the animation',
    scene: 'The cyclist riding the same wooden track, now through a canyon at sunset',
    unavailable: { title: 'The game needs WebGL 2', text: 'This browser does not offer it. The rest of the page works as usual.' },
    sound: 'Sound',
    quit: 'Quit',
    points: 'points',
    again: 'Play again',
    toEvolution: 'See the game he comes from',
    hints: { hold: 'Hold', release: 'Let go', flip: 'Hold to flip' },
    flips: ['Backflip', 'Double backflip', 'Triple backflip'],
    cleanLanding: 'Clean landing',
    crash: { gap: 'Not enough speed', landing: 'Crash' },
    summary: ({ metres, flips, speed }) => `${metres} m, ${flips} ${flips === 1 ? 'flip' : 'flips'}, ${speed} km/h top speed.`,
    newRecord: 'That’s your new record.',
    record: (points) => `Your record is ${points}.`,
  },
  notes: {
    title: 'Under the track',
    pace: {
      title: 'The ride does not depend on the screen',
      text: 'The rules advance in fixed steps of 1/120 of a second and know nothing about drawing. The same presses give the same score on any device, and the tests play whole rides without a screen.',
      reading: (steps, frames) => `${steps} physics steps and ${frames} frames in the last second`,
    },
    sharpness: {
      title: 'It gives up sharpness, not pace',
      text: 'Every 50 frames the game looks at the median time. Above 21.5 ms, it draws with fewer pixels. Controls and physics stay the same.',
      reading: (percent) => `Drawing at ${percent} of the resolution`,
    },
    curve: {
      title: 'The track is one curve',
      text: 'Boards, rails, posts, camera and wheels all ask the same curve where they are. This drawing is that curve too, seen from the front.',
      reading: (points) => `${points} points, all the same distance apart`,
    },
    waiting: 'Measured while the game is on screen',
  },
  evolution: {
    title: 'From the first version to the final game',
    text: 'APEX DESCENT: FURY LINE is my downhill game for Mac, and the rider above comes from it. On one side, the start of development. On the other, what it became.',
    drag: 'Drag the line to see it evolve',
    first: 'First version',
    final: 'Final version',
    slider: 'Compare the first version with the final version',
    sliderValue: (first) => `First version on ${first}% of the picture, final version on ${100 - first}%`,
    scenes: 'Scene of the game',
    scene: {
      start: { name: 'Start', change: 'It began with planks and riders in a single colour. Now they wear names and numbers, and there is snow on the ground and a crowd at the gate.' },
      jump: { name: 'Jump', change: 'It began with a body made of capsules and boxes. Now the rider stretches out behind the bike and the suspension has room to work.' },
      village: { name: 'Village', change: 'It began with the word “village” on the screen and no house in sight. Now there are houses, fences and a pack of riders to get past.' },
      finish: { name: 'Finish', change: 'It began with a crowd of coloured pills. Now there are people, banners and the name of whoever is riding next to you.' },
    },
    facts: 'Three mountains, eight riders, six modes and a twelve-race career. Made in Godot between 24 and 27 December 2026.',
  },
};

const pt: CreativeCopy = {
  locale: 'pt-BR',
  opening: {
    title: 'Meu nome é uma pista de bike',
    text: 'Role a página para descer. Uma só linha de madeira escreve todas as letras, passa por dentro do “o” e sai num cânion, onde a bike é sua por 45 segundos.',
    stillText: 'Uma só linha de madeira escreve todas as letras. No cânion, logo abaixo, a bike é sua por 45 segundos.',
    ride: 'Começar a descida',
    skip: 'Pular para o jogo',
    toGame: 'Ir para o jogo',
    scene: 'O nome Danilo escrito por uma única pista de madeira sobre um mar de nuvens, com um ciclista prestes a descer por ela',
    plates: (woodenParts) => [
      { title: 'Uma linha só', text: 'As seis letras são uma única curva. As tábuas, a câmera e as rodas seguem por ela.' },
      { title: `${woodenParts} peças de madeira`, text: 'Tábuas, pilares e travessas são a mesma caixa, repetida pela placa de vídeo numa única chamada.' },
      { title: 'Por dentro do “o”', text: 'Montanhas, nuvens e pista são desenhadas na hora, no seu navegador. Só o cânion dentro da letra é um filme.' },
    ],
  },
  game: {
    title: 'Agora é com você. É um botão só.',
    steps: [
      ['Segure', 'na descida para ganhar velocidade'],
      ['Solte', 'na subida para voar'],
      ['Segure no ar', 'para girar'],
    ],
    play: 'Jogar 45 segundos',
    preparing: 'Montando o cânion…',
    controls: { touch: 'O botão é a tela inteira.', mouse: 'O botão é o mouse ou a barra de espaço. Esc sai do jogo.' },
    carryOn: 'Seguir sem jogar',
    stopDemo: 'Parar a animação',
    startDemo: 'Voltar a animar',
    scene: 'O ciclista descendo pela mesma pista de madeira, agora num cânion ao pôr do sol',
    unavailable: { title: 'O jogo precisa de WebGL 2', text: 'Este navegador não oferece esse recurso. O resto da página funciona normalmente.' },
    sound: 'Som',
    quit: 'Sair',
    points: 'pontos',
    again: 'Jogar de novo',
    toEvolution: 'Ver o jogo de onde ele veio',
    hints: { hold: 'Segure', release: 'Solte', flip: 'Segure para girar' },
    flips: ['Mortal', 'Duplo mortal', 'Triplo mortal'],
    cleanLanding: 'Pouso limpo',
    crash: { gap: 'Faltou embalo', landing: 'Caiu' },
    summary: ({ metres, flips, speed }) => `${metres} m, ${flips} ${flips === 1 ? 'mortal' : 'mortais'}, ${speed} km/h no máximo.`,
    newRecord: 'É o seu novo recorde.',
    record: (points) => `Seu recorde é ${points}.`,
  },
  notes: {
    title: 'Por baixo da pista',
    pace: {
      title: 'A corrida não depende da tela',
      text: 'As regras avançam em passos fixos de 1/120 de segundo e não sabem nada de desenho. Os mesmos toques dão a mesma pontuação em qualquer aparelho, e os testes jogam partidas inteiras sem tela.',
      reading: (steps, frames) => `${steps} passos de física e ${frames} quadros no último segundo`,
    },
    sharpness: {
      title: 'Abre mão da nitidez, não do ritmo',
      text: 'A cada 50 quadros, o jogo olha o tempo mediano. Acima de 21,5 ms, passa a desenhar com menos pixels. Os controles e a física continuam iguais.',
      reading: (percent) => `Desenhando com ${percent} da resolução`,
    },
    curve: {
      title: 'A pista é uma curva só',
      text: 'Tábuas, trilhos, pilares, câmera e rodas perguntam à mesma curva onde estão. Este desenho também é ela, vista de frente.',
      reading: (points) => `${points} pontos, todos à mesma distância`,
    },
    waiting: 'Medido enquanto o jogo está na tela',
  },
  evolution: {
    title: 'Da primeira versão ao jogo final',
    text: 'APEX DESCENT: FURY LINE é o meu jogo de downhill para Mac, e o ciclista aí de cima veio dele. De um lado, o começo do desenvolvimento. Do outro, o que ele se tornou.',
    drag: 'Arraste a linha para ver a evolução',
    first: 'Primeira versão',
    final: 'Versão final',
    slider: 'Comparar a primeira versão com a versão final',
    sliderValue: (first) => `Primeira versão em ${first}% da imagem, versão final em ${100 - first}%`,
    scenes: 'Cena do jogo',
    scene: {
      start: { name: 'Largada', change: 'Começou com tábuas e pilotos de uma cor só. Hoje eles têm nome e número, e há neve no chão e público no portão.' },
      jump: { name: 'Salto', change: 'Começou com um corpo feito de cápsulas e caixas. Hoje o piloto se estica atrás da bike e a suspensão tem curso para trabalhar.' },
      village: { name: 'Vila', change: 'Começou com a palavra “vila” na tela e nenhuma casa à vista. Hoje há casas, cercas e um pelotão para ultrapassar.' },
      finish: { name: 'Chegada', change: 'Começou com uma torcida de pílulas coloridas. Hoje há pessoas, faixas e o nome de quem está ao seu lado.' },
    },
    facts: 'Três montanhas, oito competidores, seis modos e uma carreira de doze provas. Feito em Godot, de 24 a 27 de dezembro de 2026.',
  },
};

const copy: Localized<CreativeCopy> = { en, pt };
export const creativeCopy = (lang: Lang): CreativeCopy => copy[lang];

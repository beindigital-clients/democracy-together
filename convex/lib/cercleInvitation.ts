import { escapeHtml } from './emailContent';
import { emailDocument, emailKit, siteOrigin } from './emailLayout';
import type { SiteLocale } from './locales';
import type { SenderIdentity } from './cercleMailing';
import { signatoryTitle, type Signatory } from './cercleSignatories';
import {
  cercleConfirmationUrl,
  cercleUnsubscribePageUrl,
} from './cercleMailingContent';

// THE INVITATION TO THE CERCLE DES AMIS, AS AN E-MAIL.
//
// The letter is Philippe Kourilsky's (validated by Abdou Samb on 17/11/2026
// and by the legal referent on 24/11/2026), in the body of the message, as
// chosen on 23/11/2026. What only the e-mail format adds: the "on behalf of"
// banner, the two answers ("Je rejoins le Cercle" / "Non merci"), the sentence
// that announces the attachments, and the footer.
//
// The message carries NO unsubscribe link and no `List-Unsubscribe` header: it
// is an announcement to the people's own contacts, not a newsletter. The way
// to say no is the "Non merci" button, which puts the address on the list of
// people never written to again (the same suppression entry as an
// unsubscription, so a new import cannot bring them back).
//
// The letter exists in French and English. Every other language reads the
// English one, with the English documents.

export type LetterLocale = 'fr' | 'en';

export function letterLocale(loc: SiteLocale): LetterLocale {
  return loc === 'fr' ? 'fr' : 'en';
}

type Point = {
  title: string;
  paragraphs: string[];
  link: { label: string; path: string } | null;
};

type Letter = {
  subject: string;
  preheader: string;
  title: string;
  banner: string;
  intro: string[];
  question: string;
  intro2: string[];
  pointsTitle: string;
  points: Point[];
  joinTitle: string;
  join: string;
  yes: string;
  no: string;
  noNote: string;
  siteTitle: string;
  site: string;
  annexes: string;
  close: string;
  signoff: string;
  attachments: string;
  reason: string;
};

// `{name}` and `{title}` are the signatory's, already escaped.
const LETTERS: Record<LetterLocale, Letter> = {
  fr: {
    subject: '{name} vous invite au Cercle des amis de Democracy Together',
    preheader:
      '{name} vous invite à rejoindre le Cercle des amis de Democracy Together.',
    title: 'Rejoignez le Cercle des amis de Democracy Together',
    banner:
      'Ce message vous est adressé de la part de <strong>{name}</strong>, {title}. Pour lui écrire, répondez simplement à ce message : l’association le lui transmettra.',
    intro: [
      'Chère amie, cher ami,',
      'Vous trouverez ci-joint la plaquette et la note de présentation de Democracy Together. La plaquette existe pour l’instant en trois langues, et elle grandira avec le projet.',
      'Et le projet démarre sous d’excellents auspices !',
      'Il n’en est qu’à ses débuts, et pourtant il suscite déjà beaucoup d’intérêt, souvent un véritable enthousiasme. Presque toutes les personnes à qui nous en avons parlé nous ont dit oui tout de suite.',
    ],
    question: 'Une question revient sans cesse : « Que puis-je faire ? »',
    intro2: [
      'Voici quelques réponses. Elles évolueront avec le projet : après le lancement viendra le temps de consolider et de grandir, et les façons de s’impliquer deviendront plus précises, plus spécialisées ou plus larges.',
      'Pour commencer, nous créons le Cercle des amis de Democracy Together. Nous serions très heureux que vous en fassiez partie.',
    ],
    pointsTitle: 'Au sein du Cercle, vous pourrez :',
    points: [
      {
        title: 'Nous dire ce qui vous préoccupe',
        paragraphs: [
          'Partagez, en toute simplicité, les questions qui vous tiennent le plus à cœur : celles qui mériteraient qu’on y réfléchisse ensemble, et qui pourraient un jour mener à une action, ou celles sur lesquelles vous avez quelque chose à apporter. Quelques lignes suffisent, un texte plus long est tout aussi bienvenu, et vous pouvez revenir aussi souvent que vous le souhaitez.',
          'Vos textes restent dans un espace privé du site, ouvert seulement aux participants actifs de l’initiative, dont les Amis comme vous. Ils nous aideront à choisir les sujets des think tanks à venir. Et si la discussion s’engage sur le vôtre, nous serons heureux que vous y preniez part.',
        ],
        link: {
          label: 'Ouvrir l’espace privé du Cercle',
          path: '/fr/espace-membre/cercle',
        },
      },
      {
        title: 'Écrire pour KOHOP',
        paragraphs: [
          'Si l’envie vous prend d’aller plus loin, vous pouvez publier un texte plus construit sur KOHOP (la plaquette en explique le format). Il sera publié en accès libre, avec les noms et les commentaires de deux ou trois relecteurs que vous choisissez vous-même. Le texte reste le vôtre : vous pouvez le reprendre où bon vous semble.',
          'C’est souvent plus simple qu’on ne le croit. Si vous avez déjà réfléchi ou écrit sur un sujet, dans un article ou un livre par exemple, il suffit d’en tirer une idée forte et de l’argumenter clairement pour la faire connaître à un public plus large.',
        ],
        link: { label: 'Découvrir KOHOP', path: '/fr/kohop' },
      },
      {
        title: 'En parler autour de vous',
        paragraphs: [
          'Si vous pensez à des amis de confiance que l’initiative pourrait intéresser, parlez-leur-en et faites-leur suivre cette lettre, la plaquette et la note de présentation. Pourquoi ne pas les encourager, eux aussi, à écrire pour KOHOP ?',
        ],
        link: null,
      },
      {
        title: 'Avoir de nos nouvelles',
        paragraphs: [
          'Une lettre d’information vous racontera régulièrement ce que nous faisons, où nous en sommes et ce que nous préparons.',
        ],
        link: null,
      },
      {
        title: 'Et nous soutenir',
        paragraphs: [
          'De toutes les façons possibles (y compris financières, par des contributions personnelles, des mises en relation, des recommandations, etc.).',
        ],
        link: { label: 'Faire un don', path: '/fr/don' },
      },
    ],
    joinTitle: 'Pour nous rejoindre',
    join: 'Il suffit de remplir une courte demande en ligne et d’y joindre un petit CV (moins de dix lignes) au format PDF. Elle sera lue par le président de l’association (ou son équipe). Dès qu’elle est acceptée, vous recevez un e-mail pour entrer dans l’espace du Cercle.',
    yes: 'Je rejoins le Cercle',
    no: 'Non merci',
    noNote:
      'Si l’invitation ne vous intéresse pas, « Non merci » nous le fait savoir, et nous ne vous écrirons plus.',
    siteTitle: 'Un mot sur le site',
    site: 'Pour l’instant, le site de Democracy Together n’est pas encore public. Il se trouve à une adresse provisoire, democracy-together.vercel.app, qui n’est pas référencée : seules les personnes à qui nous la donnons la connaissent. Quand nous déciderons de l’ouvrir à tous, il passera à son adresse officielle, democracy-together.org, et votre compte restera valable. Les liens de cette lettre fonctionnent déjà : vous pouvez nous rejoindre et écrire dès maintenant.',
    annexes:
      'Pour que tout cela soit plus parlant, deux exemples sont joints à ce message : un message destiné à l’espace privé du Cercle (annexe 1) et une contribution publiée sur KOHOP avec ses commentaires (annexe 2).',
    close:
      'Nous espérons de tout cœur pouvoir compter sur vous, et vous retrouver bientôt parmi nous.',
    signoff: 'Bien amicalement,',
    attachments:
      'Pièces jointes : plaquette de présentation, note de présentation, annexe 1 (exemples de messages pour le Cercle), annexe 2 (exemple de contribution à KOHOP).',
    reason:
      'Vous recevez ce message parce que {name} a souhaité vous inviter au Cercle des amis. Votre adresse ne sert qu’à cette invitation.',
  },
  en: {
    subject:
      '{name} invites you to the Circle of Friends of Democracy Together',
    preheader:
      '{name} invites you to join the Circle of Friends of Democracy Together.',
    title: 'Join the Circle of Friends of Democracy Together',
    banner:
      'This message is sent to you on behalf of <strong>{name}</strong>, {title}. To write to {name}, simply reply to this message: the association will pass it on.',
    intro: [
      'Dear friend,',
      'Please find attached the brochure and the presentation note of Democracy Together. The brochure is available in three languages for now, and it will grow with the project.',
      'And the project is off to an excellent start!',
      'It is only beginning, and yet it already draws a great deal of interest, often real enthusiasm. Almost everyone we have spoken to said yes straight away.',
    ],
    question: 'One question keeps coming back: “What can I do?”',
    intro2: [
      'Here are a few answers. They will change as the project grows: after the launch will come the time to consolidate and expand, and the ways to get involved will become more precise, more specialised or broader.',
      'To begin with, we are creating the Circle of Friends of Democracy Together. We would be delighted if you would join it.',
    ],
    pointsTitle: 'As a member of the Circle, you can:',
    points: [
      {
        title: 'Tell us what concerns you',
        paragraphs: [
          'Share, quite simply, the questions you care about most: those that deserve to be thought through together, and that might one day lead to action, or those on which you have something to contribute. A few lines are enough, a longer text is just as welcome, and you can come back as often as you like.',
          'Your texts stay in a private area of the website, open only to the active participants in the initiative, Friends like you among them. They will help us choose the topics of the coming think tanks. And if a discussion starts on yours, we will be glad to have you take part.',
        ],
        link: {
          label: 'Open the Circle’s private area',
          path: '/en/espace-membre/cercle',
        },
      },
      {
        title: 'Write for KOHOP',
        paragraphs: [
          'If you feel like going further, you can publish a more developed text on KOHOP (the brochure explains the format). It will be published in open access, with the names and comments of two or three reviewers you choose yourself. The text remains yours: you can reuse it wherever you wish.',
          'It is often simpler than people think. If you have already thought or written about a subject, in an article or a book for instance, all it takes is to draw one strong idea from it and argue it clearly, so that it reaches a wider audience.',
        ],
        link: { label: 'Discover KOHOP', path: '/en/kohop' },
      },
      {
        title: 'Spread the word',
        paragraphs: [
          'If you know trusted friends who might be interested in the initiative, tell them about it and pass on this letter, the brochure and the presentation note. Why not encourage them, too, to write for KOHOP?',
        ],
        link: null,
      },
      {
        title: 'Hear from us',
        paragraphs: [
          'A newsletter will regularly tell you what we are doing, where we stand and what we are preparing.',
        ],
        link: null,
      },
      {
        title: 'And support us',
        paragraphs: [
          'In every way possible (financially too, through personal contributions, introductions, recommendations, and so on).',
        ],
        link: { label: 'Make a donation', path: '/en/don' },
      },
    ],
    joinTitle: 'How to join',
    join: 'Simply fill in a short online request and attach a brief CV (under ten lines) as a PDF. It will be read by the president of the association (or the president’s team). As soon as it is accepted, you receive an e-mail to enter the Circle’s area.',
    yes: 'I join the Circle',
    no: 'No, thank you',
    noNote:
      'If the invitation does not interest you, “No, thank you” lets us know, and we will not write to you again.',
    siteTitle: 'A word about the website',
    site: 'For now, the Democracy Together website is not yet public. It sits at a temporary address, democracy-together.vercel.app, which is not indexed by search engines: only the people we give it to know it. When we decide to open it to everyone, it will move to its official address, democracy-together.org, and your account will remain valid. The links in this letter already work: you can join us and write right now.',
    annexes:
      'To make all this more concrete, two examples are attached to this message: a message for the Circle’s private area (annex 1) and a contribution published on KOHOP with its comments (annex 2).',
    close:
      'We very much hope we can count on you, and look forward to welcoming you soon.',
    signoff: 'With warm regards,',
    attachments:
      'Attached: presentation brochure, presentation note, annex 1 (examples of messages for the Circle), annex 2 (example of a KOHOP contribution).',
    reason:
      'You are receiving this message because {name} wished to invite you to the Circle of Friends. Your address is used only for this invitation.',
  },
};

const IDENTITY_LINE: Record<LetterLocale, string> = {
  fr: 'Message envoyé par',
  en: 'Message sent by',
};

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

function fill(text: string, name: string, title: string): string {
  return text.replaceAll('{name}', name).replaceAll('{title}', title);
}

export type InvitationEmail = {
  subject: string;
  html: string;
  /** "Je rejoins le Cercle": confirms the address, then leads to the request. */
  joinUrl: string;
  /** "Non merci": the person asks never to be written to again. */
  declineUrl: string;
};

/**
 * The invitation for one person. `token` is their single-use confirmation
 * token, `declineToken` the token of the "Non merci" link. No unsubscribe link,
 * no `List-Unsubscribe` header: see the top of this file.
 */
export function cercleInvitationEmail(args: {
  locale: SiteLocale;
  signatory: Signatory;
  token: string;
  declineToken: string;
  sender: SenderIdentity;
}): InvitationEmail {
  const { locale: loc, signatory } = args;
  const lang = letterLocale(loc);
  const L = LETTERS[lang];
  const name = escapeHtml(signatory.name);
  const title = lowerFirst(escapeHtml(signatoryTitle(signatory, loc)));
  const titleCase = escapeHtml(signatoryTitle(signatory, loc));
  const origin = siteOrigin();
  // The links of the letter follow the language of the letter, the answers
  // follow the person's own language (their confirmation page).
  const joinUrl = cercleConfirmationUrl(args.token, loc);
  const declineUrl = cercleUnsubscribePageUrl(args.declineToken, loc);
  const kit = emailKit(loc);
  const p = (t: string) => kit.paragraph(t);

  const heading = (text: string, size: number, margin: string) =>
    `<h2 class="dt-strong" style="margin:${margin};font-family:Newsreader, Georgia, 'Times New Roman', serif;font-size:${size}px;line-height:${Math.round(size * 1.3)}px;font-weight:500;color:#16191f;">${text}</h2>`;

  const panel = (inner: string) =>
    `<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="margin:0 0 26px;border-collapse:separate;"><tr><td class="dt-panel" bgcolor="#f8f6f0" style="background-color:#f8f6f0;border:1px solid #e4e0d5;border-left:4px solid #f58b1a;border-radius:10px;padding:14px 18px;">${inner}</td></tr></table>`;

  const answerButton = (href: string, label: string, primary: boolean) => {
    const bg = primary ? '#1f3d6e' : '#ffffff';
    const fg = primary ? '#ffffff' : '#1f3d6e';
    return `<td class="${primary ? 'dt-btn' : ''}" bgcolor="${bg}" style="background-color:${bg};border:1px solid #1f3d6e;border-radius:8px;"><a href="${escapeHtml(href)}" target="_blank" style="display:inline-block;padding:13px 24px;font-family:'IBM Plex Sans', 'Segoe UI', Helvetica, Arial, sans-serif;font-size:16px;line-height:20px;font-weight:600;color:${fg};text-decoration:none;border-radius:8px;">${label}</a></td>`;
  };

  const absolute = (path: string) => `${origin}${path}`;
  const pointsHtml = L.points
    .map((pt, i) => {
      const paras = pt.paragraphs.map((x) => p(x)).join('');
      const link = pt.link
        ? kit.note(kit.link(absolute(pt.link.path), pt.link.label))
        : '';
      return (
        heading(
          `<span style="color:#f58b1a;">${i + 1}.</span> ${pt.title}`,
          18,
          '18px 0 8px',
        ) +
        paras +
        link
      );
    })
    .join('');

  const answers =
    `<table role="presentation" border="0" cellpadding="0" cellspacing="0" style="margin:0 0 14px;"><tr>` +
    answerButton(joinUrl, L.yes, true) +
    `<td width="12" style="width:12px;">&nbsp;</td>` +
    answerButton(declineUrl, L.no, false) +
    `</tr></table>`;

  const body =
    panel(
      `<p class="dt-text" style="margin:0;font-family:'IBM Plex Sans', 'Segoe UI', Helvetica, Arial, sans-serif;font-size:15px;line-height:24px;color:#16191f;">${fill(L.banner, name, title)}</p>`,
    ) +
    L.intro.map((x) => p(x)).join('') +
    `<p class="dt-text" style="margin:0 0 18px;font-family:Newsreader, Georgia, 'Times New Roman', serif;font-size:18px;line-height:29px;font-style:italic;color:#16191f;">${L.question}</p>` +
    L.intro2.map((x) => p(x)).join('') +
    heading(L.pointsTitle, 21, '26px 0 10px') +
    pointsHtml +
    panel(
      heading(L.joinTitle, 20, '0 0 10px') +
        p(L.join) +
        answers +
        kit.note(L.noNote) +
        kit.fallback(joinUrl),
    ) +
    heading(L.siteTitle, 18, '8px 0 8px') +
    p(L.site) +
    p(L.annexes) +
    p(L.close) +
    p(L.signoff) +
    p(`<strong>${name}</strong><br/>${titleCase}`) +
    kit.note(L.attachments);

  const sender = args.sender;
  const reason = `${fill(L.reason, name, title)}<br/>${IDENTITY_LINE[lang]} ${escapeHtml(sender.name)}, ${escapeHtml(sender.address)}.`;

  return {
    subject: fill(L.subject, signatory.name, ''),
    html: emailDocument({
      loc,
      title: L.title,
      preheader: fill(L.preheader, signatory.name, ''),
      body,
      reason,
    }),
    joinUrl,
    declineUrl,
  };
}

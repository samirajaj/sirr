import { gradients, lockup, palette, place, svg } from './art.mjs';

// Repository links have one preview across languages. Match the English README.
export function repositoryCard() {
  const wordmark = lockup('en').replace(/^<svg[^>]*>|<\/svg>$/g, '').replace(gradients, '');
  return svg(1280, 640, gradients + `
    <rect width="1280" height="640" fill="${palette.background}"/>
    <circle cx="1136" cy="274" r="488" fill="#E9EDFF"/>
    <circle cx="1136" cy="274" r="388" fill="#D9E1FF"/>
    <circle cx="1136" cy="274" r="288" fill="#C7D3FF"/>
    ${place(88, 78, 0.54, wordmark)}
    <g font-family="Geist" fill="${palette.base}">
      <g font-size="80" font-weight="700" letter-spacing="-3">
        <text x="84" y="316">Self-hosted</text>
        <text x="84" y="401">messaging.</text>
      </g>
      <text x="88" y="536" font-size="31" fill="#48516B">Open source · In development</text>
    </g>
    <path fill="${palette.card}" d="M802 124h212a73 73 0 0 1 73 73v45a73 73 0 0 1-73 73H846l-66 48v-51a74 74 0 0 1-51-70v-45a73 73 0 0 1 73-73Z"/>
    <path d="M801 199h187M801 239h109" fill="none" stroke="${palette.accent}" stroke-width="19" stroke-linecap="round"/>
    <path fill="url(#top)" d="M916 288h184a82 82 0 0 1 82 82v32a82 82 0 0 1-55 78v58l-74-54H916a82 82 0 0 1-82-82v-32a82 82 0 0 1 82-82Z"/>
    <g fill="${palette.card}">
      <circle cx="947" cy="386" r="16"/><circle cx="1008" cy="386" r="16"/><circle cx="1069" cy="386" r="16"/>
    </g>
    <g transform="translate(1098 154)">
      <circle r="77" fill="${palette.base}"/>
      <g fill="none" stroke="${palette.card}" stroke-width="7" stroke-linecap="round">
        <path d="M0-47a47 47 0 1 1-47 47M0-25V0l19 12"/>
        <path d="M-44-16a47 47 0 0 1 30-29" stroke-dasharray="0.2 14.5"/>
      </g>
    </g>`);
}

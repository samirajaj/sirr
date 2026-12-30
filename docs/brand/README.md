# Sirr · سِرّ

![Sirr visual identity with the bilingual lockup, logo variants, app icons, color values and type samples](identity.png)

## Artwork

The supplied brand board is the reference for the symbol, two wordmarks and palette. The [vector paths](../../scripts/brand/art.mjs) are hand-traced from that raster reference. Keep these paths together so letterforms, Arabic marks and spacing remain stable across platforms.

| Use | Light surface | Dark surface |
| --- | --- | --- |
| Arabic website | [Arabic](../../apps/web/public/brand/ar.svg) | [Arabic on dark](../../apps/web/public/brand/ar-dark.svg) |
| English website | [English](../../apps/web/public/brand/en.svg) | [English on dark](../../apps/web/public/brand/en-dark.svg) |
| Bilingual documents | [Horizontal](../../apps/web/public/brand/horizontal.svg) | [Horizontal on dark](../../apps/web/public/brand/horizontal-dark.svg) |
| Wide display with both scripts | [Signature](../../apps/web/public/brand/signature.svg) | [Signature on dark](../../apps/web/public/brand/signature-dark.svg) |
| Tall placements | [Stacked](../../apps/web/public/brand/stacked.svg) | [Stacked on dark](../../apps/web/public/brand/stacked-dark.svg) |
| Compact placement | [Symbol](../../apps/web/public/brand/symbol.svg) | [Reverse](../../apps/web/public/brand/symbol-reverse.svg) |
| Single ink | [Solid](../../apps/web/public/brand/horizontal-mono.svg) | [White](../../apps/web/public/brand/horizontal-reverse.svg) |

Use the [SVG originals and transparent PNG exports](../../apps/web/public/brand) at their natural aspect ratios. Leave at least one symbol corner radius clear on all sides. Keep the symbol on the left in both writing directions. Use the symbol alone when lettering becomes hard to read. Preserve the six counters and negative space. Avoid outlines, shadows, recoloring and rotation.

[Arabic](../../apps/web/public/brand/share-ar.png) and [English](../../apps/web/public/brand/share-en.png) share cards are 1200 × 630. Each carries only the local wordmark. Both describe the development stage. The Arabic headline is the approved tagline. Messaging and encryption remain unavailable in this preview.

## GitHub repository

The [repository card](github-social-preview.png) uses the English wordmark and the same artwork as the README cover. GitHub uses a single preview for repository links. Keep this PNG at 1280 × 640 pixels and under 1 MB.

After the artwork changes, download the PNG and open [repository settings](https://github.com/samirajaj/sirr/settings). Under **Social preview**, choose **Edit** → **Upload an image**. Committing the README cover does not change this setting. See [GitHub’s preview instructions](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/customizing-your-repositorys-social-media-preview).

## Public website

Use one wordmark throughout each locale, including navigation, footer, social artwork, accessible names and manifest. Keep the language switch easy to find. Lead with concrete examples of who can participate and when conversations end. Keep developer setup and connection checks on the self-hosting page.

## Color and type

| Token | Value | Purpose |
| --- | --- | --- |
| Primary | `#526BDF` | Actions, indicators and emphasis |
| Accent | `#A5B4FC` | Highlights and links on dark surfaces |
| Base | `#14161C` | Primary text and dark canvas |
| Surface | `#20232C` | Secondary dark surfaces |
| Background | `#F7F8FA` | Light canvas and text on dark surfaces |
| Card | `#FFFFFF` | Light surfaces and text on primary controls |

Use [CSS properties](../../apps/web/public/brand/colors.css) on the web and [JSON values](../../apps/mobile/assets/brand/colors.json) in React Native. Small text on a light surface uses a darker blue for contrast. The logo uses its own fixed gradient stops.

- [Geist and Geist Mono](https://github.com/vercel/geist-font) cover Latin UI and technical labels.
- [IBM Plex Sans Arabic](https://github.com/google/fonts/tree/main/ofl/ibmplexsansarabic) covers Arabic headings and reading text.
- Keep the SIL Open Font License files with the [web WOFF2](../../apps/web/public/fonts) and [native TTF](../../apps/mobile/assets/fonts) files. Both apps load fonts locally.

The [mobile assets](../../apps/mobile/assets/brand) include 1024 px launcher art, Android adaptive and monochrome layers, iOS appearance variants and transparent splash artwork. Expo applies the native settings in [app.json](../../apps/mobile/app.json) when a new native build is made. Inspect final masks and [splash screens](https://docs.expo.dev/versions/latest/sdk/splash-screen/) in release builds on devices. A bundle export cannot confirm platform rendering.

## Regeneration

Application builds consume the checked-in assets. To regenerate after an approved change, run these commands at the repository root. The optional renderer and font packages live in an ignored tools directory.

```sh
npm install --prefix .local/brand-tools --no-audit --no-fund --ignore-scripts --save-exact @resvg/resvg-js@2.6.2 @expo-google-fonts/geist@0.4.2 @expo-google-fonts/geist-mono@0.4.3 @expo-google-fonts/ibm-plex-sans-arabic@0.4.2 @fontsource-variable/geist@6.0.1 @fontsource-variable/geist-mono@6.0.1 @fontsource/ibm-plex-sans-arabic@6.0.0
node scripts/brand/generate.mjs
node scripts/brand/check.mjs
```

Review this sheet, the six dots at favicon sizes, both social previews and both app themes before committing the new assets. Follow the [deployment checks](../deployment/FOUNDATION.md#public-discovery) to validate the public URLs.

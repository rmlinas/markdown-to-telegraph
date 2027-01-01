# Markdown to Telegraph

Convert a short Markdown article into Telegraph node arrays with Node.js 22 or
newer. The parser has no runtime dependencies. Publishing is a separate,
explicit step.

**License: [MIT](LICENSE).**

## Screenshot

![Markdown to Telegraph example output as Telegraph nodes](docs/screenshots/markdown-to-telegraph.png)

Captured from `node example.mjs`.

## Requirements

- Node.js 22 or newer
- No package install is required for the local converter

## Quick start

```bash
node example.mjs
npm test
```

`example.mjs` prints the nodes for a short field-notes sample. `npm test` runs
the offline suite and does not call the network.

## Use it in code

```js
import { markdownToNodes, buildTelegraphPayload } from './index.mjs';

const content = markdownToNodes('# Trees\n\n**Maple** leaves turn red.');
const payload = buildTelegraphPayload({
  title: 'Trees',
  authorName: 'Field notes',
  content,
});
```

`markdownToNodes` accepts Markdown text and returns Telegraph nodes.
`buildTelegraphPayload` accepts either that node array or Markdown text.
A title is required and must contain 1 to 256 characters.

## Supported Markdown

- ATX headings. `#` and `##` become `h3`. Deeper headings become `h4`.
- Paragraphs
- Flat ordered and unordered lists
- `*emphasis*` and `**strong**`
- Absolute `http` and `https` links
- A standalone JPG, PNG, or GIF image on its own line
- Pipe tables with a separator row. Each data row becomes one paragraph.
- Horizontal rules
- YAML front matter and HTML comments are removed

Inline images, relative links, and other unsupported image types fall back to
their visible text. Nested markup, fenced code, and escaped pipes are outside
this subset. Encoded content larger than 64 KiB throws.

## Publishing

Only `createTelegraphPage({ payload })` makes a network request, and that
request can publish a public Telegraph page.

```js
import { createTelegraphPage } from './index.mjs';

const page = await createTelegraphPage({
  payload: buildTelegraphPayload({
    title: 'Trees',
    content,
    token: process.env.TELEGRAPH_TOKEN,
  }),
});
```

Keep the access token out of source files and logs. Pass `fetchImpl` in tests
so the suite stays offline. Error messages do not repeat the request body or
the service response.

## License

MIT. See [LICENSE](LICENSE).
